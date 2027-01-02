/**
 * Lo bien que sale el mapa. `node visualizador/medir.ts [grafo.json] [--svg carpeta]` imprime las tablas; sin fichero, con el ejemplo.
 * Con `--svg` deja además el dibujo de cada caso en esa carpeta.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { crearArbol, type Arbol, type Grafo, type Id } from '../grafo/index.ts';
import { BOTON, COLOR, FLECHA, ROTULO } from './ajustes.ts';
import { SUELTOS, casosDe, estadosAlAzar, type Caso } from './casos.ts';
import { colocar } from './colocar.ts';
import { dibujar } from './dibujar.ts';
import { enlacesDe, flechasFijas, grosorEn, subir } from './flechas.ts';
import { alto, contornoDelNombre, encajar, pisa, proyectar, tapa } from './iso.ts';
import { calcularOrden, type Orden } from './orden.ts';
import { anclaDe, botonesFijos, ponerRotulos, rectDe } from './rotulos.ts';
import type { Caja, Cajas, Camara, Camino, EstadoMapa, Flecha, MedirTexto, Punto, Rect, Rotulo } from './tipos.ts';
import { trazar } from './trazar.ts';

export interface Medidas {
  flechas: number;
  /** Tramos de dos flechas que se cortan. Ir una sobre otra o tocarse en una esquina no cuenta. */
  cruces: number;
  /** Flechas que pasan por la base de un edificio o una carpeta cerrada ajenos. */
  pisan: number;
  largo: number;
  /** La parte del largo que queda detrás de un edificio ajeno. */
  tapado: number;
}

/** Lo que mide el mapa en la app, en ventanas de 1600×900 y 1280×800: sin captura, con ella y, los dos últimos, con la banda del paso. */
export const TAMANOS: readonly (readonly [ancho: number, alto: number])[] = [[1012, 814], [624, 714], [736, 532], [960, 632]];

const PASO = 0.05, MARGEN = 1e-9;

export function medir(arbol: Arbol, cajas: Cajas, flechas: readonly Flecha[], caminos: readonly Camino[]): Medidas {
  const edificios = [...cajas].filter(([, c]) => c.figura === 'edificio')
    .map(([id, c]) => ({ id, c, altura: alto(arbol, id, c) }));
  const m: Medidas = { flechas: flechas.length, cruces: 0, pisan: 0, largo: 0, tapado: 0 };
  flechas.forEach((f, k) => {
    const camino = caminos[k];
    if (!camino) return;
    if (pisados(cajas, f, camino).length) m.pisan++;
    const ajenos = edificios.filter(e => e.id !== f.de && e.id !== f.a);
    for (const { x, y, largo } of muestras(camino)) {
      m.largo += largo;
      if (ajenos.some(e => tapa(e.c, e.altura, x, y))) m.tapado += largo;
    }
    for (const otro of caminos.slice(0, k)) for (const a of tramos(camino)) for (const b of tramos(otro ?? [])) if (seCortan(a, b)) m.cruces++;
  });
  return m;
}

/** Los edificios y carpetas cerradas, sin contar sus dos puntas, por cuya base pasa el camino. */
export function pisados(cajas: Cajas, f: Flecha, camino: readonly Punto[]): Id[] {
  const ajenos = [...cajas].filter(([id, c]) => c.figura !== 'abierta' && id !== f.de && id !== f.a), puntos = muestras(camino);
  const dentro = (c: Caja, x: number, y: number): boolean =>
    x > c.x + MARGEN && x < c.x + c.w - MARGEN && y > c.y + MARGEN && y < c.y + c.h - MARGEN;
  return ajenos.filter(([, c]) => puntos.some(p => dentro(c, p.x, p.y))).map(([id]) => id);
}

/** Qué parte del tejado de una pieza queda detrás de otros edificios: de 0 a 1. */
export function tejadoTapado(arbol: Arbol, cajas: Cajas, id: Id): number {
  const c = cajas.get(id)!, z = alto(arbol, id, c), lado = 20;
  // Lo que otro edificio sube por encima de este tejado lo tapa como si el tejado fuera el suelo
  const otros = [...cajas].filter(([i, o]) => i !== id && o.figura === 'edificio').map(([i, o]) => ({ o, sube: alto(arbol, i, o) - z }));
  const puntos = Array.from({ length: lado * lado }, (_, k): Punto => [c.x + c.w * (k % lado + 0.5) / lado, c.y + c.h * (Math.floor(k / lado) + 0.5) / lado]);
  return puntos.filter(([x, y]) => otros.some(({ o, sube }) => tapa(o, sube, x, y))).length / puntos.length;
}

