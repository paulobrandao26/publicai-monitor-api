import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { UFS } from '../licitacoes/ufs';

const aparar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const apararLista = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map((v) => (typeof v === 'string' ? v.trim() : v))
    : value;

export class PerfilDto {
  @Transform(aparar)
  @IsString()
  @Length(2, 80)
  nome: string;

  /** O que a empresa vende, com as palavras dela. É o que a IA lê para dar a nota. */
  @Transform(aparar)
  @IsString()
  @Length(10, 600)
  descricao: string;

  @Transform(apararLista)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(15)
  @IsString({ each: true })
  @Length(2, 60, { each: true })
  palavras: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsIn(UFS, { each: true })
  ufs: string[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  valorMin?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  valorMax?: number | null;

  @IsOptional()
  @IsBoolean()
  soFederal?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  notaMinima?: number;
}
