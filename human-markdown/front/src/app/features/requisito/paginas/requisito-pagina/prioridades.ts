import { Especificacion, Requisito } from '../../../../core/spec/modelo';

/** Un grupo de la lista de Requisitos: una prioridad y los requisitos que la tienen. */
export interface GrupoPrioridad {
  /** La clave de la lista y de la URL. */
  clave: 'imprescindible' | 'deseable' | 'fuera-de-alcance';
  /** El valor de `Requisito.prioridad`. */
  prioridad: string;
  nombre: string;
  que: string;
  requisitos: Requisito[];
}

const PRIORIDADES: Omit<GrupoPrioridad, 'requisitos'>[] = [
  { clave: 'imprescindible', prioridad: 'imprescindible', nombre: 'Imprescindibles', que: 'tienen que estar cubiertos' },
  { clave: 'deseable', prioridad: 'deseable', nombre: 'Deseables', que: 'se hacen si da tiempo' },
  { clave: 'fuera-de-alcance', prioridad: 'fuera de alcance', nombre: 'Fuera de alcance', que: 'no se hacen en esta versión' },
];

/** Los tres grupos de prioridad, siempre en ese orden, con sus requisitos. */
export function gruposDePrioridad(m: Especificacion): GrupoPrioridad[] {
  return PRIORIDADES.map((p) => ({ ...p, requisitos: m.requisitos.filter((r) => r.prioridad === p.prioridad) }));
}

/** `id` puede ser una clave de grupo o un `R-nn`; devuelve el grupo activo (el primero si no se reconoce) y el id a destacar (`R-nn` o `null`). */
export function resolverPrioridad(m: Especificacion, id: string | null | undefined): { grupo: GrupoPrioridad; destacar: string | null } {
  const grupos = gruposDePrioridad(m);
  const porClave = grupos.find((g) => g.clave === id);
  if (porClave) return { grupo: porClave, destacar: null };

  const porRequisito = id ? grupos.find((g) => g.requisitos.some((r) => r.id === id)) : undefined;
  if (porRequisito && id) return { grupo: porRequisito, destacar: id };

  return { grupo: grupos[0], destacar: null };
}
