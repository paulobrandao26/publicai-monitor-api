/** Formato único de licitação usado no sistema (o PNCP devolve bem mais campos). */
export interface Licitacao {
  id: string;
  objeto: string;
  orgao: string;
  municipio: string;
  uf: string;
  /** Órgão do governo federal (os outros são estaduais, municipais ou distritais). */
  federal: boolean;
  valor: number | null;
  prazo: string | null;
  publicadaEm: string | null;
  link: string | null;
}

export interface Analise {
  /** null = a IA não conseguiu analisar (diferente de nota 0). */
  nota: number | null;
  justificativa: string;
  palavrasChave: string[];
}

export type LicitacaoAnalisada = Licitacao & Analise;

export function converterDoPncp(lic: any): Licitacao {
  const cnpj = lic.orgaoEntidade?.cnpj;
  const temLink = cnpj && lic.anoCompra && lic.sequencialCompra;
  return {
    id: lic.numeroControlePNCP,
    objeto: lic.objetoCompra ?? '',
    orgao: lic.orgaoEntidade?.razaoSocial ?? 'Desconhecido',
    municipio: lic.unidadeOrgao?.municipioNome ?? '',
    uf: lic.unidadeOrgao?.ufSigla ?? '',
    federal: lic.orgaoEntidade?.esferaId === 'F',
    valor: lic.valorTotalEstimado > 0 ? lic.valorTotalEstimado : null,
    prazo: comFuso(lic.dataEncerramentoProposta),
    publicadaEm: comFuso(lic.dataPublicacaoPncp),
    link: temLink
      ? `https://pncp.gov.br/app/editais/${cnpj}/${lic.anoCompra}/${lic.sequencialCompra}`
      : null,
  };
}

// O PNCP manda a hora de Brasília sem dizer o fuso. O servidor roda em UTC,
// então sem isto o prazo ficaria 3 horas errado.
function comFuso(data?: string | null): string | null {
  if (!data) return null;
  return /(Z|[+-]\d{2}:\d{2})$/.test(data) ? data : `${data}-03:00`;
}

export function estaAberta(lic: Licitacao, agora = Date.now()): boolean {
  return !lic.prazo || new Date(lic.prazo).getTime() > agora;
}
