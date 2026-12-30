import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import axios from 'axios';
import { CacheService } from '../cache/cache.service';
import { converterDoPncp, estaAberta, Licitacao } from './licitacao';

const TAMANHO_PAGINA = 50;
const MAX_PAGINAS_ESTADO = 30; // cobre 1.500 por estado e modalidade
const MAX_PAGINAS_BRASIL = 8;
const NOVO_MS = 30 * 60 * 1000;
// Até 3 horas, mostra a lista guardada na hora e atualiza por trás.
const ACEITAVEL_MS = 3 * 60 * 60 * 1000;
const DIAS_A_FRENTE = 180;

// Códigos do PNCP. Dispensas são compras menores, boas para empresa pequena.
const PREGAO_ELETRONICO = 6;
const DISPENSA = 8;

@Injectable()
export class PncpService {
  private readonly logger = new Logger(PncpService.name);
  private readonly baseUrl = 'https://pncp.gov.br/api/consulta/v1';
  private readonly carregando = new Map<string, Promise<Licitacao[]>>();

  // O PNCP limita chamadas (erro 429). Guardamos a lista e filtramos aqui.
  constructor(private readonly cache: CacheService) {}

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
    const chave = `pncp:${modalidade}:${uf ?? 'BR'}`;
    const salvo = await this.cache.ler<Licitacao[]>(chave);
    const idade = salvo ? Date.now() - salvo.salvoEm : Infinity;
    if (salvo && idade < NOVO_MS) return salvo.dados;

    const carga = this.carregar(chave, modalidade, uf);
    if (salvo && idade < ACEITAVEL_MS) {
      carga.catch((e) => this.logger.warn(`${chave}: ${e?.message}`));
      return salvo.dados;
    }
    try {
      return await carga;
    } catch (e: any) {
      this.logger.warn(`${chave} falhou: ${e?.message}`);
      if (salvo) return salvo.dados; // melhor uma lista antiga do que nada
      throw new ServiceUnavailableException(
        'O portal do governo (PNCP) não respondeu. Tente de novo em instantes.',
      );
    }
  }

  /** Se já tem uma carga em andamento, espera a mesma (não repete chamadas). */
  private carregar(chave: string, modalidade: number, uf?: string) {
    let carga = this.carregando.get(chave);
    if (!carga) {
      carga = this.buscarPaginas(modalidade, uf)
        .then(async (dados) => {
          await this.cache.guardar(chave, dados);
          return dados;
        })
        .finally(() => this.carregando.delete(chave));
      this.carregando.set(chave, carga);
    }
    return carga;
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
