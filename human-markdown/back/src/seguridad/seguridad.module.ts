import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { OriginGuard } from './origin.guard.js';
import { TokenGuard } from './token.guard.js';

/**
 * Protección de la API. `OriginGuard` y `TokenGuard` son globales (`APP_GUARD`
 * con `useExisting` para poder sustituirlos con `overrideProvider(...)` en los
 * tests). Los guards globales se ejecutan en el orden en que se registran:
 * primero `Host`/`Origin` (403) y luego el token (401). No cambiar el orden.
 */
@Module({
  imports: [ArranqueConfigModule],
  providers: [
    OriginGuard,
    { provide: APP_GUARD, useExisting: OriginGuard },
    TokenGuard,
    { provide: APP_GUARD, useExisting: TokenGuard },
  ],
})
export class SeguridadModule {}
