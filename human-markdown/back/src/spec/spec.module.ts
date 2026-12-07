import { Module } from '@nestjs/common';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { SpecController } from './spec.controller.js';
import { SpecFileService } from './spec-file.service.js';

/** Lectura de `spec.json`: los endpoints de lectura y `SpecFileService`, que también usa `VistaModule`. */
@Module({
  imports: [ArranqueConfigModule],
  controllers: [SpecController],
  providers: [SpecFileService],
  exports: [SpecFileService],
})
export class SpecModule {}
