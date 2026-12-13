import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { ArranqueConfig } from '../config/arranque.config.js';

/**
 * Guard global contra otras webs y contra DNS rebinding: la petición debe ir
 * dirigida al propio servidor.
 *
 * - `Host` debe ser `127.0.0.1:<puerto>` o `localhost:<puerto>` (puerto de
 *   `ArranqueConfig`). Un dominio ajeno que resuelva a 127.0.0.1 manda su
 *   propio `Host` y se rechaza.
 * - `Origin`, si viene, debe ser `http://127.0.0.1:<puerto>` o
 *   `http://localhost:<puerto>`. Sin `Origin` (un GET del mismo origen,
 *   `curl`) se deja pasar: el token ya protege. `Origin: null` no es el propio
 *   servidor y se rechaza.
 *
 * Se aplica a TODAS las rutas, también a las marcadas con `@Publico()`: el
 * `index.html` que sirve el back lleva el token, así que un `Host` ajeno
 * también ahí lo filtraría (`@Publico()` solo quita el token, no esto).
 *
 * Orden: se registra antes que `TokenGuard` en `SeguridadModule`, así que un
 * `Host` u `Origin` ajeno responde 403 aunque falte el token (no 401).
 * Falla: 403 con `{ mensajes }` (lo da `ErroresFilter`).
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly hostsPermitidos: ReadonlySet<string>;
  private readonly originsPermitidos: ReadonlySet<string>;

  constructor(config: ArranqueConfig) {
    const hosts = [`127.0.0.1:${config.port}`, `localhost:${config.port}`];
    this.hostsPermitidos = new Set(hosts);
    this.originsPermitidos = new Set(hosts.map((h) => `http://${h}`));
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();

    // El nombre del host no distingue mayúsculas (RFC 3986).
    const host = req.header('host')?.toLowerCase();
    if (host === undefined || !this.hostsPermitidos.has(host)) {
      throw new ForbiddenException('El Host no es el del servidor');
    }

    const origin = req.header('origin');
    if (
      origin !== undefined &&
      !this.originsPermitidos.has(origin.toLowerCase())
    ) {
      throw new ForbiddenException('El Origin no es el del servidor');
    }
    return true;
  }
}
