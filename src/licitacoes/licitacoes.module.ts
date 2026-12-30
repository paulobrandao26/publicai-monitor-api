import { Module } from '@nestjs/common';
import { AnaliseService } from './analise.service';
import { LicitacoesController } from './licitacoes.controller';
import { LicitacoesService } from './licitacoes.service';
import { PncpService } from './pncp.service';

@Module({
  controllers: [LicitacoesController],
  providers: [LicitacoesService, PncpService, AnaliseService],
  exports: [LicitacoesService, AnaliseService],
})
export class LicitacoesModule {}
