import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

/** Cuerpo de todo error del back: lo que lee `mensajesError()` del front. */
export interface CuerpoError {
  mensajes: string[];
}

const MENSAJE_ERROR_INTERNO = 'Error interno del servidor';

/**
 * Filtro global: todo error responde `{ mensajes: string[] }`.
 * Una `HttpException` conserva su status; cualquier otro error es un 500 genérico
 * (el detalle va al log, no al cliente).
 */
@Catch()
export class ErroresFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErroresFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const cuerpo: CuerpoError = { mensajes: mensajesDe(exception) };
      res.status(exception.getStatus()).json(cuerpo);
      return;
    }

    this.logger.error(exception);
    const cuerpo: CuerpoError = { mensajes: [MENSAJE_ERROR_INTERNO] };
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(cuerpo);
  }
}

function mensajesDe(exception: HttpException): string[] {
  const respuesta = exception.getResponse();
  const mensaje =
    typeof respuesta === 'string'
      ? respuesta
      : (respuesta as { message?: unknown }).message;

  if (Array.isArray(mensaje)) {
    return mensaje.map(String);
  }
  if (typeof mensaje === 'string') {
    return [mensaje];
  }
  return [exception.message];
}
