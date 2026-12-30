import { Controller, Get, Param } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Matches } from 'class-validator';
import { EditaisService } from './editais.service';

// Só números: estes valores entram no endereço do PNCP.
class CompraDto {
  @Matches(/^\d{14}$/)
  cnpj: string;

  @Matches(/^20\d{2}$/)
  ano: string;

  @Matches(/^\d{1,8}$/)
  sequencial: string;
}

@Controller('editais')
export class EditaisController {
  constructor(private readonly editais: EditaisService) {}

  /** O que foi possível ler do edital, com uma amostra dos trechos. */
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Get(':cnpj/:ano/:sequencial')
  async ver(@Param() compra: CompraDto) {
    const { arquivos, trechos } = await this.editais.ler(compra);
    return { arquivos, total: trechos.length, amostra: trechos.slice(0, 3) };
  }
}
