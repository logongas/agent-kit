import type { Arbol, Id, Vista } from '../../../../../../../grafo/index.ts';
import type { EstadoMapa } from '../../../../../../../visualizador/index.ts';
import type { ResumenMapa } from '../../../../shared/common/barra-estado/resumen-mapa';
import type { Filtros } from './tipos';

/**
 * Lo que se ve en el mapa, en números. `estado` es lo que ha dado `estadoDeMapa` con esa vista y esos filtros.
 * Un fichero se ve si no lo quitan ni la vista ni un filtro, aunque su carpeta esté cerrada. Solo cuentan los que existen en
 * la versión que se mira: `estado.visibles` lleva los de las dos.
 */
export function resumenDeMapa(
  arbol: Arbol,
  vista: Vista | null,
  filtros: Filtros,
  estado: EstadoMapa,
): ResumenMapa {
  const existe = (id: Id): boolean => ['ambas', estado.version].includes(arbol.nodo(id).en);
  const esCarpeta = (id: Id): boolean => arbol.existe(id) && arbol.esCarpeta(id);

  const visibles = estado.visibles ?? arbol.piezas('');
  const seVen = visibles.filter(existe);
  const abiertas = new Set(estado.abiertas.filter(esCarpeta));
  // Como en el mapa: hace falta que se vea algo de lo que lleva dentro, y que estén abiertas las que la contienen
  const conAlgo = new Set(visibles.flatMap((id) => arbol.ruta(id)));
  const saleAbierta = (id: Id): boolean =>
    conAlgo.has(id) && existe(id) && arbol.ruta(id).every((i) => abiertas.has(i));
  const { pasoActual } = estado;
  const paso = pasoActual === null ? undefined : vista?.pasos[pasoActual];

  return {
    ficheros: { seVen: seVen.length, total: arbol.piezas('').filter(existe).length },
    lineas: seVen.reduce((suma, id) => {
      const { mas, menos } = arbol.pieza(id).lineas;
      return suma + mas + menos;
    }, 0),
    carpetas: { abiertas: [...abiertas].filter(saleAbierta).length, total: carpetasDe(arbol, '') },
    ocultas: filtros.carpetasOcultas.filter(esCarpeta).length,
    paso: pasoActual === null || !paso ? null : { numero: pasoActual + 1, frase: paso.frase },
  };
}

/** Cuántas hay dentro, a cualquier profundidad. */
function carpetasDe(arbol: Arbol, id: Id): number {
  return arbol
    .hijos(id)
    .filter(arbol.esCarpeta)
    .reduce((suma, hija) => suma + 1 + carpetasDe(arbol, hija), 0);
}
