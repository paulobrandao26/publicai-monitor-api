import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';

const PORTA = 3000;

/**
 * O NestJS inteiro roda aqui dentro. No plano grátis um Worker comum só tem 10 ms
 * de processamento por pedido, pouco para ler um edital; o Durable Object tem 30 s.
 */
export class Api extends DurableObject {
  iniciar() {
    this.app ??= ligar().catch((e) => {
      this.app = undefined; // falhou? tenta de novo no próximo pedido
      throw e;
    });
    return this.app;
  }

  async fetch(pedido) {
    await this.iniciar();
    // IP verdadeiro do visitante, para o limite de pedidos não ser burlado.
    const headers = new Headers(pedido.headers);
    headers.set(
      'x-forwarded-for',
      pedido.headers.get('cf-connecting-ip') ?? '',
    );
    return handleAsNodeRequest(PORTA, new Request(pedido, { headers }));
  }

  async enviarAlertas() {
    const app = await this.iniciar();
    const { AlertasService } =
      await import('../dist/alertas/alertas.service.js');
    return app.get(AlertasService).executar();
  }
}

async function ligar() {
  await import('reflect-metadata');
  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('../dist/app.module.js');
  const { configurar } = await import('../dist/configurar.js');
  const app = await NestFactory.create(AppModule);
  configurar(app);
  await app.listen(PORTA);
  return app;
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
