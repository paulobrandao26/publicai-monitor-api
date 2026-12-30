import { buscarTrechos } from './busca';

const t = (pagina: number, texto: string) => ({ arquivo: 'e', pagina, texto });
const edital = [
  t(
    1,
    '1. HABILITAÇÃO ........ 3\n2. PRAZOS ........ 4\n3. MULTAS ........ 5\n4. HABILITAÇÃO TÉCNICA ........ 6',
  ),
  t(2, 'O objeto é a compra de notebooks para as escolas.'),
  t(3, 'Para habilitação, a empresa apresenta certidões negativas de débitos.'),
  t(4, 'O prazo de entrega é de 30 dias corridos.'),
];

describe('buscarTrechos', () => {
  it('acha o trecho certo mesmo com plural e sem acento', () => {
    expect(buscarTrechos(edital, 'qual o prazo da entrega?', 1)[0].pagina).toBe(
      4,
    );
    expect(buscarTrechos(edital, 'certidao negativa', 1)[0].pagina).toBe(3);
  });

  it('ignora a página de índice', () => {
    expect(
      buscarTrechos(edital, 'habilitação', 5).map((x) => x.pagina),
    ).toEqual([3]);
  });

  it('não devolve nada quando o assunto não existe', () => {
    expect(buscarTrechos(edital, 'garagem subterrânea', 5)).toEqual([]);
    expect(buscarTrechos(edital, 'o que é?', 5)).toEqual([]);
  });
});
