import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearArbol, type Id } from '../../grafo/index.ts';
import { ORDEN } from '../ajustes.ts';
import { calcularOrden, capas } from '../orden.ts';
import { arbol, arbolDe, azar, barajar, grafo, grafoDe } from './apoyo.ts';

/** Las columnas de una carpeta, sin las casillas libres. */
const columnas = (a: typeof arbol, carpeta: Id): Id[][] =>
  calcularOrden(a).get(carpeta)!.map(c => c.filter(i => i !== null));

test('una cadena sale en columnas seguidas, en una sola fila', () => {
  const a = arbolDe(['d', 'a', 'c', 'b'], [['d', 'b'], ['b', 'c'], ['c', 'a']]);
  assert.deepEqual(calcularOrden(a).get(''), [['d'], ['b'], ['c'], ['a']]);
});

test('en un ciclo de 2 manda el sentido con más peso', () => {
  const con = (claseDeB: string) => columnas(arbolDe(['a', 'b'], [['a', 'b'], ['b', 'a', { clase: claseDeB }]]), '');
  assert.deepEqual(con('abre'), [['b'], ['a']]);
  assert.deepEqual(con('usa'), [['a'], ['b']], 'empatados, decide el id');
  const soloTipo = arbolDe(['a', 'b'], [['a', 'b', { flujo: 'no' }], ['b', 'a']]);
  assert.deepEqual(columnas(soloTipo, ''), [['b'], ['a']]);
});

test('un ciclo de 3 se corta por la relación que menos pesa', () => {
  const a = arbolDe(['a', 'b', 'c'], [['a', 'b', { flujo: 'no' }], ['b', 'c'], ['c', 'a']]);
  assert.deepEqual(columnas(a, ''), [['b'], ['c'], ['a']]);
});

test('una relación inversa se da la vuelta', () => {
  assert.deepEqual(columnas(arbolDe(['a', 'b'], [['a', 'b', { flujo: 'inverso' }]]), ''), [['b'], ['a']]);
});

test('cuentan las relaciones de las dos versiones', () => {
  for (const en of ['antes', 'ahora'] as const) assert.deepEqual(columnas(arbolDe(['a', 'b'], [['b', 'a', { en }]]), ''), [['b'], ['a']], en);
});

test('una relación entre piezas une a las carpetas hermanas que las llevan dentro', () => {
  const a = arbolDe(['r/a/x', 'r/b/y'], [['r/b/y', 'r/a/x']]);
  assert.deepEqual(columnas(a, 'r'), [['r/b'], ['r/a']]);
  assert.deepEqual(columnas(a, 'r/a'), [['r/a/x']]);
});

test('una capa de 9 se parte en columnas de 4 como mucho', () => {
  const nueve = Array.from({ length: 9 }, (_, k) => `n${k}`);
  const salen = columnas(arbolDe(['z', ...nueve], nueve.map(n => ['z', n] as const)), '');
  assert.deepEqual(salen[0], ['z']);
  assert.equal(salen.length, 4);
  assert.ok(salen.every(c => c.length <= ORDEN.porColumna));
  assert.deepEqual(salen.slice(1).flat().sort(), nueve);
});

test('los que no tienen relaciones van al final', () => {
  const a = arbolDe(['a-suelto', 'b-suelto', 'x', 'y'], [['y', 'x']]);
  assert.deepEqual(columnas(a, ''), [['y'], ['x'], ['a-suelto', 'b-suelto']]);
});

test('los barridos quitan un cruce que se puede quitar', () => {
  const aristas = [{ de: 'a', a: 'd', peso: 10 }, { de: 'b', a: 'c', peso: 10 }];
  const [izq, der] = capas(['a', 'b', 'c', 'd'], aristas) as [Id[], Id[]];
  assert.equal(izq.indexOf('a') < izq.indexOf('b'), der.indexOf('d') < der.indexOf('c'));
});

test('barajar los nodos y las relaciones da lo mismo', () => {
  const bueno = [...calcularOrden(arbol)], al = azar(7);
  for (let k = 0; k < 10; k++) {
    const otro = crearArbol({ ...grafo, nodos: barajar(grafo.nodos, al), relaciones: barajar(grafo.relaciones, al) });
    assert.deepEqual([...calcularOrden(otro)], bueno);
  }
});

test('en el ejemplo están todos los nodos, una vez, en su carpeta', () => {
  const orden = calcularOrden(arbol);
  for (const carpeta of ['', ...grafo.nodos.filter(n => n.clase === 'carpeta').map(n => n.id)])
    assert.deepEqual(orden.get(carpeta)!.flat().filter(i => i !== null).sort(), [...arbol.hijos(carpeta)], carpeta);
});

test('en el ejemplo, las capas de back/territorio, una por columna', () => {
  assert.deepEqual(columnas(arbol, 'back/territorio'),
    ['controller', 'usecase', 'domain', 'persistence'].map(n => [`back/territorio/${n}`]));
});

test('un grafo sin nodos no es un error', () => {
  assert.equal(calcularOrden(crearArbol(grafoDe([]))).size, 0);
});
