import { HttpErrorResponse } from '@angular/common/http';

/** URL base del API: la sirve el back de `back/`, el mismo que sirve este front. No hay mock ni proxy. */
export const API_BASE_URL = '/api';

/** Monta la URL de un recurso del API: `apiUrl('spec.json')` → `/api/spec.json`. */
export function apiUrl(...partes: (string | number)[]): string {
  return [API_BASE_URL, ...partes.map((p) => encodeURIComponent(String(p)))].join('/');
}

/** Saca los mensajes de una respuesta de error del API. */
export function mensajesError(error: unknown): string[] {
  if (error instanceof HttpErrorResponse) {
    const cuerpo = error.error;
    if (Array.isArray(cuerpo?.mensajes)) return cuerpo.mensajes.map(String);
    if (typeof cuerpo?.mensaje === 'string') return [cuerpo.mensaje];
    return [`${error.status} ${error.statusText}`.trim()];
  }
  return [error instanceof Error ? error.message : String(error)];
}
