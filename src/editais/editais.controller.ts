import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';
import { EditaisService } from './editais.service';
import { PerguntasService } from './perguntas.service';

// Só números: estes valores entram no endereço do PNCP.
class CompraDto {
  @Matches(/^\d{14}$/)
  cnpj: string;

  @Matches(/^20\d{2}$/)
  ano: string;

  @Matches(/^\d{1,8}$/)
  sequencial: string;
}

class PerguntaDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(3, 300)
  pergunta: string;
}

@Controller('editais')
export class EditaisController {
  constructor(
    private readonly editais: EditaisService,
    private readonly perguntas: PerguntasService,
  ) {}

  /** O que foi possível ler do edital, com uma amostra dos trechos. */
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Get(':cnpj/:ano/:sequencial')
  async ver(@Param() compra: CompraDto) {
    const { arquivos, trechos } = await this.editais.ler(compra);
    return { arquivos, total: trechos.length, amostra: trechos.slice(0, 3) };
  }

  /** Responde usando só o texto do edital e mostra de onde tirou. */
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @HttpCode(200)
  @Post(':cnpj/:ano/:sequencial/perguntas')
  perguntar(@Param() compra: CompraDto, @Body() { pergunta }: PerguntaDto) {
    return this.perguntas.responder(compra, pergunta);
  }
}
