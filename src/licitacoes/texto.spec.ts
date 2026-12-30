import { contemTermo } from './texto';

describe('contemTermo', () => {
  it.each([
    ['Aquisição de COMPUTADORES', 'computador'],
    ['Aquisição de computador', 'Computadores'],
    ['Serviço de manutenção predial', 'manutenções'],
    ['Materiais de limpeza', 'material de limpeza'],
    ['Limpeza: aquisição de material', 'material de limpeza'],
    ['Suportes técnicos em TI', 'suporte tecnico'],
    ['Serviços de TI', 'TI'],
  ])('"%s" contém "%s"', (texto, termo) => {
    expect(contemTermo(texto, termo)).toBe(true);
  });

  it.each([
    ['Construção de parede', 'rede'],
    ['Compra de tinta', 'TI'],
    ['Material de construção', 'material de limpeza'],
    ['Qualquer coisa', '   '],
    ['Qualquer coisa', 'de'],
  ])('"%s" não contém "%s"', (texto, termo) => {
    expect(contemTermo(texto, termo)).toBe(false);
  });
});
