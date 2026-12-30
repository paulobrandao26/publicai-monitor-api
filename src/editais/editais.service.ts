import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import axios, { isAxiosError } from 'axios';
import { descobrirFormato, lerPaginas } from './leitor';
import { dividir, Trecho } from './trechos';

const MAX_ARQUIVOS = 6;
const MAX_BYTES = 20 * 1024 * 1024; // o servidor grátis tem 512 MB de memória
const CACHE_MS = 60 * 60 * 1000;
const MAX_GUARDADOS = 15; // editais na memória, para a segunda pergunta ser rápida
const MIN_LETRAS_POR_PAGINA = 40; // abaixo disso, a página é foto (escaneada)

export type Situacao =
  | 'lido'
  | 'escaneado'
  | 'formato_nao_suportado'
  | 'grande_demais'
  | 'falhou';

export interface ArquivoLido {
  nome: string;
  situacao: Situacao;
  paginas: number | null;
  trechos: number;
}

export interface Edital {
  arquivos: ArquivoLido[];
  trechos: Trecho[];
}

interface ArquivoPncp {
  sequencialDocumento?: number;
  titulo?: string;
  tipoDocumentoNome?: string;
  statusAtivo?: boolean;
}

const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface Compra {
  cnpj: string;
  ano: string;
  sequencial: string;
}

@Injectable()
export class EditaisService {
  private readonly logger = new Logger(EditaisService.name);
  private readonly baseUrl = 'https://pncp.gov.br/api/pncp/v1';
  private readonly lidos = new Map<
    string,
    { leitura: Promise<Edital>; validoAte: number }
  >();

  /** Baixa os arquivos da licitação e devolve o texto dividido em trechos. */
  ler(compra: Compra): Promise<Edital> {
    const chave = `${compra.cnpj}/${compra.ano}/${compra.sequencial}`;
    const salvo = this.lidos.get(chave);
    if (salvo && salvo.validoAte > Date.now()) return salvo.leitura;

    // Guarda a promessa: dois pedidos juntos do mesmo edital baixam uma vez só.
    const leitura = this.lerTudo(compra);
    this.lidos.delete(chave);
    this.lidos.set(chave, { leitura, validoAte: Date.now() + CACHE_MS });
    if (this.lidos.size > MAX_GUARDADOS)
      this.lidos.delete([...this.lidos.keys()][0]);

    // Falhou (ou algum arquivo falhou)? Não guarda, para tentar de novo depois.
    const esquecer = () => {
      if (this.lidos.get(chave)?.leitura === leitura) this.lidos.delete(chave);
    };
    leitura.then((e) => {
      if (e.arquivos.some((a) => a.situacao === 'falhou')) esquecer();
    }, esquecer);
    return leitura;
  }

  private async lerTudo(compra: Compra): Promise<Edital> {
    const lista = await this.listarArquivos(compra);
    const arquivos: ArquivoLido[] = [];
    const trechos: Trecho[] = [];
    // Um por vez, para não encher a memória.
    for (const { sequencial, nome } of lista) {
      const lido = await this.lerArquivo(compra, sequencial, nome);
      arquivos.push(lido.arquivo);
      trechos.push(...lido.trechos);
    }
    return { arquivos, trechos };
  }

  private pasta({ cnpj, ano, sequencial }: Compra) {
    return `${this.baseUrl}/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos`;
  }

  private async listarArquivos(compra: Compra) {
    let itens: ArquivoPncp[];
    try {
      const r = await axios.get<ArquivoPncp[]>(this.pasta(compra), {
        timeout: 25_000,
      });
      itens = Array.isArray(r.data) ? r.data : [];
    } catch (e) {
      if (isAxiosError(e) && e.response?.status === 404) itens = [];
      else {
        this.logger.warn(`Lista de arquivos falhou: ${mensagem(e)}`);
        throw new ServiceUnavailableException(
          'O portal do governo (PNCP) não respondeu. Tente de novo em instantes.',
        );
      }
    }
    const ativos = itens.filter(
      (a) => a.statusAtivo !== false && Number.isInteger(a.sequencialDocumento),
    );
    if (!ativos.length) {
      throw new NotFoundException('Esta licitação não tem arquivos no portal.');
    }
    return ativos.slice(0, MAX_ARQUIVOS).map((a) => ({
      sequencial: a.sequencialDocumento as number,
      nome: String(a.titulo || a.tipoDocumentoNome || 'Arquivo'),
    }));
  }

  /** O PNCP às vezes recusa ou derruba a conexão: vale tentar de novo. */
  private async baixar(url: string, tentativa = 1): Promise<ArrayBuffer> {
    try {
      const { data } = await axios.get<ArrayBuffer>(url, {
        responseType: 'arraybuffer',
        timeout: 60_000,
        maxContentLength: MAX_BYTES,
      });
      return data;
    } catch (e) {
      const status = isAxiosError(e) ? e.response?.status : undefined;
      const semConserto =
        /maxContentLength/.test(mensagem(e)) ||
        (status !== undefined && status < 500 && status !== 429);
      if (semConserto || tentativa >= 3) throw e;
      await new Promise((ok) => setTimeout(ok, 1500 * tentativa));
      return this.baixar(url, tentativa + 1);
    }
  }

  /** Um arquivo com problema não derruba os outros: volta com a situação. */
  private async lerArquivo(compra: Compra, sequencial: number, nome: string) {
    const semTexto = (situacao: Situacao, paginas: number | null = null) => ({
      arquivo: { nome, situacao, paginas, trechos: 0 },
      trechos: [] as Trecho[],
    });
    try {
      const data = await this.baixar(`${this.pasta(compra)}/${sequencial}`);
      const dados = Buffer.from(data);
      const formato = descobrirFormato(dados);
      if (formato === 'outro') return semTexto('formato_nao_suportado');

      const paginas = await lerPaginas(dados, formato);
      const total = formato === 'pdf' ? paginas.length : null;
      const letras = paginas.reduce((s, p) => s + p.texto.trim().length, 0);
      if (letras < MIN_LETRAS_POR_PAGINA * paginas.length)
        return semTexto('escaneado', total);

      const trechos = dividir(nome, paginas);
      return {
        arquivo: {
          nome,
          situacao: 'lido' as Situacao,
          paginas: total,
          trechos: trechos.length,
        },
        trechos,
      };
    } catch (e) {
      if (/maxContentLength/.test(mensagem(e)))
        return semTexto('grande_demais');
      this.logger.warn(`Arquivo ${sequencial} falhou: ${mensagem(e)}`);
      return semTexto('falhou');
    }
  }
}
