import { dividir, SOBRA, TAMANHO } from './trechos';

const frase = (n: number) =>
  `Cláusula ${n}: a empresa deve apresentar a certidão ${n}. `;

describe('dividir', () => {
  const longo = Array.from({ length: 80 }, (_, i) => frase(i)).join('');

  it('não perde texto e respeita o tamanho máximo', () => {
    const trechos = dividir('edital.pdf', [{ numero: 1, texto: longo }]);
    expect(trechos.length).toBeGreaterThan(3);
    expect(trechos.every((t) => t.texto.length <= TAMANHO)).toBe(true);
    for (let i = 0; i < 80; i++)
      expect(trechos.some((t) => t.texto.includes(frase(i).trim()))).toBe(true);
  });

  it('repete um pouco do trecho anterior', () => {
    const [a, b] = dividir('e', [{ numero: 1, texto: longo }]);
    const comeco = b.texto.slice(0, 60);
    expect(a.texto).toContain(comeco);
    expect(a.texto.length - a.texto.indexOf(comeco)).toBeLessThanOrEqual(SOBRA);
  });

  it('guarda a página certa e ignora página vazia', () => {
    const t = dividir('e', [
      { numero: 1, texto: 'Objeto' },
      { numero: 2, texto: ' \n \n ' },
      { numero: 3, texto: 'Prazo  de   entrega' },
    ]);
    expect(t.map((x) => [x.pagina, x.texto])).toEqual([
      [1, 'Objeto'],
      [3, 'Prazo de entrega'],
    ]);
  });

  it('termina mesmo com texto sem espaço nenhum', () => {
    const t = dividir('e', [{ numero: 1, texto: 'x'.repeat(5000) }]);
    expect(t.map((x) => x.texto).join('')).toHaveLength(5000);
  });
});
