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
  private readonly lendo = new Map<
    string,
    Promise<{ arquivos: ArquivoLido[]; trechos: Trecho[] }>
  >();

  /** Baixa os arquivos da licitação e devolve o texto dividido em trechos. */
  ler(compra: Compra) {
    const chave = `${compra.cnpj}/${compra.ano}/${compra.sequencial}`;
    // Dois pedidos juntos do mesmo edital baixam uma vez só.
    let leitura = this.lendo.get(chave);
    if (!leitura) {
      leitura = this.lerTudo(compra).finally(() => this.lendo.delete(chave));
      this.lendo.set(chave, leitura);
    }
    return leitura;
  }

  private async lerTudo(compra: Compra) {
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

  /** Um arquivo com problema não derruba os outros: volta com a situação. */
  private async lerArquivo(compra: Compra, sequencial: number, nome: string) {
    const semTexto = (situacao: Situacao, paginas: number | null = null) => ({
      arquivo: { nome, situacao, paginas, trechos: 0 },
      trechos: [] as Trecho[],
    });
    try {
      const { data } = await axios.get<ArrayBuffer>(
        `${this.pasta(compra)}/${sequencial}`,
        {
          responseType: 'arraybuffer',
          timeout: 60_000,
          maxContentLength: MAX_BYTES,
        },
      );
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
