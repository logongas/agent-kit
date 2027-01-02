import type { Estado, Grafo, IdEstado } from '../../../../../../../grafo/index.ts';

export interface FilaEstado extends Estado {
  /** Cuántas hay de ese estado en todo el grafo. */
  readonly piezas: number;
}

/** Los estados del grafo, en su orden. «Borrado» solo sale si hay alguna pieza borrada. */
export function filasDeEstado({ estados, nodos }: Grafo): FilaEstado[] {
  const piezas = new Map<IdEstado, number>();
  for (const nodo of nodos) {
    if (nodo.clase === 'fichero') piezas.set(nodo.estado, (piezas.get(nodo.estado) ?? 0) + 1);
  }
  return estados
    .map((estado) => ({ ...estado, piezas: piezas.get(estado.id) ?? 0 }))
    .filter(({ id, piezas }) => id !== 'borrado' || piezas > 0);
}
