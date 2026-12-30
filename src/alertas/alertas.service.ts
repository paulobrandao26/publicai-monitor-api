import { Injectable, Logger } from '@nestjs/common';
import { LicitacoesService } from '../licitacoes/licitacoes.service';
import { Perfil, PerfisService } from '../perfis/perfis.service';
import { montarResumo } from './mensagem';
import { ChatIndisponivel, TelegramService } from './telegram.service';

const MAX_POR_ALERTA = 5;

export interface ResultadoExecucao {
  perfis: number;
  alertasEnviados: number;
  falhas: number;
}

@Injectable()
export class AlertasService {
  private readonly logger = new Logger(AlertasService.name);
  private emAndamento: Promise<ResultadoExecucao> | null = null;
  private readonly porPerfil = new Map<string, Promise<number>>();

  constructor(
    private readonly perfis: PerfisService,
    private readonly licitacoes: LicitacoesService,
    private readonly telegram: TelegramService,
  ) {}

  /** Roda para todos. Duas chamadas ao mesmo tempo viram uma só. */
  executar(): Promise<ResultadoExecucao> {
    this.emAndamento ??= this.executarTodos().finally(() => {
      this.emAndamento = null;
    });
    return this.emAndamento;
  }

  private async executarTodos(): Promise<ResultadoExecucao> {
    const perfis = await this.perfis.listarComAlerta();
    const resultado = { perfis: perfis.length, alertasEnviados: 0, falhas: 0 };
    for (const perfil of perfis) {
      try {
        if ((await this.alertar(perfil)) > 0) resultado.alertasEnviados++;
      } catch (e: any) {
        // Um perfil com problema não pode travar os outros.
        resultado.falhas++;
        this.logger.error(`Perfil ${perfil.id}: ${e.message}`);
      }
    }
    return resultado;
  }

  /** Manda as novidades de um perfil. Devolve quantas licitações foram enviadas. */
  alertar(perfil: Perfil): Promise<number> {
    let tarefa = this.porPerfil.get(perfil.id);
    if (!tarefa) {
      tarefa = this.alertarAgora(perfil).finally(() =>
        this.porPerfil.delete(perfil.id),
      );
      this.porPerfil.set(perfil.id, tarefa);
    }
    return tarefa;
  }

  private async alertarAgora(perfil: Perfil): Promise<number> {
    if (!perfil.chatId) return 0;

    const jaVistas = await this.perfis.idsJaAvaliados(perfil.id);
    const analisadas = await this.licitacoes.buscarParaEmpresa(
      perfil,
      jaVistas,
    );
    // Sem nota = a IA falhou. Não registra, para tentar de novo amanhã.
    const comNota = analisadas.flatMap((l) =>
      l.nota === null ? [] : [{ ...l, nota: l.nota }],
    );
    if (analisadas.length > 0 && comNota.length === 0) {
      throw new Error('a IA não analisou nenhuma licitação');
    }

    const boas = comNota.filter((l) => l.nota >= perfil.notaMinima);
    const enviadas = boas.slice(0, MAX_POR_ALERTA);

    if (enviadas.length > 0) {
      try {
        await this.telegram.enviar(
          perfil.chatId,
          montarResumo(perfil.nome, enviadas),
        );
      } catch (e) {
        if (!(e instanceof ChatIndisponivel)) throw e;
        await this.perfis.desconectarTelegram(perfil.chatId);
        return 0;
      }
    }

    // As boas que passaram do limite ficam sem registro e entram no próximo alerta.
    const fracas = comNota.filter((l) => l.nota < perfil.notaMinima);
    await this.perfis.registrarAvaliacoes(perfil.id, [
      ...enviadas.map((l) => ({ id: l.id, nota: l.nota, enviada: true })),
      ...fracas.map((l) => ({ id: l.id, nota: l.nota, enviada: false })),
    ]);
    return enviadas.length;
  }

  /** Mensagens que o usuário manda para o robô. */
  async receberMensagem(chatId: string, mensagem: string): Promise<void> {
    const [comando, perfilId = ''] = mensagem.trim().split(/\s+/);

    if (comando === '/parar') {
      await this.perfis.desconectarTelegram(chatId);
      await this.telegram.enviar(
        chatId,
        'Pronto, você não vai mais receber alertas. Para voltar, conecte de novo pelo site.',
      );
      return;
    }

    const valido = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(
      perfilId,
    );
    const perfil =
      comando === '/start' && valido
        ? await this.perfis.conectarTelegram(perfilId, chatId)
        : null;
    if (!perfil) {
      await this.telegram.enviar(
        chatId,
        'Oi! Para receber alertas, crie o perfil da sua empresa no site e toque em "Conectar Telegram".\n\nPara parar de receber, mande /parar.',
      );
      return;
    }

    await this.telegram.enviar(
      chatId,
      '✅ Conectado! Vou procurar licitações agora e te aviso aqui todo dia que aparecer novidade.\n\nPara parar, mande /parar.',
    );
    try {
      if ((await this.alertar(perfil)) === 0) {
        await this.telegram.enviar(
          chatId,
          'Por enquanto não achei nada novo que combine com a sua empresa. Quando aparecer, eu aviso.',
        );
      }
    } catch (e: any) {
      this.logger.error(`Primeiro alerta de ${perfil.id}: ${e.message}`);
      await this.telegram.enviar(
        chatId,
        'Não consegui buscar agora, mas você está conectado. Tento de novo no próximo alerta.',
      );
    }
  }
}
