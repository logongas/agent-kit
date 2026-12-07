import type { Especificacion } from '../../../../core/spec/modelo';
import { cuantos } from '../../../../core/spec/referencias';

/** «2 casos de uso · 1 operación» o «sin casos de uso». */
export function resumenDeActor(m: Especificacion, actor: { nombre: string }): string {
  const casos = m.casosDeActor(actor.nombre).length;
  const operaciones = m.operacionesSueltasDeActor(actor.nombre).length;
  const partes = [casos && cuantos(casos, 'caso de uso', 'casos de uso'), operaciones && cuantos(operaciones, 'operación', 'operaciones')].filter(
    (parte): parte is string => !!parte,
  );
  return partes.length ? partes.join(' · ') : 'sin casos de uso';
}
