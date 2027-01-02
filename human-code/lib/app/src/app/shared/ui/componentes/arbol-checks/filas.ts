/** Un nodo del árbol, con los que cuelgan de él. */
export interface NodoArbol {
  /** No se repite en todo el árbol. */
  readonly id: string;
  readonly nombre: string;
  readonly hijas: readonly NodoArbol[];
}

/** Lo que hace falta para pintar un nodo. */
export interface Fila {
  readonly nombre: string;
  /** `null` en los de arriba. */
  readonly padre: string | null;
  readonly hijas: readonly string[];
  /** Cuántos tiene por encima. */
  readonly nivel: number;
  /** Está en la lista de marcados. */
  readonly marcado: boolean;
  /** Está dentro de uno marcado, a cualquier profundidad. No quita que también esté marcado él. */
  readonly dentroDeMarcado: boolean;
}

/** Todos los nodos del árbol, por su `id`, se vean o no. */
export function filasDe(
  nodos: readonly NodoArbol[],
  marcados: readonly string[],
): ReadonlyMap<string, Fila> {
  const lista = new Set(marcados);
  const filas = new Map<string, Fila>();
  const anadir = (
    { id, nombre, hijas }: NodoArbol,
    padre: string | null,
    nivel: number,
    dentroDeMarcado: boolean,
  ): void => {
    const marcado = lista.has(id);
    filas.set(id, {
      nombre,
      padre,
      hijas: hijas.map((hija) => hija.id),
      nivel,
      marcado,
      dentroDeMarcado,
    });
    for (const hija of hijas) anadir(hija, id, nivel + 1, marcado || dentroDeMarcado);
  };
  for (const nodo of nodos) anadir(nodo, null, 0, false);
  return filas;
}

/** Los que hay que desplegar para que se vea ese nodo, del de arriba al más cercano. Si no existe, ninguno. */
export function porEncimaDe(filas: ReadonlyMap<string, Fila>, id: string): string[] {
  const padre = filas.get(id)?.padre ?? null;
  return padre === null ? [] : [...porEncimaDe(filas, padre), padre];
}
