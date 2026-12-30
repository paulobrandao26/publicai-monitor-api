import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { LicitacoesService } from './licitacoes.service';
import { UFS } from './ufs';

class BuscarDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 80)
  palavra: string;

  @IsOptional()
  @IsIn(UFS)
  uf?: string;
}

@Controller('licitacoes')
export class LicitacoesController {
  constructor(private readonly licitacoes: LicitacoesService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get('buscar')
  buscar(@Query() { palavra, uf }: BuscarDto) {
    return this.licitacoes.buscar(palavra, uf);
  }
}
