import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Id } from '../../grafo/index.ts';
import { COSTE } from '../ajustes.ts';
import { casosDe, estadoDeVista, lasQueTocan } from '../casos.ts';
import { enlacesDe, flechasDeGrupos } from '../flechas.ts';
import { alto, tapa } from '../iso.ts';
import { pisados, preparar as prepararCon } from '../medir.ts';
import { calcularOrden } from '../orden.ts';
import type { Caja, Cajas, Camino, EstadoMapa, Flecha, Punto } from '../tipos.ts';
import { trazar } from '../trazar.ts';
import { arbol, arbolDe, azar, barajar, estadosAlAzar, grafo } from './apoyo.ts';

const orden = calcularOrden(arbol), casos = casosDe(grafo);

const preparar = (e: EstadoMapa) => prepararCon(arbol, orden, e);

/** Todas tienen camino, ninguna pisa nada ajeno y ninguna punta queda tapada por su edificio. */
function comprobar(nombre: string, cajas: Cajas, flechas: readonly Flecha[]): void {
  const caminos = trazar(arbol, cajas, flechas);
  assert.equal(caminos.length, flechas.length);
  flechas.forEach((f, k) => {
    const quien = `${nombre}: ${f.de} -> ${f.a}`, camino = caminos[k];
    assert.ok(camino && camino.length > 1, `${quien} no tiene camino`);
    assert.deepEqual(pisados(cajas, f, camino), [], quien);
    const destino = cajas.get(f.a)!;
    assert.ok(!tapa(destino, alto(arbol, f.a, destino), ...camino.at(-1)!), `${quien} tiene la punta tapada`);
  });
}

// --- A mano: las cajas puestas donde hacen falta ---

const aMano = arbolDe(['a', 'b', 'c', 'd']);
const en = (x: number, y: number, figura: Caja['figura'] = 'edificio', lado = 1): Caja => ({ x, y, w: lado, h: lado, figura });
const flecha = (de: Id, a: Id, otros: Partial<Flecha> = {}): Flecha =>
  ({ de, a, papel: 'relacion', cuantas: 1, http: [], ciclo: false, aTrazos: false, vuelta: false, pasos: [], ...otros });
const largo = (c: Camino | undefined): number =>
  c!.slice(1).reduce((s, [x, y], k) => s + Math.hypot(x - c![k]![0], y - c![k]![1]), 0);

test('dos piezas en línea dan una recta, en los cuatro sentidos', () => {
  for (const [x, y] of [[4, 0], [0, 4], [-4, 0], [0, -4]] as const) {
    const [camino] = trazar(aMano, new Map([['a', en(0, 0)], ['b', en(x, y)]]), [flecha('a', 'b')]);
    assert.equal(camino?.length, 2, `hacia ${x}, ${y}`);
    const [p, q] = camino as [Punto, Punto];
    assert.ok(Math.abs(x ? p[1] - q[1] : p[0] - q[0]) < 1e-9);
    assert.ok(Math.abs((x ? p[1] : p[0]) - 0.5) <= COSTE.celda, 'por el centro');
  }
});

test('con un edificio o una carpeta cerrada en medio, lo rodea', () => {
  for (const medio of [en(3, 0), en(2.5, -0.5, 'cerrada', 2)]) {
    const cajas = new Map([['a', en(0, 0)], ['c', medio], ['b', en(6, 0)]]), f = flecha('a', 'b');
    const camino = trazar(aMano, cajas, [f])[0]!;
    assert.ok(camino.length > 2);
    assert.deepEqual(pisados(cajas, f, camino), []);
    assert.deepEqual(pisados(cajas, f, [[1, 0.5], [6, 0.5]]), ['c'], 'la recta sí lo pisaría');
  }
});

test('una carpeta abierta ajena sí se puede cruzar', () => {
  const ar = arbolDe(['a', 'k/c', 'b']);
  const cajas = new Map([['a', en(0, 1)], ['k', en(2, 0, 'abierta', 4)], ['k/c', en(3.5, 2.6)], ['b', en(8, 1)]]);
  assert.equal(trazar(ar, cajas, [flecha('a', 'b')])[0]?.length, 2);
});

test('entre una carpeta abierta y algo de dentro, no sale de ella', () => {
  const ar = arbolDe(['k/a']);
  const cajas = new Map([['k', en(0, 0, 'abierta', 6)], ['k/a', en(2.5, 2.5)]]);
  for (const f of [flecha('k', 'k/a'), flecha('k/a', 'k')]) {
    const camino = trazar(ar, cajas, [f])[0]!;
    assert.ok(camino.length > 1 && camino.flat().every(v => v > -0.2 && v < 6.2), `${f.de} -> ${f.a}`);
  }
});

