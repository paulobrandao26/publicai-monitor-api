import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import axios from 'axios';
import { converterDoPncp, estaAberta, Licitacao } from './licitacao';

const TAMANHO_PAGINA = 50;
const MAX_PAGINAS_ESTADO = 30; // cobre 1.500 por estado e modalidade
const MAX_PAGINAS_BRASIL = 8;
const CACHE_MS = 30 * 60 * 1000;
const DIAS_A_FRENTE = 180;

// Códigos do PNCP. Dispensas são compras menores, boas para empresa pequena.
const PREGAO_ELETRONICO = 6;
const DISPENSA = 8;

interface Cache {
  dados: Licitacao[];
  validoAte: number;
}

@Injectable()
export class PncpService {
  private readonly logger = new Logger(PncpService.name);
  private readonly baseUrl = 'https://pncp.gov.br/api/consulta/v1';
  // O PNCP limita chamadas (erro 429). Guardamos a lista e filtramos aqui.
  private readonly cache = new Map<string, Cache>();
  private readonly carregando = new Map<string, Promise<Licitacao[]>>();

  /** Licitações que ainda recebem propostas. Sem estado, traz só uma amostra do Brasil. */
  async listarAbertas(ufs: string[] = []): Promise<Licitacao[]> {
    const vistas = new Map<string, Licitacao>();
    for (const uf of ufs.length ? ufs : [undefined]) {
      for (const modalidade of [PREGAO_ELETRONICO, DISPENSA]) {
        for (const lic of await this.listar(modalidade, uf)) {
          if (lic.id && estaAberta(lic)) vistas.set(lic.id, lic);
        }
      }
    }
    return [...vistas.values()];
  }

  private async listar(modalidade: number, uf?: string): Promise<Licitacao[]> {
    const chave = `${modalidade}:${uf ?? 'BR'}`;
    const salvo = this.cache.get(chave);
    if (salvo && salvo.validoAte > Date.now()) return salvo.dados;

    // Se já tem uma carga em andamento, espera a mesma (não repete chamadas).
    let promessa = this.carregando.get(chave);
    if (!promessa) {
      promessa = this.buscarPaginas(modalidade, uf).finally(() =>
        this.carregando.delete(chave),
      );
      this.carregando.set(chave, promessa);
    }

    try {
      const dados = await promessa;
      this.cache.set(chave, { dados, validoAte: Date.now() + CACHE_MS });
      return dados;
    } catch (e: any) {
      this.logger.warn(`PNCP ${chave} falhou: ${e?.message}`);
      if (salvo) return salvo.dados; // melhor uma lista antiga do que nada
      throw new ServiceUnavailableException(
        'O portal do governo (PNCP) não respondeu. Tente de novo em instantes.',
      );
    }
  }

  private async buscarPaginas(modalidade: number, uf?: string) {
    const todas: Licitacao[] = [];
    const maximo = uf ? MAX_PAGINAS_ESTADO : MAX_PAGINAS_BRASIL;
    for (let pagina = 1; pagina <= maximo; pagina++) {
      const { itens, totalPaginas } = await this.buscarPagina(
        modalidade,
        uf,
        pagina,
      );
      todas.push(...itens.map(converterDoPncp));
      if (pagina >= totalPaginas) break;
    }
    return todas;
  }

  private async buscarPagina(
    modalidade: number,
    uf: string | undefined,
    pagina: number,
    tentativa = 1,
  ): Promise<{ itens: any[]; totalPaginas: number }> {
    try {
      const r = await axios.get(`${this.baseUrl}/contratacoes/proposta`, {
        params: {
          dataFinal: this.dataFinal(),
          codigoModalidadeContratacao: modalidade,
          uf,
          pagina,
          tamanhoPagina: TAMANHO_PAGINA,
        },
        timeout: 25_000,
      });
      // 204 = nenhum resultado: o corpo vem vazio.
      return {
        itens: Array.isArray(r.data?.data) ? r.data.data : [],
        totalPaginas: Number(r.data?.totalPaginas) || 0,
      };
    } catch (e: any) {
      const status = e?.response?.status;
      const valeRepetir = !status || status === 429 || status >= 500;
      if (!valeRepetir || tentativa >= 3) throw e;
      await new Promise((ok) => setTimeout(ok, 1500 * tentativa));
      return this.buscarPagina(modalidade, uf, pagina, tentativa + 1);
    }
  }

  private dataFinal(): string {
    const data = new Date();
    data.setDate(data.getDate() + DIAS_A_FRENTE);
    return data.toISOString().slice(0, 10).replace(/-/g, '');
  }
}
