import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Pool, QueryResultRow } from 'pg';

const TABELAS = `
CREATE TABLE IF NOT EXISTS perfis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  descricao text NOT NULL,
  palavras text[] NOT NULL,
  ufs text[] NOT NULL,
  valor_min double precision,
  valor_max double precision,
  nota_minima int NOT NULL DEFAULT 6,
  telegram_chat_id text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE perfis ADD COLUMN IF NOT EXISTS so_federal boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS avaliacoes (
  perfil_id uuid NOT NULL REFERENCES perfis(id) ON DELETE CASCADE,
  licitacao_id text NOT NULL,
  nota int NOT NULL,
  enviada boolean NOT NULL,
  avaliada_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (perfil_id, licitacao_id)
);`;

@Injectable()
export class BancoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BancoService.name);
  private readonly pool = process.env.DATABASE_URL
    ? new Pool({ connectionString: process.env.DATABASE_URL, max: 5 })
    : null;
  private preparo?: Promise<unknown>;

  get configurado(): boolean {
    return this.pool !== null;
  }

  onModuleInit() {
    if (!this.pool) {
      this.logger.warn(
        'DATABASE_URL não definida: perfis e alertas desligados.',
      );
      return;
    }
    // Conexão parada que cai (o Neon dorme) não pode derrubar o servidor.
    this.pool.on('error', (e) => this.logger.warn(`Banco: ${e.message}`));
  }

  async onModuleDestroy() {
    await this.pool?.end();
  }

  async consultar<T extends QueryResultRow>(
    sql: string,
    valores: unknown[] = [],
  ): Promise<T[]> {
    if (!this.pool) {
      throw new ServiceUnavailableException(
        'Perfis e alertas ainda não estão ligados neste servidor.',
      );
    }
    // Cria as tabelas no primeiro uso; se falhar, tenta de novo na próxima.
    this.preparo ??= this.pool.query(TABELAS).catch((e) => {
      this.preparo = undefined;
      throw e;
    });
    await this.preparo;
    return (await this.pool.query<T>(sql, valores)).rows;
  }
}
