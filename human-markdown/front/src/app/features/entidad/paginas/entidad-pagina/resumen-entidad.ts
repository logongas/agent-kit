import type { Entidad, Especificacion } from '../../../../core/spec/modelo';
import { cuantos } from '../../../../core/spec/referencias';

/** «5 campos · 3 operaciones». */
export function resumenDeEntidad(m: Especificacion, e: Entidad): string {
  return `${cuantos(e.campos.length + e.relaciones.length, 'campo')} · ${cuantos(m.operacionesPermitidasDe(e.nombre).length, 'operación', 'operaciones')}`;
}