test('la punta retrocede hasta donde su edificio deja de taparla; el origen, solo en un ciclo', () => {
  // `a` está delante de `b`: la flecha sale tapada por `a`
  const cajas = new Map([['a', en(4, 0)], ['b', en(0, 0)], ['c', en(8, 0)]]), altura = alto(aMano, 'a', cajas.get('a')!);
  const tapado = (p: Punto): boolean => tapa(cajas.get('a')!, altura, ...p);
  const [sale, llega, ciclo] = [flecha('a', 'b'), flecha('b', 'a'), flecha('a', 'b', { ciclo: true })].map(f => trazar(aMano, cajas, [f])[0]!);
  assert.ok(tapado(sale![0]!));
  assert.ok(!tapado(llega!.at(-1)!));
  assert.ok(!tapado(ciclo![0]!));
  assert.ok(largo(llega) < largo(sale) && largo(llega) > 2, 'solo lo justo');
});

test('los pasos se llevan el mejor camino, después `extra`, y el orden de salida es el de entrada', () => {
  const cajas = new Map([['a', en(0, 0)], ['b', en(5, 0)]]);
  const papeles = ['relacion', 'comparar', 'paso'] as const;
  const caminos = trazar(aMano, cajas, papeles.map(papel => flecha('a', 'b', { papel })));
  const solo = trazar(aMano, cajas, [flecha('a', 'b')])[0];
  assert.deepEqual(caminos[2], solo);
  const sinRelacion = trazar(aMano, cajas, [flecha('a', 'b', { papel: 'comparar' }), flecha('a', 'b', { papel: 'paso' })]);
  assert.deepEqual(caminos.slice(1), sinRelacion);
  assert.notDeepEqual(caminos[0], solo);
});

test('sin camino posible da null: una punta que no se ve, o un mapa vacío', () => {
  const cajas = new Map([['a', en(0, 0)], ['b', en(5, 0)]]);
  const [si, no] = trazar(aMano, cajas, [flecha('a', 'b'), flecha('a', 'd')]);
  assert.ok(si);
  assert.equal(no, null);
  assert.deepEqual(trazar(aMano, new Map(), [flecha('a', 'b')]), [null]);
  assert.deepEqual(trazar(aMano, cajas, []), []);
});

// --- Con el ejemplo ---

test('ninguna pisa en «cerrado» con todas sus flechas ni en las vistas', () => {
  assert.equal(casos.vistas.length, 13);
  let hay = 0;
  for (const { nombre, estado } of [casos.cerrado, ...casos.vistas]) {
    const { cajas, flechas } = preparar(estado);
    comprobar(nombre, cajas, flechas);
    hay += flechas.length;
  }
  assert.ok(hay > 60, `solo ${hay} flechas`);
});

test('ninguna pisa al centrar cada carpeta', () => {
  assert.ok(casos.carpetas.length > 40);
  for (const { nombre, estado } of casos.carpetas) {
    const { cajas, flechas } = preparar(estado);
    comprobar(nombre, cajas, flechas);
  }
});

test('ninguna pisa en los 60 estados al azar', () => {
  // Con todo abierto salen cientos y tardan segundos: de cada estado, 50 al azar
  const al = azar(7);
  let hay = 0;
  estadosAlAzar.forEach(({ abiertas, visibles }, k) => {
    const { cajas, flechas } = preparar(estadoDeVista(grafo, null, {
      abiertas: [...abiertas], visibles: visibles && [...visibles], flechas: [{ de: null, a: null }],
    }));
    const unas = barajar(flechas, al).slice(0, 50);
    comprobar(`estado ${k}`, cajas, unas);
    hay += unas.length;
  });
  assert.ok(hay > 500, `solo ${hay} flechas`);
});

test('los caminos de `ya` no cambian, y los nuevos los esquivan', () => {
  const estado = estadoDeVista(grafo, 'listado-por-paginas'), { cajas, flechas } = preparar(estado);
  const ya = trazar(arbol, cajas, flechas), copia = structuredClone(ya);
  const mas = flechasDeGrupos(arbol, cajas, enlacesDe(arbol, estado), lasQueTocan(flechas[0]!.a), flechas);
  assert.ok(mas.length > 0);
  assert.equal(trazar(arbol, cajas, mas, ya).length, mas.length);
  assert.deepEqual(ya, copia);

  const dos = new Map([['a', en(0, 0)], ['b', en(5, 0)]]), f = flecha('a', 'b');
  const primero = trazar(aMano, dos, [f]);
  assert.notDeepEqual(trazar(aMano, dos, [f], primero), primero);
  assert.deepEqual(trazar(aMano, dos, [f], [null]), primero);
});

test('dos llamadas iguales dan lo mismo', () => {
  const { cajas, flechas } = preparar(casos.cerrado.estado);
  assert.deepEqual(trazar(arbol, cajas, flechas), trazar(arbol, cajas, flechas));
});
