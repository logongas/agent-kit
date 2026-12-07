import { timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ArranqueConfig } from '../config/arranque.config.js';
import { ES_PUBLICO } from './publico.decorator.js';

/** Cabecera donde el front manda el token de este arranque (decisión 11 de fases.md). */
export const CABECERA_TOKEN = 'x-hm-token';

/**
 * Guard global: exige la cabecera `X-HM-Token` igual al token del arranque
 * (`ArranqueConfig.token`), comparada en tiempo constante. Falta o no
 * coincide: 401 con `{ mensajes }` (lo da `ErroresFilter`). Lo marcado con
 * `@Publico()` (lo que sirve el front) no lo exige.
 */
@Injectable()
export class TokenGuard implements CanActivate {
  constructor(
    private readonly config: ArranqueConfig,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const publico = this.reflector.getAllAndOverride<boolean | undefined>(
      ES_PUBLICO,
      [context.getHandler(), context.getClass()],
    );
    if (publico) return true;

    const recibido = context
      .switchToHttp()
      .getRequest<Request>()
      .header(CABECERA_TOKEN);
    if (!this.coincide(recibido)) {
      throw new UnauthorizedException('Falta el token o no es válido');
    }
    return true;
  }

  private coincide(recibido: string | undefined): boolean {
    if (recibido === undefined) return false;
    const esperado = Buffer.from(this.config.token);
    const real = Buffer.from(recibido);
    // `timingSafeEqual` exige la misma longitud: otra longitud es que no coincide.
    return real.length === esperado.length && timingSafeEqual(real, esperado);
  }
}
