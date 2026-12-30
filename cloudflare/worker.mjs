import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';

// O objeto sai da memória depois de uns 10 s parado e volta no próximo pedido,
// mas o que está fora da classe pode continuar vivo. Por isso cada volta fecha o
// servidor antigo e usa outra porta: repetir a mesma dá "EADDRINUSE".
let proximaPorta = 3000;
let servidorAntigo;

/**
 * O NestJS inteiro roda aqui dentro. No plano grátis um Worker comum só tem 10 ms
 * de processamento por pedido, pouco para ler um edital; o Durable Object tem 30 s.
 */
export class Api extends DurableObject {
  iniciar() {
    this.ligado ??= ligar(this.ctx.storage).catch((e) => {
      this.ligado = undefined; // falhou? tenta de novo no próximo pedido
      throw e;
    });
    return this.ligado;
  }

  async fetch(pedido) {
    const { porta } = await this.iniciar();
    // IP verdadeiro do visitante, para o limite de pedidos não ser burlado.
    const headers = new Headers(pedido.headers);
    headers.set(
      'x-forwarded-for',
      pedido.headers.get('cf-connecting-ip') ?? '',
    );
    return handleAsNodeRequest(porta, new Request(pedido, { headers }));
  }

  async enviarAlertas() {
    await this.ctx.storage.deleteAll(); // é só cache: começa o dia com dados novos
    const { app } = await this.iniciar();
    const { AlertasService } =
      await import('../dist/alertas/alertas.service.js');
    return app.get(AlertasService).executar();
  }
}

async function ligar(armazem) {
  await import('reflect-metadata');
  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('../dist/app.module.js');
  const { CacheService } = await import('../dist/cache/cache.service.js');
  const { configurar } = await import('../dist/configurar.js');

  const app = await NestFactory.create(AppModule, {
    logger: ['warn', 'error'],
  });
  configurar(app);
  app.get(CacheService).armazem = armazem;

  servidorAntigo?.close();
  const porta = proximaPorta++;
  await app.listen(porta);
  servidorAntigo = app.getHttpServer();
  return { app, porta };
}

const servidor = (env) =>
  env.API.get(env.API.idFromName('principal'), { locationHint: 'enam' }); // perto do banco

export default {
  fetch: (pedido, env) => servidor(env).fetch(pedido),

  /** Todo dia de manhã, no horário do wrangler.jsonc. */
  async scheduled(_evento, env) {
    const resultado = await servidor(env).enviarAlertas();
    console.log('Alertas:', JSON.stringify(resultado));
  },
};
