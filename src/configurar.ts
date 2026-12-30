import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

/** Usado pelo servidor e pelos testes, para os dois se comportarem igual. */
export function configurar(app: NestExpressApplication) {
  app.enableCors();
  // O Cloudflare fica na frente; sem isto todos os visitantes teriam o mesmo IP.
  app.set('trust proxy', 1);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
}
