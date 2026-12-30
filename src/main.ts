import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configurar } from './configurar';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configurar(app);
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
