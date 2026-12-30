import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { TelegramService } from './alertas/telegram.service';
import { BancoService } from './banco/banco.service';
import { AnaliseService } from './licitacoes/analise.service';

@SkipThrottle()
@Controller()
export class AppController {
  constructor(
    private readonly banco: BancoService,
    private readonly analise: AnaliseService,
    private readonly telegram: TelegramService,
  ) {}

  /** Mostra o que está ligado neste servidor. */
  @Get()
  status() {
    return {
      ok: true,
      banco: this.banco.configurado,
      ia: this.analise.configurada,
      telegram: this.telegram.configurado,
    };
  }
}
