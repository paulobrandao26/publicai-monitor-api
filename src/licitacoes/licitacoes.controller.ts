import { Controller, Get, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  Length,
  Min,
} from 'class-validator';
import { LicitacoesService } from './licitacoes.service';
import { UFS } from './ufs';

// "a, b" vira ["a", "b"]. Um valor só continua funcionando.
const separar = ({ value }: { value: unknown }) =>
  typeof value === 'string'
    ? value
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
    : value;

class BuscarDto {
  @Transform(separar)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(15)
  @Length(2, 80, { each: true })
  palavra: string[];

  @IsOptional()
  @Transform(separar)
  @IsArray()
  @ArrayMaxSize(5)
  @IsIn(UFS, { each: true })
  uf?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  valorMin?: number;

  @IsOptional()
  @IsIn(['true', 'false'])
  soFederal?: string;
}

@Controller('licitacoes')
export class LicitacoesController {
  constructor(private readonly licitacoes: LicitacoesService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get('buscar')
  buscar(@Query() q: BuscarDto) {
    return this.licitacoes.buscar({
      palavras: q.palavra,
      ufs: q.uf ?? [],
      valorMin: q.valorMin ?? null,
      valorMax: null,
      soFederal: q.soFederal === 'true',
    });
  }
}
