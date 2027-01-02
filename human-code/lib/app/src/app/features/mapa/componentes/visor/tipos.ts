import type { Id, IdEstado, Version } from '../../../../../../../grafo/index.ts';
import type { EstadoMapa } from '../../../../../../../visualizador/index.ts';

/** Lo que se elige en los paneles de la derecha. Vale para cualquier vista. */
export interface Filtros {
  /** Los marcados: solo se ven las piezas que están en uno de ellos. */
  readonly estados: readonly IdEstado[];
  readonly version: Version;
  /** Si salen las flechas de lo que usa lo seleccionado, o lo que está bajo el ratón. */
  readonly loQueUsa: boolean;
  /** Si salen las de quién lo usa. */
  readonly quienLoUsa: boolean;
  /** Si una interfaz y sus implementaciones salen por separado. */
  readonly implementaciones: boolean;
  /** No salen nunca, ni lo que llevan dentro. Puede haber alguna que no esté en este grafo. */
  readonly carpetasOcultas: readonly Id[];
}

export const FILTROS_AL_ABRIR: Filtros = {
  estados: ['nuevo', 'cambiado', 'receta', 'borrado'],
  version: 'ahora',
  loQueUsa: true,
  quienLoUsa: false,
  implementaciones: false,
  carpetasOcultas: [],
};

/** Lo que guarda el propio visor. Vuelve al principio al cambiar de vista, y no al cambiar los filtros. */
export interface EstadoVisor {
  readonly abiertas: readonly Id[];
  readonly seleccionado: Id | null;
  /** Posición en los pasos de la vista, desde 0. */
  readonly pasoActual: number | null;
  readonly bajoElRaton: Id | null;
  readonly encuadre: EstadoMapa['encuadre'];
}
