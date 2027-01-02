import type { Estado, Grafo, Id, Nodo, Pieza, Relacion } from './tipos.ts';

/** El grafo, listo para recorrerlo. Solo lectura: nadie modifica lo que devuelve. */
export interface Arbol {
  existe(id: unknown): id is Id;
  /** Falla si no existe: para un id que puede venir de fuera, antes `existe`. */
  nodo(id: Id): Nodo;
  /** Como `nodo`, para cuando se sabe que no es una carpeta. Falla si lo es. */
  pieza(id: Id): Pieza;
  esCarpeta(id: Id): boolean;
  /** Ordenados por id. `""` es la raíz. */
  hijos(id: Id): readonly Id[];
  /** De la raíz al propio nodo, con él incluido. La de `""`, vacía. */
  ruta(id: Id): readonly Id[];
  /** Los ficheros de dentro, por orden de id; él mismo, si lo es. */
  piezas(id: Id): readonly Id[];
  /** Ordenadas por de, a, clase y en. */
  readonly relaciones: readonly Relacion[];
  /** Las que tienen esa pieza en `de` y en `a`. De una carpeta, ninguna. */
  salen(id: Id): readonly Relacion[];
  entran(id: Id): readonly Relacion[];
  readonly estados: readonly Estado[];
}

/** Por código de carácter, no con localeCompare: el orden no puede depender del idioma del navegador. */
const comparar = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const NADA: readonly never[] = [];

export function crearArbol(grafo: Grafo): Arbol {
  const nodos = new Map<Id, Nodo>(grafo.nodos.map(n => [n.id, n]));
  const hijos = new Map<Id, Id[]>();
  for (const n of [...grafo.nodos].sort((a, b) => comparar(a.id, b.id))) anadir(hijos, n.padre ?? '', n.id);

  const relaciones = [...grafo.relaciones].sort((a, b) =>
    comparar(a.de, b.de) || comparar(a.a, b.a) || comparar(a.clase, b.clase) || comparar(a.en, b.en));
  const salen = new Map<Id, Relacion[]>(), entran = new Map<Id, Relacion[]>();
  for (const r of relaciones) { anadir(salen, r.de, r); anadir(entran, r.a, r); }

  const nodo = (id: Id): Nodo => {
    const n = nodos.get(id);
    if (!n) throw new Error(`No hay ningún nodo «${id}»`);
    return n;
  };
  const rutas = new Map<Id, readonly Id[]>([['', NADA]]), piezas = new Map<Id, readonly Id[]>();
  const ruta = (id: Id): readonly Id[] => recordar(rutas, id, () => [...ruta(nodo(id).padre ?? ''), id]);
  const piezasDe = (id: Id): readonly Id[] => recordar(piezas, id, () =>
    id !== '' && nodo(id).clase === 'fichero' ? [id] : (hijos.get(id) ?? NADA).flatMap(piezasDe).sort(comparar));

  return {
    existe: (id): id is Id => typeof id === 'string' && nodos.has(id),
    nodo,
    pieza(id) {
      const n = nodo(id);
      if (n.clase !== 'fichero') throw new Error(`«${id}» es una carpeta, no una pieza`);
      return n;
    },
    esCarpeta: id => nodo(id).clase === 'carpeta',
    hijos: id => hijos.get(id) ?? NADA,
    ruta,
    piezas: piezasDe,
    relaciones,
    salen: id => salen.get(id) ?? NADA,
    entran: id => entran.get(id) ?? NADA,
    estados: grafo.estados,
  };
}

function anadir<T>(mapa: Map<Id, T[]>, clave: Id, valor: T): void {
  const lista = mapa.get(clave);
  if (lista) lista.push(valor); else mapa.set(clave, [valor]);
}
function recordar<T>(mapa: Map<Id, T>, clave: Id, calcular: () => T): T {
  let valor = mapa.get(clave);
  if (valor === undefined) { valor = calcular(); mapa.set(clave, valor); }
  return valor;
}
