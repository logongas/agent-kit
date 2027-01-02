import type { Arbol, Id, Vista } from '../../../../../../../grafo/index.ts';
import type { EstadoVisor } from './tipos';

/** El grafo al que se pasa: el mismo código, con las implementaciones juntas o separadas. */
export interface OtroGrafo {
  readonly arbol: Arbol;
  /** La misma vista en el que se deja y en este. */
  readonly vistaDeAntes: Vista | null;
  readonly vista: Vista | null;
  /** Las piezas que no quitan ni la vista ni un filtro. */
  readonly seVen: readonly Id[];
  /** Cada implementación, con la interfaz que va en su lugar al juntarlas. */
  readonly sustitutas: ReadonlyMap<Id, Id>;
}

/** Lo propio del visor en otro grafo. Lo que en él no existe se cambia por lo que va en su lugar o se olvida. */
export function pasarAOtroGrafo(visor: EstadoVisor, otro: OtroGrafo): EstadoVisor {
  const { arbol, vistaDeAntes, vista } = otro;
  const { seleccionado, encuadre } = visor;
  const centradas = encuadre === 'todo' ? [] : encuadre.filter(arbol.existe);
  // Las que esta vista abre y la de antes no: al separar, las que no existían; al juntar, las que hacen falta para ver la interfaz
  const yaEstaban = new Set(vistaDeAntes?.abiertas);
  const deLaVista = (vista?.abiertas ?? []).filter((id) => !yaEstaban.has(id));

  return {
    abiertas: [...new Set([...visor.abiertas, ...deLaVista])].filter(arbol.existe),
    seleccionado: seleccionado === null ? null : enSuLugar(seleccionado, otro),
    // Los pasos son los mismos en los dos, y en el mismo orden
    pasoActual: visor.pasoActual,
    // Las figuras cambian de sitio: lo dirá el mapa nuevo
    bajoElRaton: null,
    encuadre: centradas.length > 0 ? centradas : 'todo',
  };
}

function enSuLugar(id: Id, { arbol, seVen, sustitutas }: OtroGrafo): Id | null {
  if (!arbol.existe(id)) return sustitutas.get(id) ?? null;
  if (arbol.esCarpeta(id) || seVen.includes(id)) return id;
  // Una interfaz que solo se veía por su implementación: al separarlas, la que se ve es esa
  return seVen.find((otra) => sustitutas.get(otra) === id) ?? id;
}
