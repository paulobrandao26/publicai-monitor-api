import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import axios from 'axios';
import { createHash } from 'node:crypto';

/** O usuário bloqueou o robô ou apagou o chat. */
export class ChatIndisponivel extends Error {}

@Injectable()
export class TelegramService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TelegramService.name);
  private readonly token = process.env.TELEGRAM_BOT_TOKEN;
  private usuario: string | null = null;

  /** Prova que o aviso veio do Telegram. Sai do token, então não precisa de outra variável. */
  readonly segredo = this.token
    ? createHash('sha256').update(`webhook:${this.token}`).digest('hex')
    : null;

  get configurado(): boolean {
    return this.usuario !== null;
  }

  async onApplicationBootstrap() {
    if (!this.token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN não definido: alertas desligados.');
      return;
    }
    try {
      this.usuario = (await this.chamar('getMe')).username;
      // O Render preenche RENDER_EXTERNAL_URL sozinho.
      const url = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL;
      if (!url) {
        this.logger.warn(
          'Sem PUBLIC_URL: o robô envia, mas não recebe /start.',
        );
        return;
      }
      await this.chamar('setWebhook', {
        url: `${url.replace(/\/$/, '')}/telegram/webhook`,
        secret_token: this.segredo,
        allowed_updates: ['message'],
      });
      this.logger.log(`Robô @${this.usuario} pronto.`);
    } catch (e: any) {
      this.logger.error(`Telegram não iniciou: ${e.message}`);
    }
  }

  linkConexao(perfilId: string): string | null {
    return this.usuario
      ? `https://t.me/${this.usuario}?start=${perfilId}`
      : null;
  }

  async enviar(chatId: string, html: string): Promise<void> {
    await this.chamar('sendMessage', {
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    });
  }

  private async chamar(metodo: string, dados: object = {}): Promise<any> {
    try {
      const r = await axios.post(
        `https://api.telegram.org/bot${this.token}/${metodo}`,
        dados,
        { timeout: 15_000 },
      );
      return r.data.result;
    } catch (e: any) {
      const status = e?.response?.status;
      const motivo =
        e?.response?.data?.description ?? e?.code ?? 'sem resposta';
      // Nunca repassar o erro do axios: a URL dele contém o token.
      if (status === 403 || /chat not found/i.test(motivo)) {
        throw new ChatIndisponivel(motivo);
      }
      throw new Error(`${metodo}: ${motivo}`);
    }
  }
}
