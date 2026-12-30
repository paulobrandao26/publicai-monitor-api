import type { LicitacaoAnalisada } from '../licitacoes/licitacao';

// O Telegram aceita até 4.096 letras por mensagem.
const MAX_OBJETO = 180;
const MAX_MOTIVO = 120;

const escapar = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const cortar = (t: string, max: number) =>
  t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;

const texto = (t: string, max: number) =>
  escapar(cortar(t.replace(/\s+/g, ' ').trim(), max));

function dinheiro(valor: number | null): string {
  if (valor === null) return 'Valor não informado';
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  });
}

function prazo(data: string | null): string {
  if (!data) return 'prazo não informado';
  const quando = new Date(data).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `até ${quando.replace(',', ' às')}`;
}

export function montarResumo(
  nomeEmpresa: string,
  licitacoes: LicitacaoAnalisada[],
): string {
  const n = licitacoes.length;
  const titulo = `📋 <b>${n} ${n === 1 ? 'licitação nova' : 'licitações novas'} para ${texto(nomeEmpresa, 80)}</b>`;

  const itens = licitacoes.map((l) =>
    [
      `<b>${l.nota}/10</b> · ${texto(l.objeto, MAX_OBJETO)}`,
      `🏛 ${texto(l.orgao, 70)}${l.municipio ? ` (${texto(l.municipio, 40)}/${l.uf})` : ''}`,
      `💰 ${dinheiro(l.valor)} · ⏰ ${prazo(l.prazo)}`,
      l.justificativa && `🤖 ${texto(l.justificativa, MAX_MOTIVO)}`,
      l.link && `<a href="${l.link}">Abrir no portal do governo</a>`,
    ]
      .filter(Boolean)
      .join('\n'),
  );

  return [
    titulo,
    ...itens,
    'A nota é uma estimativa da IA pelo título. Confira o edital antes de participar.',
  ].join('\n\n');
}