/** Parejas de hermanos que invierten su orden, en x o en y, entre dos mapas; y cuántas están en los dos. */
export function cambianDeLado(arbol: Arbol, a: Cajas, b: Cajas): [cambian: number, parejas: number] {
  // Hacia dónde queda q desde p, por sus centros: -1, 0 o 1
  const signo = (d: number): number => Math.abs(d) < MARGEN ? 0 : Math.sign(d);
  const enX = (p: Caja, q: Caja): number => signo(q.x + q.w / 2 - p.x - p.w / 2);
  const enY = (p: Caja, q: Caja): number => signo(q.y + q.h / 2 - p.y - p.h / 2);
  let cambian = 0, parejas = 0;
  for (const padre of ['', ...a.keys()]) {
    const hijos = arbol.hijos(padre).filter(i => a.has(i) && b.has(i));
    hijos.forEach((i, k) => {
      for (const j of hijos.slice(k + 1)) {
        const ai = a.get(i)!, aj = a.get(j)!, bi = b.get(i)!, bj = b.get(j)!;
        parejas++;
        // Las raíces van pegadas por la derecha: su centro en x depende de lo anchas que sean
        if ((padre !== '' && enX(ai, aj) * enX(bi, bj) < 0) || enY(ai, aj) * enY(bi, bj) < 0) cambian++;
      }
    });
  }
  return [cambian, parejas];
}

export interface MedidasDeRotulos {
  /** Veces que un rótulo cae encima de otro, de un botón o de la punta de un paso. */
  pisados: number;
  /** Pasos y marcas que no están en el rótulo que les toca. */
  sinPaso: number;
  conGuia: number;
  /** Tejados ajenos y nombres del suelo que un rótulo tapa, aunque sea un poco. */
  tejados: number;
  nombres: number;
}

/** Con las cajas finales, sin fiarse de cómo las ha buscado `ponerRotulos`. */
export function medirRotulos(
  arbol: Arbol, cajas: Cajas, camara: Camara, estado: EstadoMapa, flechas: readonly Flecha[], caminos: readonly Camino[],
  puestos: readonly Rotulo[], medir: MedirTexto,
): MedidasDeRotulos {
  const m: MedidasDeRotulos = { pisados: 0, sinPaso: 0, conGuia: 0, tejados: 0, nombres: 0 };
  const rects = puestos.map(r => rectDe(arbol, cajas, camara, r)), conRotulo = new Map(puestos.map(r => [r.id, r]));
  const existentes = [...cajas].filter(([id]) => ['ambas', estado.version].includes(arbol.nodo(id).en));
  const botones = botonesFijos(arbol, cajas, camara, estado);
  const puntas = flechas.flatMap((f, k) => f.papel === 'paso' && caminos[k] ? [puntaPintada(camara, caminos[k])] : []);
  const tejados = existentes.filter(([, c]) => c.figura !== 'abierta').map(([id, c]) => {
    const z = alto(arbol, id, c), X = c.x + c.w, Y = c.y + c.h;
    return { id, rombo: [[c.x, c.y], [X, c.y], [X, Y], [c.x, Y]].map(([x, y]) => proyectar(camara, x!, y!, z)) };
  });
  const nombres = existentes.filter(([id, c]) => c.figura === 'abierta' && !conRotulo.has(id))
    .map(([id, c]) => contornoDelNombre(estado.rotulos[id] ?? arbol.nodo(id).nombre, c, camara, medir));

  rects.forEach((a, k) => {
    m.pisados += rects.slice(k + 1).filter(b => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).length
      + botones.filter(({ x, y }) => lejosDe(a, x, y) < BOTON.radio).length
      + puntas.filter(p => pisa(a, p)).length;
    m.tejados += tejados.filter(t => t.id !== puestos[k]!.id && pisa(a, t.rombo)).length;
    m.nombres += nombres.filter(n => pisa(a, n)).length;
    if (lejosDe(a, ...anclaDe(arbol, cajas, camara, puestos[k]!.id, puestos[k]!.falta)) > ROTULO.guia) m.conGuia++;
  });

  const de = (id: Id): Rotulo | undefined => conRotulo.get(subir(arbol, cajas, id) ?? '');
  m.sinPaso = estado.pasos.filter((p, k) => !numerosEscritos(de(p.a)?.numero ?? '').includes(k + 1)).length
    + Object.entries(estado.marcas).filter(([id, marca]) => !de(id)?.marca.split(' · ').includes(marca)).length;
  return m;
}

const lejosDe = (r: Rect, x: number, y: number): number => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));

/** «1 · 3–5» son 1, 3, 4 y 5. */
const numerosEscritos = (texto: string): number[] => texto.split(' · ').flatMap(t => {
  const [desde = 0, hasta = desde] = t.split('–').map(Number);
  return Array.from({ length: hasta - desde + 1 }, (_, k) => desde + k);
});

