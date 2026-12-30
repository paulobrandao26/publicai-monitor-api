import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { createHash, timingSafeEqual } from 'node:crypto';
import { AlertasService } from './alertas.service';
import { TelegramService } from './telegram.service';

function conferir(recebido: string | undefined, esperado?: string | null) {
  const resumo = (t: string) => createHash('sha256').update(t).digest();
  if (
    !esperado ||
    !recebido ||
    !timingSafeEqual(resumo(recebido), resumo(esperado))
  ) {
    throw new UnauthorizedException();
  }
}

@SkipThrottle()
@Controller()
export class AlertasController {
  private readonly logger = new Logger(AlertasController.name);

  constructor(
    private readonly alertas: AlertasService,
    private readonly telegram: TelegramService,
  ) {}

  /** Para disparar na mão. Todo dia quem chama é o agendamento do Cloudflare. */
  @HttpCode(200)
  @Post('alertas/executar')
  executar(@Headers('x-cron-secret') segredo?: string) {
    conferir(segredo, process.env.CRON_SECRET);
    return this.alertas.executar();
  }

  @HttpCode(200)
  @Post('telegram/webhook')
  webhook(
    @Headers('x-telegram-bot-api-secret-token') segredo: string | undefined,
    @Body() atualizacao: any,
  ) {
    conferir(segredo, this.telegram.segredo);
    const { chat, text } = atualizacao?.message ?? {};
    if (chat?.type === 'private' && typeof text === 'string') {
      // Responde logo: se demorar, o Telegram manda a mesma mensagem de novo.
      this.alertas
        .receberMensagem(String(chat.id), text)
        .catch((e) => this.logger.error(`Mensagem recebida: ${e.message}`));
    }
    return { ok: true };
  }
}
