import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearArbol, type Id } from '../../grafo/index.ts';
import { cambianDeLado, medir, pisados, tejadoTapado } from '../medir.ts';
import type { Caja, Flecha, Punto } from '../tipos.ts';
import { arbolDe, grafoDe } from './apoyo.ts';

const arbol = arbolDe(['a', 'b', 'c', 'k/d', 'k/e']);
const en = (x: number, y: number, figura: Caja['figura'] = 'edificio', lado = 1): Caja => ({ x, y, w: lado, h: lado, figura });
const flecha = (de: Id, a: Id): Flecha => ({ de, a, papel: 'relacion', cuantas: 1, http: [], ciclo: false, aTrazos: false, vuelta: false, pasos: [] });
const caminos = (...c: Punto[][]) => medir(arbol, new Map(), c.map(() => flecha('a', 'b')), c);

test('un cruce es cortarse de verdad: ni tocarse, ni ir una sobre otra', () => {
  const recta: Punto[] = [[0, 0], [4, 0]];
  assert.equal(caminos(recta, [[2, -1], [2, 1]]).cruces, 1);
  assert.equal(caminos(recta, [[1, -1], [1, 1], [3, 1], [3, -1]]).cruces, 2);
  assert.equal(caminos(recta, [[2, 0], [2, 1]]).cruces, 0, 'acaba en ella');
  assert.equal(caminos(recta, [[1, 0], [3, 0]]).cruces, 0, 'va por encima');
  assert.equal(caminos(recta, [[0, 1], [4, 1]]).cruces, 0, 'paralela');
});

test('el largo suma los tramos, y una flecha sin camino no mide nada', () => {
  assert.ok(Math.abs(caminos([[0, 0], [3, 0], [3, 4]]).largo - 7) < 1e-9);
  assert.deepEqual(medir(arbol, new Map(), [flecha('a', 'b')], [null]), { flechas: 1, cruces: 0, pisan: 0, largo: 0, tapado: 0 });
});

test('pisa quien pasa por la base de un edificio o una carpeta cerrada ajenos', () => {
  const recta: Punto[] = [[1, 0.5], [6, 0.5]], puntas = [['a', en(0, 0)], ['b', en(6, 0)]] as const;
  const con = (id: Id, c: Caja) => pisados(new Map([...puntas, [id, c]]), flecha('a', 'b'), recta);
  assert.deepEqual(con('c', en(3, 0)), ['c']);
  assert.deepEqual(con('k', en(3, 0, 'cerrada', 2)), ['k']);
  assert.deepEqual(con('k', en(3, 0, 'abierta', 2)), []);
  assert.deepEqual(con('c', en(3, 0.5)), [], 'pegada al borde');
  assert.deepEqual(pisados(new Map(puntas), flecha('a', 'b'), [[0.2, 0.5], [6.8, 0.5]]), [], 'sus dos puntas no cuentan');
  const dos = medir(arbol, new Map([...puntas, ['c', en(3, 0)], ['k/d', en(4.5, 0)]]), [flecha('a', 'b')], [recta]);
  assert.equal(dos.pisan, 1, 'cuenta flechas, no edificios');
});

test('tapado es solo el trozo que queda detrás de un edificio ajeno', () => {
  const { largo, tapado } = medir(arbol, new Map([['c', en(0, 0)]]), [flecha('a', 'b')], [[[-3, -0.5], [4, -0.5]]]);
  assert.ok(tapado > 0.5 && tapado < largo / 2, `${tapado} de ${largo}`);
  assert.equal(medir(arbol, new Map([['c', en(0, 0)]]), [flecha('c', 'b')], [[[-3, -0.5], [4, -0.5]]]).tapado, 0, 'el suyo no cuenta');
  assert.equal(medir(arbol, new Map([['c', en(0, 0)]]), [flecha('a', 'b')], [[[-3, 2], [4, 2]]]).tapado, 0, 'por delante');
});

test('de un tejado se tapa lo que queda detrás de otro más alto, y de uno igual o más bajo, nada', () => {
  const g = grafoDe(['a', 'b']), caja = { w: 1, h: 1, figura: 'edificio' } as const;
  const con = (lineasDeB: number, lejos: number): number => {
    g.nodos.forEach(n => { if (n.clase === 'fichero') n.lineas = { mas: n.id === 'b' ? lineasDeB : 0, menos: 0 }; });
    return tejadoTapado(crearArbol(g), new Map([['a', { x: 0, y: 0, ...caja }], ['b', { x: lejos, y: lejos, ...caja }]]), 'a');
  };
  assert.equal(con(0, 1), 0);
  assert.ok(con(1e9, 1) > 0.99, 'mucho más alto y justo delante');
  assert.equal(con(1e9, 20), 0, 'lejos');
  const algo = con(10, 1);
  assert.ok(algo > 0 && algo < 1, String(algo));
});

test('cambian de lado las parejas de hermanos que se invierten en x o en y', () => {
  const con = (d: Caja, e: Caja) => new Map([['k', en(0, 0, 'abierta', 9)], ['k/d', d], ['k/e', e]]);
  const base = con(en(1, 1), en(5, 5));
  const cambia = (d: Caja, e: Caja) => cambianDeLado(arbol, base, con(d, e));
  assert.deepEqual(cambia(en(2, 2), en(3, 3)), [0, 1]);
  assert.deepEqual(cambia(en(5, 1), en(1, 5)), [1, 1], 'en x');
  assert.deepEqual(cambia(en(1, 5), en(5, 1)), [1, 1], 'en y');
  assert.deepEqual(cambia(en(5, 5), en(1, 1)), [1, 1], 'en los dos, una sola vez');
  assert.deepEqual(cambia(en(1, 1), en(5, 1)), [0, 1], 'quedar a la par no es cambiar');
  assert.deepEqual(cambianDeLado(arbol, base, new Map([['k', en(0, 0, 'abierta', 9)], ['k/d', en(1, 1)]])), [0, 0], 'solo las que están en los dos');
});

test('las raíces solo cuentan de arriba abajo', () => {
  const con = (a: Caja, b: Caja) => new Map([['a', a], ['b', b]]);
  assert.deepEqual(cambianDeLado(arbol, con(en(0, 0), en(2, 3)), con(en(2, 0), en(0, 3))), [0, 1]);
  assert.deepEqual(cambianDeLado(arbol, con(en(0, 0), en(2, 3)), con(en(0, 3), en(2, 0))), [1, 1]);
});
