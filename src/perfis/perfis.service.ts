import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BancoService } from '../banco/banco.service';
import type { PerfilDto } from './perfil.dto';

export interface Perfil {
  id: string;
  nome: string;
  descricao: string;
  palavras: string[];
  ufs: string[];
  valorMin: number | null;
  valorMax: number | null;
  notaMinima: number;
  soFederal: boolean;
  chatId: string | null;
}

const COLUNAS = `id, nome, descricao, palavras, ufs, valor_min AS "valorMin",
  valor_max AS "valorMax", nota_minima AS "notaMinima", so_federal AS "soFederal",
  telegram_chat_id AS "chatId"`;

@Injectable()
export class PerfisService {
  constructor(private readonly banco: BancoService) {}

  async criar(dto: PerfilDto): Promise<Perfil> {
    const [perfil] = await this.banco.consultar<Perfil>(
      `INSERT INTO perfis (nome, descricao, palavras, ufs, valor_min, valor_max, nota_minima, so_federal)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLUNAS}`,
      this.valores(dto),
    );
    return perfil;
  }

  async atualizar(id: string, dto: PerfilDto): Promise<Perfil> {
    const [perfil] = await this.banco.consultar<Perfil>(
      `UPDATE perfis SET nome = $1, descricao = $2, palavras = $3, ufs = $4,
         valor_min = $5, valor_max = $6, nota_minima = $7, so_federal = $8
       WHERE id = $9 RETURNING ${COLUNAS}`,
      [...this.valores(dto), id],
    );
    if (!perfil) throw new NotFoundException('Perfil não encontrado.');
    // O perfil mudou: o que foi descartado antes pode servir agora.
    await this.banco.consultar(
      'DELETE FROM avaliacoes WHERE perfil_id = $1 AND NOT enviada',
      [id],
    );
    return perfil;
  }

  async obter(id: string): Promise<Perfil> {
    const [perfil] = await this.banco.consultar<Perfil>(
      `SELECT ${COLUNAS} FROM perfis WHERE id = $1`,
      [id],
    );
    if (!perfil) throw new NotFoundException('Perfil não encontrado.');
    return perfil;
  }

  async remover(id: string): Promise<void> {
    await this.banco.consultar('DELETE FROM perfis WHERE id = $1', [id]);
  }

  listarComAlerta(): Promise<Perfil[]> {
    return this.banco.consultar<Perfil>(
      `SELECT ${COLUNAS} FROM perfis WHERE telegram_chat_id IS NOT NULL ORDER BY criado_em`,
    );
  }

  async conectarTelegram(id: string, chatId: string): Promise<Perfil | null> {
    const [perfil] = await this.banco.consultar<Perfil>(
      `UPDATE perfis SET telegram_chat_id = $2 WHERE id = $1 RETURNING ${COLUNAS}`,
      [id, chatId],
    );
    return perfil ?? null;
  }

  async desconectarTelegram(chatId: string): Promise<void> {
    await this.banco.consultar(
      'UPDATE perfis SET telegram_chat_id = NULL WHERE telegram_chat_id = $1',
      [chatId],
    );
  }

  async idsJaAvaliados(perfilId: string): Promise<Set<string>> {
    const linhas = await this.banco.consultar<{ id: string }>(
      'SELECT licitacao_id AS id FROM avaliacoes WHERE perfil_id = $1',
      [perfilId],
    );
    return new Set(linhas.map((l) => l.id));
  }

  async idsEnviados(perfilId: string): Promise<Set<string>> {
    const linhas = await this.banco.consultar<{ id: string }>(
      'SELECT licitacao_id AS id FROM avaliacoes WHERE perfil_id = $1 AND enviada',
      [perfilId],
    );
    return new Set(linhas.map((l) => l.id));
  }

  async registrarAvaliacoes(
    perfilId: string,
    itens: { id: string; nota: number; enviada: boolean }[],
  ): Promise<void> {
    if (itens.length === 0) return;
    await this.banco.consultar(
      `INSERT INTO avaliacoes (perfil_id, licitacao_id, nota, enviada)
       SELECT $1, * FROM unnest($2::text[], $3::int[], $4::boolean[])
       ON CONFLICT (perfil_id, licitacao_id)
       DO UPDATE SET nota = EXCLUDED.nota, enviada = avaliacoes.enviada OR EXCLUDED.enviada`,
      [
        perfilId,
        itens.map((i) => i.id),
        itens.map((i) => i.nota),
        itens.map((i) => i.enviada),
      ],
    );
  }

  private valores(dto: PerfilDto): unknown[] {
    const min = dto.valorMin ?? null;
    const max = dto.valorMax ?? null;
    if (min !== null && max !== null && min > max) {
      throw new BadRequestException('O valor mínimo é maior que o máximo.');
    }
    return [
      dto.nome,
      dto.descricao,
      dto.palavras,
      dto.ufs,
      min,
      max,
      dto.notaMinima ?? 6,
      dto.soFederal ?? false,
    ];
  }
}
