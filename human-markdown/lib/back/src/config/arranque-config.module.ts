import { Module } from '@nestjs/common';
import { ArranqueConfig, arranqueConfigDelProceso } from './arranque.config.js';

/**
 * Exporta `ArranqueConfig`. No es global: lo importan los módulos que lo
 * necesiten. Los e2e lo sustituyen con `overrideProvider(ArranqueConfig)`.
 */
@Module({
  providers: [
    { provide: ArranqueConfig, useFactory: () => arranqueConfigDelProceso() },
  ],
  exports: [ArranqueConfig],
})
export class ArranqueConfigModule {}
