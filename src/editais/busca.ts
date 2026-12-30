import { normalizar, radical } from '../licitacoes/texto';
import type { Trecho } from './trechos';

const K1 = 1.4;
const B = 0.6;
const COMUNS = new Set(
  'a o as os um uma de da do das dos e em no na nos nas para por com que qual quais como quando onde quem se ao aos ou ser sera deve devem tem ter esta este essa esse isso edital licitacao preciso posso'.split(
    ' ',
  ),
);

export function separarTermos(texto: string): string[] {
  return normalizar(texto)
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1 && !COMUNS.has(p))
    .map(radical);
}

/** Página de índice cita todos os assuntos e não explica nenhum: atrapalha a busca. */
const ehSumario = (texto: string) => (texto.match(/\.{5,}/g)?.length ?? 0) >= 4;

/**
 * Acha os trechos que mais falam da pergunta (BM25): palavra rara vale mais,
 * e trecho comprido não ganha só por ser comprido.
 * É a parte que vai ser trocada por embeddings quando houver banco.
 */
export function buscarTrechos(
  trechos: Trecho[],
  consulta: string,
  quantos: number,
): Trecho[] {
  const termos = [...new Set(separarTermos(consulta))];
  if (!termos.length) return [];
  const docs = trechos
    .filter((t) => !ehSumario(t.texto))
    .map((trecho) => {
      const palavras = separarTermos(trecho.texto);
      const vezes = new Map<string, number>();
      for (const p of palavras) vezes.set(p, (vezes.get(p) ?? 0) + 1);
      return { trecho, vezes, tamanho: palavras.length };
    });
  const media = docs.reduce((s, d) => s + d.tamanho, 0) / (docs.length || 1);
  const peso = new Map(
    termos.map((t) => {
      const com = docs.filter((d) => d.vezes.has(t)).length;
      return [t, Math.log(1 + (docs.length - com + 0.5) / (com + 0.5))];
    }),
  );
  return docs
    .map(({ trecho, vezes, tamanho }) => {
      let pontos = 0;
      for (const t of termos) {
        const n = vezes.get(t) ?? 0;
        const ajuste = K1 * (1 - B + (B * tamanho) / (media || 1));
        pontos += ((peso.get(t) ?? 0) * n * (K1 + 1)) / (n + ajuste);
      }
      return { trecho, pontos };
    })
    .filter((r) => r.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, quantos)
    .map((r) => r.trecho);
}

/**
 * Junta aos melhores trechos os que vêm logo antes e depois deles: uma lista de
 * documentos costuma continuar no trecho vizinho. Devolve na ordem do edital.
 */
export function comVizinhos(
  todos: Trecho[],
  achados: Trecho[],
  maximo: number,
): Trecho[] {
  const escolhidos = new Set<number>();
  const incluir = (i: number, arquivo: string) => {
    if (escolhidos.size < maximo && todos[i]?.arquivo === arquivo)
      escolhidos.add(i);
  };
  const posicoes = achados.map((a) => todos.indexOf(a));
  // Primeiro os 4 melhores, depois os vizinhos deles, e por fim os outros achados.
  posicoes.slice(0, 4).forEach((i) => incluir(i, todos[i].arquivo));
  for (const i of posicoes.slice(0, 4)) {
    incluir(i - 1, todos[i].arquivo);
    incluir(i + 1, todos[i].arquivo);
  }
  posicoes.slice(4).forEach((i) => incluir(i, todos[i].arquivo));
  return [...escolhidos].sort((a, b) => a - b).map((i) => todos[i]);
}
