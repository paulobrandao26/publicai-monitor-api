/** Minúsculas e sem acento: "Técnico" encontra "tecnico". */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Corta o final que muda no plural: "manutenções" e "manutenção" viram "manutenc". */
export function radical(palavra: string): string {
  if (palavra.length < 5) return palavra;
  if (/(ao|oes)$/.test(palavra)) {
    const inicio = palavra.replace(/(ao|oes)$/, '');
    // Início curto demais confunde: "viol" acharia "violência" em vez de "violão".
    return inicio.length < 5 ? `${inicio}ao` : inicio;
  }
  if (/(res|ses|is)$/.test(palavra)) return palavra.slice(0, -2);
  if (/[sl]$/.test(palavra)) return palavra.slice(0, -1);
  return palavra;
}

// Siglas curtas precisam bater por inteiro: "TI" não pode achar "tinta".
const combina = (palavra: string, busca: string) =>
  busca.length <= 3
    ? palavra === busca
    : palavra.startsWith(busca) || radical(palavra) === busca;

const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'para', 'em']);

/**
 * O texto contém o termo? Compara o começo de cada palavra, então
 * "rede" acha "redes" mas não "parede". Com mais de uma palavra, exige todas.
 */
export function contemTermo(texto: string, termo: string): boolean {
  const palavras = normalizar(texto).split(/[^a-z0-9]+/);
  const buscadas = normalizar(termo)
    .split(/[^a-z0-9]+/)
    .filter((p) => p && !LIGACAO.has(p))
    .map(radical);
  return (
    buscadas.length > 0 &&
    buscadas.every((b) => palavras.some((p) => combina(p, b)))
  );
}
