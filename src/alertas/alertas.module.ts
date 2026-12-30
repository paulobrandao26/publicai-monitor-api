import { Module } from '@nestjs/common';
import { LicitacoesModule } from '../licitacoes/licitacoes.module';
import { PerfisController } from '../perfis/perfis.controller';
import { PerfisService } from '../perfis/perfis.service';
import { AlertasController } from './alertas.controller';
import { AlertasService } from './alertas.service';
import { TelegramService } from './telegram.service';

@Module({
  imports: [LicitacoesModule],
  controllers: [PerfisController, AlertasController],
  providers: [PerfisService, AlertasService, TelegramService],
  exports: [TelegramService],
})
export class AlertasModule {}
