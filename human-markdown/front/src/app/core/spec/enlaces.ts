import type { Params } from '@angular/router';

import type { IdVista } from '../revision/claves-vista';
import type { Regla } from './modelo';
import { REGLA_TIPOS, tipoRef } from './referencias';

/** La regla de la que depende el destino: una `RES` de campo no tiene página propia, vive en la fila de su campo. */
type ReglaDeEnlace = Pick<Regla, 'tipo' | 'entidad' | 'campo'>;

/** `true` si la regla es una `RES` de campo (la que lleva `campo:` y su entidad). */
const esRestriccionDeCampo = (regla?: ReglaDeEnlace): regla is ReglaDeEnlace & { entidad: string; campo: string } =>
  regla?.tipo === 'RES' && !!regla.campo && !!regla.entidad;

/**
 * Ruta de una referencia al artefacto de la spec que nombra; `null` si el tipo no se conoce.
 * Con la `regla` a la que se refiere el id, una `RES` de campo lleva a su entidad (la fila del campo, con `parametrosDeReferencia`).
 */
export function rutaDeReferencia(id: string, regla?: ReglaDeEnlace): string[] | null {
  if (!/^[A-Z]+-\d{2}$/.test(id)) return null;
  const tipo = tipoRef(id);
  if (tipo === 'R') return ['/requisitos', id];
  if ((REGLA_TIPOS as readonly string[]).includes(tipo)) return esRestriccionDeCampo(regla) ? ['/entidades', regla.entidad] : ['/reglas', id];
  if (tipo === 'CU' || tipo === 'ESC') return ['/casos', id];
  if (tipo === 'P') return ['/pantallas', id];
  if (tipo === 'S' || tipo === 'Q') return ['/pendiente', id];
  return null;
}

/** Parámetros de consulta de `rutaDeReferencia`: `{ campo }` para una `RES` de campo, que abre su entidad con el campo destacado; sin ellos para el resto. */
export const parametrosDeReferencia = (regla?: ReglaDeEnlace): Params | undefined =>
  esRestriccionDeCampo(regla) ? { campo: regla.campo } : undefined;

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
