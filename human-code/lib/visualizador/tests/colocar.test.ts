import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Id } from '../../grafo/index.ts';
import { FIGURA } from '../ajustes.ts';
import { colocar } from '../colocar.ts';
import { cambianDeLado } from '../medir.ts';
import { calcularOrden } from '../orden.ts';
import type { Caja, Cajas } from '../tipos.ts';
import { arbol, arbolDe, estadosAlAzar, grafo } from './apoyo.ts';

const orden = calcularOrden(arbol);
const mapas = estadosAlAzar.map(e => colocar(arbol, orden, e.abiertas, e.visibles));
const todo = new Set(grafo.nodos.filter(n => n.clase === 'carpeta').map(n => n.id));
const MARGEN = 1e-9;

/** Las parejas de hermanos, también las de raíces. */
const hermanos: { a: Id; b: Id }[] = ['', ...todo].flatMap(padre =>
  arbol.hijos(padre).flatMap((a, k, hijos) => hijos.slice(k + 1).map(b => ({ a, b }))));

test('los estados al azar son variados', () => {
  assert.equal(mapas.length, 60);
  assert.ok(mapas.some(m => !m.has('front') && m.has('back')), 'alguno sin front');
  assert.ok(mapas.some(m => m.size === grafo.nodos.length), 'alguno con todo');
  assert.ok(mapas.every(m => m.size > 0));
});

test('ninguna caja se solapa con una hermana ni se sale de su carpeta', () => {
  const separadas = (a: Caja, b: Caja): boolean =>
    a.x + a.w <= b.x + MARGEN || b.x + b.w <= a.x + MARGEN || a.y + a.h <= b.y + MARGEN || b.y + b.h <= a.y + MARGEN;
  mapas.forEach((cajas, k) => {
    for (const { a, b } of hermanos) {
      const ca = cajas.get(a), cb = cajas.get(b);
      if (ca && cb) assert.ok(separadas(ca, cb), `estado ${k}: ${a} y ${b}`);
    }
    for (const [id, c] of cajas) {
      const padre = arbol.nodo(id).padre;
      if (padre === null) continue;
      const p = cajas.get(padre)!;
      assert.equal(p.figura, 'abierta');
      assert.ok(c.x >= p.x - MARGEN && c.y >= p.y - MARGEN && c.x + c.w <= p.x + p.w + MARGEN && c.y + c.h <= p.y + p.h + MARGEN,
        `estado ${k}: ${id} se sale`);
    }
  });
});

test('ninguna pareja de hermanos cambia de lado entre dos estados', () => {
  let comparadas = 0;
  mapas.forEach((a, k) => mapas.slice(k + 1).forEach((b, m) => {
    const [cambian, parejas] = cambianDeLado(arbol, a, b);
    assert.equal(cambian, 0, `entre el estado ${k} y el ${k + 1 + m}`);
    comparadas += parejas;
  }));
  assert.ok(comparadas > 10000, `solo se han comparado ${comparadas}`);
});

test('un fichero mide 1×1, una carpeta cerrada 2×2', () => {
  for (const cajas of mapas) for (const [id, c] of cajas) {
    if (!arbol.esCarpeta(id)) assert.deepEqual([c.figura, c.w, c.h], ['edificio', FIGURA.lado, FIGURA.lado]);
    else if (c.figura === 'cerrada') assert.deepEqual([c.w, c.h], [FIGURA.cerrada, FIGURA.cerrada]);
  }
  assert.deepEqual([FIGURA.lado, FIGURA.cerrada], [1, 2]);
});

test('esconder front no da la vuelta a back', () => {
  const con = colocar(arbol, orden, todo, null);
  const sin = colocar(arbol, orden, todo, new Set(arbol.piezas('back')));
  assert.equal(sin.has('front'), false);
  const relativas = (cajas: Cajas) => [...cajas].filter(([id]) => id.startsWith('back/')).map(([id, c]) => {
    const back = cajas.get('back')!;
    return [id, (c.x - back.x).toFixed(6), (c.y - back.y).toFixed(6)];
  });
  assert.deepEqual(relativas(sin), relativas(con));
});

test('las raíces, en U: front de izquierda a derecha y, debajo, back al revés', () => {
  const cajas = colocar(arbol, orden, new Set(['front', 'back', 'back/territorio']), null);
  const front = cajas.get('front')!, back = cajas.get('back')!;
  assert.ok(back.y >= front.y + front.h);
  assert.ok(Math.abs(front.x + front.w - back.x - back.w) < MARGEN, 'pegadas por la derecha');
  const x = (nombre: string) => cajas.get(nombre)!.x;
  assert.ok(x('front/app') < x('front/api'));
  assert.ok(x('back/territorio/controller') > x('back/territorio/persistence'));
});

test('una carpeta sin nada visible no está en las cajas', () => {
  const cajas = colocar(arbol, orden, todo, new Set(arbol.piezas('back/territorio/controller')));
  assert.ok(cajas.has('back/territorio/controller'));
  for (const id of ['front', 'back/territorio/domain']) assert.equal(cajas.has(id), false, id);
  assert.equal(colocar(arbol, orden, todo, new Set()).size, 0);
});

test('lo de una carpeta cerrada no está en las cajas', () => {
  assert.deepEqual([...colocar(arbol, orden, new Set(['front/api']), null).keys()].sort(), ['back', 'front']);
});

test('sin nodos sale un mapa vacío; una carpeta con hijos y sin orden es un error con su nombre', () => {
  const vacio = arbolDe([]);
  assert.equal(colocar(vacio, calcularOrden(vacio), new Set(), null).size, 0);
  const sinFront = new Map(orden);
  sinFront.delete('front');
  assert.throws(() => colocar(arbol, sinFront, todo, null), /«front» no tiene orden/);
  assert.throws(() => colocar(arbol, new Map(), todo, null), /«raíz» no tiene orden/);
});
