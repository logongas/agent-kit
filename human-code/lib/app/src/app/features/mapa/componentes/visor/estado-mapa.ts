import type { Arbol, Grafo, Id, Vista } from '../../../../../../../grafo/index.ts';
import type { EstadoMapa, Grupo } from '../../../../../../../visualizador/index.ts';
import type { EstadoVisor, Filtros } from './tipos';

/**
 * Carpeta vacía a la que se mandan los pasos cuyo destino quita un filtro. Como no lleva nada dentro, no se pinta nunca;
 * y como existe, el paso conserva su número sin que el visualizador avise en la consola de un `id` desconocido.
 * Su `id` no puede ser el de una ruta y va el último, para no cambiar el orden de las raíces.
 */
const SIN_DESTINO: Id = '\uffffsin-destino';

/** El grafo que hay que darle al visualizador para mostrar lo que da `estadoDeMapa`. Para todo lo demás vale el que recibe. */
export function grafoDelMapa(grafo: Grafo): Grafo {
  const sinDestino = {
    id: SIN_DESTINO,
    padre: null,
    nombre: '',
    en: 'ambas',
    clase: 'carpeta',
  } as const;
  return { ...grafo, nodos: [...grafo.nodos, sinDestino] };
}

/** Lo propio del visor al elegir una vista. Con `null`, que es todo el código, solo están abiertas las raíces. */
export function estadoVisorAlEmpezar(arbol: Arbol, vista: Vista | null): EstadoVisor {
  return {
    abiertas: vista?.abiertas ?? arbol.hijos('').filter(arbol.esCarpeta),
    seleccionado: null,
    pasoActual: null,
    bajoElRaton: null,
    encuadre: 'todo',
  };
}

/**
 * De lo elegido a los dos lados y lo propio del visor, lo que se ve en el mapa. Un filtro siempre gana a la vista.
 * No mira `filtros.implementaciones`: juntarlas cambia el grafo, no el estado.
 */
export function estadoDeMapa(
  grafo: Grafo,
  arbol: Arbol,
  vista: Vista | null,
  filtros: Filtros,
  visor: EstadoVisor,
): EstadoMapa {
  const pasaLosFiltros = filtroDePiezas(arbol, filtros);
  // Una carpeta se quita si no queda nada de lo que lleva dentro. De un id desconocido ya avisa el visualizador
  const quitado = (id: Id): boolean => arbol.existe(id) && !arbol.piezas(id).some(pasaLosFiltros);
  const deLaVista = vista && new Set(vista.visibles);
  const { seleccionado, pasoActual, bajoElRaton } = visor;
  const destinoActual = pasoActual === null ? undefined : vista?.pasos[pasoActual]?.a;

  return {
    version: filtros.version,
    lectura: 'dependencia',
    abiertas: visor.abiertas,
    // De las dos versiones: si se quitaran las borradas al ver «Después», el mapa se movería
    visibles: arbol.piezas('').filter((id) => (deLaVista?.has(id) ?? true) && pasaLosFiltros(id)),
    apagados: [],
    seleccionado,
    flechas: seleccionado === null ? [] : flechasDe(seleccionado, filtros),
    resaltado:
      bajoElRaton === null
        ? null
        : { ids: [bajoElRaton], flechas: flechasDe(bajoElRaton, filtros) },
    extra: (vista?.flechas ?? [])
      .filter(({ de, a }) => !quitado(de) && !quitado(a))
      .map(({ de, a }) => ({ de, a, papel: 'acompaña' })),
    // Sin su origen, un paso conserva el número pero no lleva flecha: si no, saldría de la carpeta cerrada que lo contiene
    pasos: (vista?.pasos ?? []).map(({ de, a, vuelta }) =>
      quitado(a)
        ? { de: null, a: SIN_DESTINO }
        : { de: de !== null && quitado(de) ? null : de, a, vuelta },
    ),
    pasoActual: destinoActual === undefined || quitado(destinoActual) ? null : pasoActual,
    rotulos: vista?.rotulos ?? {},
    marcas: marcasDe(grafo, vista),
    encuadre: visor.encuadre,
    compacto: false,
  };
}

function filtroDePiezas(arbol: Arbol, filtros: Filtros): (pieza: Id) => boolean {
  const estados = new Set(filtros.estados);
  const ocultas = new Set(filtros.carpetasOcultas);
  return (pieza) =>
    estados.has(arbol.pieza(pieza).estado) && !arbol.ruta(pieza).some((id) => ocultas.has(id));
}

function flechasDe(id: Id, { loQueUsa, quienLoUsa }: Filtros): Grupo[] {
  const grupos: Grupo[] = [];
  if (loQueUsa) grupos.push({ de: [id], a: null });
  if (quienLoUsa) grupos.push({ de: null, a: [id] });
  return grupos;
}

/** Una letra por zona de la vista, en el orden de la pantalla, y `▣` en la página si la vista es de una pantalla. */
function marcasDe(grafo: Grafo, vista: Vista | null): Record<Id, string> {
  const marcas: Record<Id, string> = {};
  const pantalla = grafo.pantallas.find(({ id }) => id === vista?.pantalla?.id);
  if (!vista?.pantalla || !pantalla) return marcas;

  const { zonas } = vista.pantalla;
  pantalla.zonas
    .filter(({ id }) => zonas.includes(id))
    .forEach(({ nodo }, k) => (marcas[nodo] ??= String.fromCharCode(65 + k)));
  const pagina = pantalla.raiz.at(-1);
  if (vista.grupo === 'pantalla' && pagina) marcas[pagina] ??= '▣';
  return marcas;
}
