import { cuantos } from '../../../../core/spec/referencias';
import type { CasoUso, Especificacion } from '../../../../core/spec/modelo';
import type { PestanaCaso } from '../../componentes/caso-pane/caso-pane';

export type { PestanaCaso };

/** Lo que enseña la página de casos de uso: el caso activo, su pestaña (`null` = la recordada) y el escenario a destacar. */
export interface ResolucionCaso {
  caso: CasoUso | undefined;
  pestana: PestanaCaso | null;
  destacar: string | null;
}

/** La pestaña de la URL si es una de las conocidas; si no, `null`. */
function pestanaDeUrl(pestana: string | null | undefined): PestanaCaso | null {
  return pestana === 'flujo' || pestana === 'escenarios' || pestana === 'descripcion' ? pestana : null;
}

/**
 * `id` puede ser un `CU-nn` o un `ESC-nn`; `pestana` es la de la URL (o `null` si no hay).
 * - `CU-nn`: su caso y la pestaña de la URL (`null` = usar la recordada).
 * - `ESC-nn`: el caso del escenario, la pestaña `'escenarios'` y `destacar = 'ESC-nn'`.
 * - Sin id o desconocido: el primer caso, la pestaña de la URL y nada que destacar.
 */
export function resolverCaso(m: Especificacion, id: string | null | undefined, pestana: string | null | undefined): ResolucionCaso {
  const deUrl = pestanaDeUrl(pestana);

  const caso = id ? m.casos.find((c) => c.id === id) : undefined;
  if (caso) return { caso, pestana: deUrl, destacar: null };

  const escenario = id ? m.escenarios.find((e) => e.id === id) : undefined;
  const delEscenario = escenario ? m.casos.find((c) => c.id === escenario.caso) : undefined;
  if (escenario && delEscenario) return { caso: delEscenario, pestana: 'escenarios', destacar: escenario.id };

  return { caso: m.casos[0], pestana: deUrl, destacar: null };
}

/** «5 pasos · 2 alternativas · 3 escenarios». */
export function resumenDeCaso(m: Especificacion, c: CasoUso): string {
  return [cuantos(c.pasos.length, 'paso'), cuantos(c.alternativas.length, 'alternativa'), cuantos(m.escenariosDe(c.id).length, 'escenario')].join(' · ');
}
