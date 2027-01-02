/** Lo que comparten los tests del visualizador: el ejemplo, los estados al azar y grafos pequeños escritos a mano. */
import { crearArbol, type Arbol, type En, type Grafo, type Id, type IdEstado, type Relacion } from '../../grafo/index.ts';
import { azar, estadoDeVista, estadosAlAzar as sesentaEstados } from '../casos.ts';
import type { EstadoMapa } from '../tipos.ts';
import { leerEjemplo, leerMinimo } from '../../grafo/tests/datos.ts';

export { azar };

export const grafo: Grafo = leerEjemplo();
export const arbol: Arbol = crearArbol(grafo);

/** Lo que cambia en una vista del ejemplo al encender «Comparar con…»: se añaden sus piezas y sus flechas, y se abren sus carpetas. */
export function comparando(idDeVista: Id): Pick<EstadoMapa, 'abiertas' | 'visibles' | 'extra'> {
  const { abiertas, visibles, extra } = estadoDeVista(grafo, idDeVista), { comparar } = grafo.vistas.find(v => v.id === idDeVista)!;
  const sinRepetir = (ids: readonly Id[]): Id[] => [...new Set(ids)];
  return {
    abiertas: sinRepetir([...abiertas, ...comparar!.visibles.flatMap(id => arbol.ruta(id)).filter(arbol.esCarpeta)]),
    visibles: sinRepetir([...visibles!, ...comparar!.visibles]),
    extra: [...extra, ...comparar!.flechas.map(f => ({ ...f, papel: 'comparar' as const }))],
  };
}

export function barajar<T>(lista: readonly T[], al: () => number): T[] {
  const r = [...lista];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(al() * (i + 1));
    [r[i], r[j]] = [r[j]!, r[i]!];
  }
  return r;
}

export const estadosAlAzar = sesentaEstados(grafo);

/** Un grafo escrito a mano: las piezas por su id, con sus carpetas deducidas de las barras, y las relaciones [de, a, lo que cambie]. */
export function grafoDe(piezas: readonly Id[], relaciones: readonly (readonly [Id, Id, Partial<Relacion>?])[] = []): Grafo {
  const carpetas = new Set(piezas.flatMap(p => p.split('/').slice(0, -1).map((_, k, trozos) => trozos.slice(0, k + 1).join('/'))));
  const comun = (id: Id) => {
    const corte = id.lastIndexOf('/');
    return { id, padre: corte < 0 ? null : id.slice(0, corte), nombre: id.slice(corte + 1), en: 'ambas' as const };
  };
  return {
    ...leerMinimo(),
    nodos: [
      ...[...carpetas].map(id => ({ ...comun(id), clase: 'carpeta' as const })),
      ...piezas.map(id => ({
        ...comun(id), clase: 'fichero' as const, tipo: 'otro', estado: 'nuevo' as const, lineas: { mas: 10, menos: 0 }, ficheros: [], tests: [],
      })),
    ],
    relaciones: relaciones.map(([de, a, otros]) => ({ de, a, clase: 'usa', flujo: 'directo', en: 'ambas', ...otros })),
    ficheros: {}, pantallas: [], vistas: [], avisos: [], fuera: [],
  };
}
export const arbolDe = (...datos: Parameters<typeof grafoDe>): Arbol => crearArbol(grafoDe(...datos));

/** Una pieza de cada estado, una carpeta nueva, otra que solo existía antes y una relación de cada `en`. */
export function grafoDeVersiones(): Grafo {
  const estados: Record<Id, IdEstado> = {
    'k/nueva': 'nuevo', 'k/cambiada': 'cambiado', 'k/receta': 'receta', 'k/igual': 'igual', 'k/borrada': 'borrado',
    'k/reciente/a': 'nuevo', 'k/reciente/j/b': 'nuevo', 'k/vieja/a': 'borrado', 'otra/igual': 'igual', 'otra/borrada': 'borrado',
  };
  const enDe: Record<IdEstado, En> = { nuevo: 'ahora', receta: 'ahora', cambiado: 'ambas', igual: 'ambas', borrado: 'antes' };
  const g = grafoDe(Object.keys(estados), [
    ['k/cambiada', 'k/igual'], ['k/nueva', 'k/igual', { en: 'ahora' }], ['k/borrada', 'k/igual', { en: 'antes' }],
  ]);
  for (const n of g.nodos) {
    const dentro = new Set(Object.keys(estados).filter(p => p === n.id || p.startsWith(`${n.id}/`)).map(p => enDe[estados[p]!]));
    n.en = dentro.size === 1 ? [...dentro][0]! : 'ambas';
    if (n.clase === 'fichero') n.estado = estados[n.id]!;
  }
  return g;
}
