import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { TelegramService } from '../alertas/telegram.service';
import { LicitacoesService } from '../licitacoes/licitacoes.service';
import { PerfilDto } from './perfil.dto';
import { Perfil, PerfisService } from './perfis.service';

/**
 * Ainda não há login: o id (UUID aleatório) funciona como chave de acesso.
 * Por isso nenhuma rota lista perfis.
 */
@Controller('perfis')
export class PerfisController {
  constructor(
    private readonly perfis: PerfisService,
    private readonly licitacoes: LicitacoesService,
    private readonly telegram: TelegramService,
  ) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  async criar(@Body() dto: PerfilDto) {
    return this.publico(await this.perfis.criar(dto));
  }

  @Get(':id')
  async obter(@Param('id', ParseUUIDPipe) id: string) {
    return this.publico(await this.perfis.obter(id));
  }

  @Put(':id')
  async atualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PerfilDto,
  ) {
    return this.publico(await this.perfis.atualizar(id, dto));
  }

  @HttpCode(204)
  @Delete(':id')
  remover(@Param('id', ParseUUIDPipe) id: string) {
    return this.perfis.remover(id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get(':id/oportunidades')
  async oportunidades(@Param('id', ParseUUIDPipe) id: string) {
    const perfil = await this.perfis.obter(id);
    const [licitacoes, enviadas] = await Promise.all([
      this.licitacoes.buscarParaEmpresa(perfil),
      this.perfis.idsEnviados(id),
    ]);
    return licitacoes.map((l) => ({ ...l, avisada: enviadas.has(l.id) }));
  }

  // O número do chat não sai da API: a tela só precisa saber se está conectado.
  private publico({ chatId, ...perfil }: Perfil) {
    return {
      ...perfil,
      telegramConectado: chatId !== null,
      linkTelegram: this.telegram.linkConexao(perfil.id),
    };
  }
}
