import { crearArbol, type Grafo, type Id, type Version } from '../../../../../../../grafo/index.ts';
import { implementacionesDe } from '../../componentes/visor/fundir';

/** Un fichero de los que se abren con un edificio. */
export interface PestanaCodigo {
  /** La de ahora, que es también su clave en `ficheros` del grafo. */
  readonly ruta: string;
  /** Solo si se ha renombrado. */
  readonly rutaAntes?: string;
  readonly nombre: string;
  /** Solo si se abren juntas una interfaz y sus implementaciones. */
  readonly papel?: 'interfaz' | 'implementación';
}

/**
 * Las pestañas de una pieza: sus ficheros, en su orden, y después los de cada una de sus implementaciones. Con el grafo
 * original, estén o no fundidas en el mapa. Los tests no salen.
 */
export function pestanasDeCodigo(grafo: Grafo, id: Id): PestanaCodigo[] {
  const arbol = crearArbol(grafo);
  const implementaciones = implementacionesDe(grafo, id);
  return [id, ...implementaciones].flatMap((suya) => {
    const { ficheros, rutaAntes = {} } = arbol.pieza(suya);
    return ficheros.map((ruta): PestanaCodigo => ({
      ruta,
      nombre: nombreDe(ruta, grafo.ficheros[ruta].lenguaje),
      ...(rutaAntes[ruta] && { rutaAntes: rutaAntes[ruta] }),
      ...(implementaciones.length > 0 && { papel: suya === id ? 'interfaz' : 'implementación' }),
    }));
  });
}

/** El del fichero. En Java, sin la extensión: es el de la clase. */
function nombreDe(ruta: string, lenguaje: string): string {
  const fichero = ruta.slice(ruta.lastIndexOf('/') + 1);
  return lenguaje === 'java' ? fichero.replace(/\.java$/, '') : fichero;
}

/** Lo que se dice de un fichero que no está en la versión que se mira. */
export const NO_EXISTE: Readonly<Record<Version, string>> = {
  antes: 'No existía antes',
  ahora: 'Ya no existe',
};