/** El triángulo de la punta de un paso cuando es el actual, que es cuando más ocupa: acaba un poco más allá del camino. */
function puntaPintada(camara: Camara, camino: readonly Punto[]): Punto[] {
  const [x, y] = proyectar(camara, ...camino.at(-1)!), [px, py] = proyectar(camara, ...camino.at(-2)!);
  const largo = Math.hypot(x - px, y - py) || 1, lado = grosorEn(FLECHA.paso * FLECHA.actual, camara.s) * FLECHA.punta;
  const ex = (x - px) / largo * lado, ey = (y - py) / largo * lado;
  return [[x + ex * 0.2, y + ey * 0.2], [x - ex * 0.8 - ey / 2, y - ey * 0.8 + ex / 2], [x - ex * 0.8 + ey / 2, y - ey * 0.8 - ex / 2]];
}

/** Lo que se traza en un estado. */
export function preparar(arbol: Arbol, orden: Orden, e: EstadoMapa): { cajas: Cajas; flechas: Flecha[] } {
  const cajas = colocar(arbol, orden, new Set(e.abiertas), e.visibles && new Set(e.visibles));
  return { cajas, flechas: flechasFijas(arbol, cajas, e, enlacesDe(arbol, e)) };
}

/** Un estado entero, encajado en un mapa de ese tamaño y con sus rótulos. */
export function rotular(arbol: Arbol, orden: Orden, e: EstadoMapa, ancho: number, altura: number) {
  const { cajas, flechas } = preparar(arbol, orden, e), caminos = trazar(arbol, cajas, flechas);
  const camara = encajar(arbol, cajas, e.encuadre, ancho, altura);
  return { cajas, flechas, caminos, camara, ...ponerRotulos(arbol, cajas, camara, e, flechas, caminos, ancho, altura, anchoAproximado) };
}

/** Sin navegador no se puede medir la letra de verdad: 7,4 px cada una a 13 px, que es lo que mide de media. */
export const anchoAproximado: MedirTexto = (texto, px) => texto.length * 7.4 * px / 13;

type Tramo = readonly [Punto, Punto];
const tramos = (camino: readonly Punto[]): Tramo[] => camino.slice(1).map((p, k) => [camino[k]!, p]);

/** Un punto en medio de cada trocito del camino, de PASO como mucho, con lo que mide el trocito. */
const muestras = (camino: readonly Punto[]): { x: number; y: number; largo: number }[] => tramos(camino).flatMap(([[xa, ya], [xb, yb]]) => {
  const largo = Math.hypot(xb - xa, yb - ya), n = Math.ceil(largo / PASO);
  return Array.from({ length: n }, (_, i) => ({ x: xa + (xb - xa) * (i + 0.5) / n, y: ya + (yb - ya) * (i + 0.5) / n, largo: largo / n }));
});

/** ¿Está cada extremo de un tramo a un lado distinto del otro tramo? */
function seCortan([a, b]: Tramo, [c, d]: Tramo): boolean {
  const lado = (p: Punto, q: Punto, r: Punto): number => {
    const giro = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    return Math.abs(giro) < 1e-7 ? 0 : Math.sign(giro);
  };
  return lado(a, b, c) * lado(a, b, d) < 0 && lado(c, d, a) * lado(c, d, b) < 0;
}

// --- El programa ---

