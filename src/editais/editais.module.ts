import { Module } from '@nestjs/common';
import { EditaisController } from './editais.controller';
import { EditaisService } from './editais.service';
import { PerguntasService } from './perguntas.service';

@Module({
  controllers: [EditaisController],
  providers: [EditaisService, PerguntasService],
  exports: [EditaisService],
})
export class EditaisModule {}
