/**
 * Clave con la que `PosicionesService` guarda las posiciones de un diagrama de entidades o de pantallas:
 * `diagramas-<tipo>` si es el completo, `diagramas-<tipo>/<nombre>` si no.
 * No es la clave de revisión (`claveDiagrama` de `core/revision/claves-vista.ts`, que es `diagrama:<tipo>[/<nombre>]`).
 */
export const clavePosicionesDiagrama = (
  tipo: 'entidades' | 'pantallas',
  diagrama: { nombre: string; completo?: boolean },
): string => (diagrama.completo ? `diagramas-${tipo}` : `diagramas-${tipo}/${diagrama.nombre}`);

/** Clave con la que `PosicionesService` guarda las posiciones del diagrama de estados de una entidad: `estados/<entidad>`. */
export const clavePosicionesEstados = (entidad: string): string => `estados/${entidad}`;