function imprimir(grafo: Grafo): void {
  const arbol = crearArbol(grafo);
  const antes = performance.now(), orden = calcularOrden(arbol), ordenar = performance.now() - antes;
  const { cerrado, vistas, carpetas, piezas } = casosDe(grafo), conPasos = vistas.filter(v => v.estado.pasos.length);

  const fila = (casos: readonly Caso[]) => {
    const suma: Medidas = { flechas: 0, cruces: 0, pisan: 0, largo: 0, tapado: 0 };
    let ms = 0, peor = 0;
    for (const { estado } of casos) {
      const t = performance.now(), { cajas, flechas } = preparar(arbol, orden, estado), caminos = trazar(arbol, cajas, flechas);
      const tarda = performance.now() - t, m = medir(arbol, cajas, flechas, caminos);
      ms += tarda; peor = Math.max(peor, tarda);
      for (const k of Object.keys(suma) as (keyof Medidas)[]) suma[k] += m[k];
    }
    return { ...suma, largo: Math.round(suma.largo), tapado: Math.round(suma.tapado), ms: Math.round(ms), 'ms del peor': Math.round(peor) };
  };
  const filas: [string, Caso[]][] = [
    ['Cerrado, todas a la vez', [cerrado]],
    [`Vista ${SUELTOS.vista}`, vistas.filter(v => v.nombre === SUELTOS.vista)],
    [`${SUELTOS.carpeta} centrada`, carpetas.filter(c => c.nombre === SUELTOS.carpeta)],
    [`${conPasos.length} vistas con pasos`, conPasos],
    [`${carpetas.length} carpetas, una a una`, carpetas],
    [`${piezas.length} piezas, una a una`, piezas],
  ];
  console.table(Object.fromEntries(filas.filter(([, casos]) => casos.length).map(([nombre, casos]) => [nombre, fila(casos)])));

  imprimirRotulos(arbol, orden, vistas);

  const todo = colocar(arbol, orden, new Set(grafo.nodos.filter(n => n.clase === 'carpeta').map(n => n.id)), null);
  const mapas = estadosAlAzar(grafo).map(e => colocar(arbol, orden, e.abiertas, e.visibles));
  const peor = (varios: readonly Cajas[]): string => {
    const { id, parte } = varios.flatMap(cajas => [...cajas.keys()].filter(id => cajas.get(id)!.figura === 'edificio')
      .map(id => ({ id, parte: tejadoTapado(arbol, cajas, id) }))).reduce((a, b) => b.parte > a.parte ? b : a, { id: '', parte: 0 });
    return `${Math.round(parte * 100)} % (${id})`;
  };
  console.log(`Tejado más tapado: con todo abierto, ${peor([todo])}; en los estados al azar, ${peor(mapas)}`);
  let cambian = 0, parejas = 0;
  mapas.forEach((a, k) => mapas.slice(k + 1).forEach(b => {
    const [c, p] = cambianDeLado(arbol, a, b);
    cambian += c; parejas += p;
  }));
  console.log(`Cambian de lado ${cambian} de ${parejas} parejas, entre ${mapas.length} estados al azar`);
  console.log(`Ordenar: ${ordenar.toFixed(1)} ms`);
}

/** Por cada tamaño, la suma de todas las vistas. */
function imprimirRotulos(arbol: Arbol, orden: Orden, vistas: readonly Caso[]): void {
  const fila = (ancho: number, altura: number) => {
    const suma = { puestos: 0, 'sin rótulo': 0, 'con guía': 0, 'se pisan': 0, 'pasos y marcas perdidos': 0, 'tapan tejados': 0, 'tapan nombres': 0 };
    for (const { estado } of vistas) {
      const { cajas, flechas, caminos, camara, puestos, perdidos } = rotular(arbol, orden, estado, ancho, altura);
      const m = medirRotulos(arbol, cajas, camara, estado, flechas, caminos, puestos, anchoAproximado);
      suma.puestos += puestos.length; suma['sin rótulo'] += perdidos.length; suma['con guía'] += m.conGuia;
      suma['se pisan'] += m.pisados; suma['pasos y marcas perdidos'] += m.sinPaso;
      suma['tapan tejados'] += m.tejados; suma['tapan nombres'] += m.nombres;
    }
    return suma;
  };
  console.log(`Rótulos de las ${vistas.length} vistas`);
  console.table(Object.fromEntries(TAMANOS.map(([ancho, altura]) => [`${ancho}×${altura}`, fila(ancho, altura)])));
}

/** Un fichero por caso, con el primero de los tamaños. */
function guardarDibujos(grafo: Grafo, carpeta: string): void {
  const arbol = crearArbol(grafo), orden = calcularOrden(arbol), [ancho, altura] = TAMANOS[0]!;
  const { cerrado, vistas, carpetas, piezas } = casosDe(grafo);
  mkdirSync(carpeta, { recursive: true });
  const guardar = (nombre: string, estado: EstadoMapa): void => {
    const { puestos: rotulos, perdidos, ...mapa } = rotular(arbol, orden, estado, ancho, altura);
    const botones = botonesFijos(arbol, mapa.cajas, mapa.camara, estado);
    const dentro = dibujar({ arbol, estado, ...mapa, rotulos, botones, senalado: null, foco: null, ancho, alto: altura, medir: anchoAproximado, quieta: true });
    writeFileSync(join(carpeta, `${nombre.replaceAll('/', '__')}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${altura}"><rect width="100%" height="100%" fill="${COLOR.fondo}"/>${dentro}</svg>\n`);
  };
  guardar(cerrado.nombre, cerrado.estado);
  for (const [clase, casos] of Object.entries({ vista: vistas, carpeta: carpetas, pieza: piezas }))
    for (const c of casos) guardar(`${clase}-${c.nombre}`, c.estado);
  console.log(`${1 + vistas.length + carpetas.length + piezas.length} dibujos en ${carpeta}`);
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { svg: { type: 'string' } } });
  const grafo: Grafo = JSON.parse(readFileSync(positionals[0] ?? new URL('../../example/grafo.json', import.meta.url), 'utf8'));
  imprimir(grafo);
  if (values.svg) guardarDibujos(grafo, values.svg);
}
