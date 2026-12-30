/** Uma página do arquivo. No Word não existe página fixa: `numero` fica null. */
export interface Pagina {
  numero: number | null;
  texto: string;
}

/** Pedaço do edital que vai virar embedding. A página serve para citar a fonte. */
export interface Trecho {
  arquivo: string;
  pagina: number | null;
  texto: string;
}

export const TAMANHO = 1200; // ~300 tokens: cabe uma cláusula inteira
export const SOBRA = 200; // repete o fim do trecho anterior, para não cortar uma regra ao meio

/** Tira espaços repetidos e linhas vazias em sequência, comuns em PDF. */
export function limpar(texto: string): string {
  return texto
    .replaceAll('\0', '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Divide cada página em trechos. Nunca junta páginas, para a citação ficar certa. */
export function dividir(arquivo: string, paginas: Pagina[]): Trecho[] {
  return paginas.flatMap(({ numero, texto }) =>
    cortar(limpar(texto)).map((pedaco) => ({
      arquivo,
      pagina: numero,
      texto: pedaco,
    })),
  );
}

function cortar(texto: string): string[] {
  const pedacos: string[] = [];
  let inicio = 0;
  while (inicio < texto.length) {
    let fim = Math.min(inicio + TAMANHO, texto.length);
    if (fim < texto.length) fim = melhorCorte(texto, inicio, fim);
    const pedaco = texto.slice(inicio, fim).trim();
    if (pedaco) pedacos.push(pedaco);
    if (fim >= texto.length) break;
    // Volta um pouco e começa em uma palavra inteira.
    const volta = texto.slice(fim - SOBRA, fim).search(/\s/);
    inicio = volta < 0 ? fim : fim - SOBRA + volta + 1;
  }
  return pedacos;
}

/** Prefere cortar no fim do parágrafo; depois da frase; depois da palavra. */
function melhorCorte(texto: string, inicio: number, fim: number): number {
  const metade = inicio + TAMANHO / 2;
  for (const marca of ['\n\n', '.\n', '. ', '\n', ' ']) {
    const posicao = texto.lastIndexOf(marca, fim - marca.length);
    if (posicao > metade) return posicao + marca.length;
  }
  return fim;
}
