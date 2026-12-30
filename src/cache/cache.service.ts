import { Global, Injectable, Logger, Module } from '@nestjs/common';

/** Onde o cache fica quando o servidor sai da memória (no Cloudflare, o Durable Object). */
export interface Armazem {
  get(chave: string): Promise<unknown>;
  put(chave: string, valor: unknown): Promise<void>;
}

export interface Guardado<T> {
  dados: T;
  salvoEm: number;
}

const MAX_NA_MEMORIA = 20;

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly memoria = new Map<string, Guardado<unknown>>();
  /** Sem armazém (na sua máquina e nos testes), guarda só na memória. */
  armazem?: Armazem;

  async ler<T>(chave: string): Promise<Guardado<T> | undefined> {
    let item = this.memoria.get(chave);
    if (!item && this.armazem) {
      item = (await this.armazem.get(chave).catch(() => undefined)) as
        | Guardado<unknown>
        | undefined;
      if (item) this.lembrar(chave, item);
    }
    return item as Guardado<T> | undefined;
  }

  async guardar(chave: string, dados: unknown): Promise<void> {
    const item = { dados, salvoEm: Date.now() };
    this.lembrar(chave, item);
    try {
      await this.armazem?.put(chave, item);
    } catch (e) {
      // Grande demais para o armazém? Continua na memória, sem quebrar o pedido.
      this.logger.warn(`Não guardou ${chave}: ${String(e)}`);
    }
  }

  private lembrar(chave: string, item: Guardado<unknown>) {
    this.memoria.delete(chave);
    this.memoria.set(chave, item);
    if (this.memoria.size > MAX_NA_MEMORIA)
      this.memoria.delete([...this.memoria.keys()][0]);
  }
}

@Global()
@Module({ providers: [CacheService], exports: [CacheService] })
export class CacheModule {}
