import { crearArbol, type Grafo, type Id } from '../../../../../../../grafo/index.ts';
import type { NodoArbol } from '../../../../shared/ui/componentes/arbol-checks/filas';

/** Las carpetas del grafo, sin sus ficheros, en el orden que da `crearArbol`. */
export function arbolDeCarpetas(grafo: Grafo): NodoArbol[] {
  const arbol = crearArbol(grafo);
  const dentroDe = (id: Id): NodoArbol[] =>
    arbol
      .hijos(id)
      .filter(arbol.esCarpeta)
      .map((hija) => ({ id: hija, nombre: arbol.nodo(hija).nombre, hijas: dentroDe(hija) }));
  return dentroDe('');
}
