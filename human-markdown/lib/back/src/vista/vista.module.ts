import { Module } from '@nestjs/common';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { SpecModule } from '../spec/spec.module.js';
import { VistaController } from './vista.controller.js';
import { VistaService } from './vista.service.js';

/** Escritura de `vista` en `spec.json` (`VistaService`). `PATCH /api/vista` (`VistaController`). */
@Module({
  imports: [ArranqueConfigModule, SpecModule],
  controllers: [VistaController],
  providers: [VistaService],
  exports: [VistaService],
})
export class VistaModule {}
