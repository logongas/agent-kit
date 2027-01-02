/** De una vista del JSON a un EstadoMapa, como lo hace la app, y los casos que se miden. */
import { crearArbol, type Grafo, type Id } from '../grafo/index.ts';
import type { EstadoMapa, Grupo } from './tipos.ts';

/** Con `null`, el mapa al abrirse. `cambios` sustituye campos enteros. */
export function estadoDeVista(grafo: Grafo, idDeVista: string | null, cambios: Partial<EstadoMapa> = {}): EstadoMapa {
  const vista = idDeVista === null ? null : grafo.vistas.find(v => v.id === idDeVista);
  if (vista === undefined) throw new Error(`No hay ninguna vista «${idDeVista}»`);
  return {
    version: 'ahora', lectura: 'dependencia',
    abiertas: vista?.abiertas ?? grafo.nodos.filter(n => n.padre === null && n.clase === 'carpeta').map(n => n.id),
    visibles: vista?.visibles ?? null, apagados: [], seleccionado: null,
    flechas: [], resaltado: null, extra: (vista?.flechas ?? []).map(f => ({ ...f, papel: 'acompaña' })),
    pasos: vista?.pasos ?? [], pasoActual: null,
    rotulos: vista?.rotulos ?? {}, marcas: marcasDe(grafo, idDeVista),
    encuadre: 'todo', compacto: false,
    ...cambios,
  };
}

/** Una letra por zona de la captura, en el orden de la pantalla, y `▣` en la página si la vista es de una pantalla. */
function marcasDe(grafo: Grafo, idDeVista: string | null): Record<Id, string> {
  const vista = grafo.vistas.find(v => v.id === idDeVista), pantalla = grafo.pantallas.find(p => p.id === vista?.pantalla?.id);
  const marcas: Record<Id, string> = {};
  if (!vista?.pantalla || !pantalla) return marcas;
  const { zonas } = vista.pantalla;
  pantalla.zonas.filter(z => zonas.includes(z.id)).forEach((z, k) => { marcas[z.nodo] ??= String.fromCharCode(65 + k); });
  const pagina = pantalla.raiz.at(-1);
  if (vista.grupo === 'pantalla' && pagina) marcas[pagina] ??= '▣';
  return marcas;
}

/** Las que salen de un nodo y las que llegan a él. */
export const lasQueTocan = (id: Id): Grupo[] => [{ de: [id], a: null }, { de: null, a: [id] }];

/** Los dos casos que se miden sueltos. En un grafo que no los tenga, no salen en la tabla. */
export const SUELTOS = { vista: 'listado-por-paginas', carpeta: 'front/api' };

/** `nombre` es el id de la vista, la carpeta o la pieza. */
export interface Caso { nombre: string; estado: EstadoMapa }

/** Cerrado, con todas las flechas a la vez; las vistas; y cada carpeta de dentro y cada pieza con lo que las toca y su ruta abierta. */
export function casosDe(grafo: Grafo): { cerrado: Caso; vistas: Caso[]; carpetas: Caso[]; piezas: Caso[] } {
  const arbol = crearArbol(grafo), raices = estadoDeVista(grafo, null).abiertas;
  const centrado = (id: Id): Caso => {
    const abiertas = [...new Set([...raices, ...arbol.ruta(id).filter(arbol.esCarpeta)])];
    return { nombre: id, estado: estadoDeVista(grafo, null, { abiertas, seleccionado: id, flechas: lasQueTocan(id) }) };
  };
  return {
    cerrado: { nombre: 'cerrado', estado: estadoDeVista(grafo, null, { flechas: [{ de: null, a: null }] }) },
    vistas: grafo.vistas.map(v => ({ nombre: v.id, estado: estadoDeVista(grafo, v.id) })),
    carpetas: grafo.nodos.filter(n => n.clase === 'carpeta' && n.padre !== null).map(n => centrado(n.id)),
    piezas: grafo.nodos.filter(n => n.clase === 'fichero').map(n => centrado(n.id)),
  };
}

/** Números de 0 a 1, siempre los mismos con la misma semilla. */
export function azar(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export interface EstadoAlAzar { abiertas: ReadonlySet<Id>; visibles: ReadonlySet<Id> | null }

/** 60, siempre los mismos: de casi todo cerrado a todo abierto; uno de cada tres, sin filtro; uno de cada cinco, sin la última raíz. */
export function estadosAlAzar(grafo: Grafo): EstadoAlAzar[] {
  const arbol = crearArbol(grafo), al = azar(23), raices = arbol.hijos('');
  const carpetas = grafo.nodos.filter(n => n.clase === 'carpeta').map(n => n.id);
  return Array.from({ length: 60 }, (_, k) => {
    const abre = (1 + k % 7) / 7, ve = 0.1 + 0.8 * al(), todas = k % 3 === 0;
    const sinRaiz = k % 5 === 4 && raices.length > 1 ? raices.at(-1) : undefined;
    const abiertas = new Set(carpetas.filter(() => al() < abre));
    if (todas && !sinRaiz) return { abiertas, visibles: null };
    return { abiertas, visibles: new Set(arbol.piezas('').filter(p => (todas || al() < ve) && arbol.ruta(p)[0] !== sinRaiz)) };
  });
}
