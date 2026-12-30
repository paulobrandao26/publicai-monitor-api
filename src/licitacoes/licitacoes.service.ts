import { Injectable } from '@nestjs/common';
import { AnaliseService } from './analise.service';
import { Licitacao, LicitacaoAnalisada } from './licitacao';
import { PncpService } from './pncp.service';
import { contemTermo } from './texto';

const MAX_RESULTADOS = 20;

/** O que o sistema precisa saber da empresa para escolher licitações. */
export interface Criterios {
  descricao: string;
  palavras: string[];
  ufs: string[];
  valorMin: number | null;
  valorMax: number | null;
  soFederal: boolean;
}

@Injectable()
export class LicitacoesService {
  constructor(
    private readonly pncp: PncpService,
    private readonly analise: AnaliseService,
  ) {}

  /** Busca avulsa da página inicial, sem perfil cadastrado. */
  async buscar(
    filtros: Omit<Criterios, 'descricao'>,
  ): Promise<LicitacaoAnalisada[]> {
    return this.buscarParaEmpresa({
      ...filtros,
      descricao: `Empresa que vende ou presta: ${filtros.palavras.join(', ')}`,
    });
  }

  async buscarParaEmpresa(
    criterios: Criterios,
    jaVistas: Set<string> = new Set(),
  ): Promise<LicitacaoAnalisada[]> {
    const abertas = await this.pncp.listarAbertas(criterios.ufs);
    const candidatas = abertas
      .filter((l) => !jaVistas.has(l.id) && this.atende(l, criterios))
      .sort((a, b) => (b.publicadaEm ?? '').localeCompare(a.publicadaEm ?? ''))
      .slice(0, MAX_RESULTADOS);
    return this.analise.analisar(criterios.descricao, candidatas);
  }

  // Filtro barato antes da IA: palavra e faixa de valor.
  private atende(lic: Licitacao, c: Criterios): boolean {
    if (c.soFederal && !lic.federal) return false;
    if (!c.palavras.some((p) => contemTermo(lic.objeto, p))) return false;
    // Valor em sigilo ou não informado passa: quem decide é a empresa.
    if (lic.valor === null) return true;
    if (c.valorMin !== null && lic.valor < c.valorMin) return false;
    return c.valorMax === null || lic.valor <= c.valorMax;
  }
}
