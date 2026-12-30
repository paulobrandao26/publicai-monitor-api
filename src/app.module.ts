import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AlertasModule } from './alertas/alertas.module';
import { AppController } from './app.controller';
import { BancoModule } from './banco/banco.module';
import { CacheModule } from './cache/cache.service';
import { EditaisModule } from './editais/editais.module';
import { LicitacoesModule } from './licitacoes/licitacoes.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Limite por visitante, para ninguém gastar a cota da IA.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    CacheModule,
    BancoModule,
    LicitacoesModule,
    EditaisModule,
    AlertasModule,
  ],
  controllers: [AppController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
