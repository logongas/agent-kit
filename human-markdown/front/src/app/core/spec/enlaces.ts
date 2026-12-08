import type { Params } from '@angular/router';

import type { IdVista } from '../revision/claves-vista';
import { REGLA_TIPOS, tipoRef } from './referencias';

/** Ruta de una referencia al artefacto de la spec que nombra; `null` si el tipo no se conoce. */
export function rutaDeReferencia(id: string): string[] | null {
  if (!/^[A-Z]+-\d{2}$/.test(id)) return null;
  const tipo = tipoRef(id);
  if (tipo === 'R') return ['/requisitos', id];
  if ((REGLA_TIPOS as readonly string[]).includes(tipo)) return ['/reglas', id];
  if (tipo === 'CU' || tipo === 'ESC') return ['/casos', id];
  if (tipo === 'P') return ['/pantallas', id];
  if (tipo === 'S' || tipo === 'Q') return ['/pendiente', id];
  return null;
}

export const rutaDeEntidad = (nombre: string): string[] => ['/entidades', nombre];
export const rutaDeEstados = (entidad: string): string[] => ['/estados', entidad];
export const rutaDeActor = (nombre: string): string[] => ['/actores', nombre];
export const rutaDePantalla = (id: string): string[] => ['/pantallas', id];

/** Ruta de un caso de uso: `['/casos', id]` (pestaña «Flujo», la de por defecto) o `['/casos', id, 'escenarios']`. */
export const rutaDeCaso = (id: string, pestana?: 'flujo' | 'escenarios' | 'descripcion'): string[] =>
  pestana === 'escenarios' || pestana === 'descripcion' ? ['/casos', id, pestana] : ['/casos', id];

export type TipoDiagrama = 'entidades' | 'pantallas';

/** Un diagrama: `/diagramas-entidades` o `/diagramas-pantallas`, con el nombre del diagrama (no el de un elemento). */
export const rutaDeDiagrama = (tipo: TipoDiagrama, diagrama?: string): string[] =>
  diagrama ? [`/diagramas-${tipo}`, diagrama] : [`/diagramas-${tipo}`];

/** Parámetros de consulta que abren el detalle de un elemento en un diagrama: `{ entidad }` o `{ pantalla }`. */
export const parametrosDeDetalle = (tipo: TipoDiagrama, elemento: string): Params =>
  tipo === 'entidades' ? { entidad: elemento } : { pantalla: elemento };

/** Ruta de una vista del menú por su `IdVista`. */
export const rutaDeVista = (vista: IdVista): string[] => ['/', vista];
