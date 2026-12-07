import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

/** Token con el que los e2e arrancan la app (`ArranqueConfig.token`). */
export const TOKEN_DE_PRUEBA = 'token-de-prueba';

/**
 * Puerto con el que los e2e arrancan la app (`ArranqueConfig.port`). Supertest
 * escucha en un puerto efímero y manda ese en `Host`, que `OriginGuard`
 * rechazaría: el helper manda en `Host` el del `ArranqueConfig` de prueba.
 */
export const PUERTO_DE_PRUEBA = 3000;

/** `Host` válido para `OriginGuard` con el `ArranqueConfig` de prueba. */
export const HOST_DE_PRUEBA = `127.0.0.1:${PUERTO_DE_PRUEBA}`;

/** Cliente de supertest que manda un `Host` propio, sin token. */
export function conHost(app: INestApplication) {
  return request.agent(app.getHttpServer()).set('Host', HOST_DE_PRUEBA);
}

/** Cliente de supertest que manda `Host` propio y `X-HM-Token` en cada llamada a `/api`. */
export function conToken(app: INestApplication) {
  return conHost(app).set('X-HM-Token', TOKEN_DE_PRUEBA);
}
