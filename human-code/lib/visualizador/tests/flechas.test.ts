import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Arbol, Id } from '../../grafo/index.ts';
import { casosDe, estadoDeVista, lasQueTocan } from '../casos.ts';
import { colocar } from '../colocar.ts';
import { enlacesDe, flechasDeGrupos, flechasFijas, numerosDe, textoNumeros } from '../flechas.ts';
import { calcularOrden } from '../orden.ts';
import type { EstadoMapa, Flecha, Grupo } from '../tipos.ts';
import { arbol, arbolDe, grafo } from './apoyo.ts';

const TODAS: Grupo[] = [{ de: null, a: null }];
const entre = (de: Id, a: Id): Grupo[] => [{ de: [de], a: [a] }];
const ordenes = new Map<Arbol, ReturnType<typeof calcularOrden>>();

function preparar(ar: Arbol, e: EstadoMapa) {
  if (!ordenes.has(ar)) ordenes.set(ar, calcularOrden(ar));
  const cajas = colocar(ar, ordenes.get(ar)!, new Set(e.abiertas), e.visibles && new Set(e.visibles));
  const enlaces = enlacesDe(ar, e);
  return { cajas, enlaces, fijas: flechasFijas(ar, cajas, e, enlaces) };
}
/** Las flechas de un estado del ejemplo. */
const fijasDe = (vista: string | null, cambios: Partial<EstadoMapa> = {}): Flecha[] => preparar(arbol, estadoDeVista(grafo, vista, cambios)).fijas;
/** Las de un grafo a mano, con esas carpetas abiertas. */
const aMano = (ar: Arbol, abiertas: Id[], flechas: Grupo[], cambios: Partial<EstadoMapa> = {}): Flecha[] =>
  preparar(ar, estadoDeVista(grafo, null, { abiertas, flechas, ...cambios })).fijas;
const puntas = (fs: readonly Flecha[]): string[] => fs.map(f => `${f.de} ${f.ciclo ? '<>' : f.aTrazos ? '-->' : '->'} ${f.a}`).sort();

test('una interfaz: en dependencia la flecha va a ella y en ejecución sale de ella', () => {
  const interfaz = 'back/shared/security/ComprobadorUsuario', clase = 'back/trabajador/application/TrabajadorModuleImpl';
  const abiertas = [interfaz, clase].flatMap(id => arbol.ruta(id).slice(0, -1));
  const ver = (lectura: EstadoMapa['lectura'], flechas: Grupo[], ab = abiertas) => puntas(fijasDe(null, { abiertas: ab, lectura, flechas }));

  assert.ok(ver('dependencia', lasQueTocan(interfaz)).includes(`${clase} -> ${interfaz}`));
  assert.ok(ver('ejecucion', lasQueTocan(interfaz)).includes(`${interfaz} -> ${clase}`));
  const SHARED = 'back/shared', TRABAJADOR = 'back/trabajador';
  assert.deepEqual(ver('dependencia', entre(SHARED, TRABAJADOR), ['back']), []);
  // Con las carpetas cerradas es un ciclo: shared llama a la clase, y trabajador usa otras cosas de shared
  assert.deepEqual(ver('ejecucion', entre(SHARED, TRABAJADOR), ['back']), [`${SHARED} <> ${TRABAJADOR}`]);
  assert.deepEqual(ver('ejecucion', entre(interfaz, TRABAJADOR)), [`${interfaz} -> ${TRABAJADOR}`]);
  assert.deepEqual(ver('ejecucion', entre(TRABAJADOR, interfaz)), []);
});

test('en ejecución no salen las de flujo "no"', () => {
  const ar = arbolDe(['a', 'b', 'c'], [['a', 'b'], ['a', 'c', { flujo: 'no' }]]);
  assert.deepEqual(puntas(aMano(ar, [], TODAS)), ['a -> b', 'a -> c']);
  assert.deepEqual(puntas(aMano(ar, [], TODAS, { lectura: 'ejecucion' })), ['a -> b']);
});

test('las de iguales puntas se juntan con su número y sus peticiones', () => {
  const ar = arbolDe(['k/a', 'k/b', 'm/c'], [
    ['k/a', 'm/c', { clase: 'http', detalle: ['GET /x', 'POST /x'] }], ['k/b', 'm/c', { clase: 'http', detalle: ['GET /y'] }], ['k/a', 'k/b'],
  ]);
  const [f, ...mas] = aMano(ar, ['m'], TODAS);
  assert.deepEqual(mas, []);
  assert.deepEqual(f, {
    de: 'k', a: 'm/c', papel: 'relacion', cuantas: 2, http: ['GET /x', 'POST /x', 'GET /y'], ciclo: false, aTrazos: false, vuelta: false, pasos: [],
  });
  // Un grupo que nombra una pieza de una carpeta cerrada solo cuenta las suyas
  assert.equal(aMano(ar, ['m'], lasQueTocan('k/b'))[0]?.cuantas, 1);
});

test('un ciclo es una sola flecha, también si el grupo solo pide un sentido', () => {
  const ar = arbolDe(['k/a', 'k/b', 'm/c', 'm/d'], [['k/a', 'm/c'], ['m/d', 'k/b']]);
  for (const grupos of [TODAS, entre('k', 'm'), entre('m', 'k'), lasQueTocan('k/a')]) {
    assert.deepEqual(puntas(aMano(ar, [], grupos)), ['k <> m']);
  }
  assert.deepEqual(puntas(aMano(ar, ['k', 'm'], TODAS)), ['k/a -> m/c', 'm/d -> k/b']);
});

test('lo que pasa por algo escondido va a trazos; lo de una carpeta cerrada, no', () => {
  const ar = arbolDe(['a', 'k/b', 'k/c', 'd'], [['a', 'k/b'], ['k/b', 'k/c'], ['k/c', 'd']]);
  for (const grupos of [TODAS, lasQueTocan('a'), lasQueTocan('d'), entre('a', 'd')]) {
    assert.deepEqual(puntas(aMano(ar, ['k'], grupos, { visibles: ['a', 'd'] })), ['a --> d']);
  }
  assert.deepEqual(puntas(aMano(ar, [], TODAS)), ['a -> k', 'k -> d']);
  assert.deepEqual(puntas(aMano(ar, [], TODAS, { visibles: ['a', 'k/b', 'k/c', 'd'] })), ['a -> k', 'k -> d']);
  // Con relación directa no hace falta otra a trazos
  const directa = arbolDe(['a', 'b', 'd'], [['a', 'b'], ['b', 'd'], ['a', 'd']]);
  assert.deepEqual(puntas(aMano(directa, [], TODAS, { visibles: ['a', 'd'] })), ['a -> d']);
});

test('en el ejemplo, al esconder el caso de uso queda el controlador unido a su servicio', () => {
  const controlador = 'back/territorio/controller/MunicipioController', servicio = 'back/territorio/domain/service/MunicipioService';
  const visibles = arbol.piezas('').filter(p => !p.startsWith('back/territorio/usecase/'));
  const abiertas = [controlador, servicio].flatMap(id => arbol.ruta(id).slice(0, -1));
  assert.ok(puntas(fijasDe(null, { abiertas, visibles, flechas: lasQueTocan(controlador) })).includes(`${controlador} --> ${servicio}`));
});

test('una carpeta abierta nombrada en un grupo es una sola punta', () => {
  const ar = arbolDe(['k/a', 'k/b', 'm', 'n'], [['k/a', 'k/b'], ['k/a', 'm'], ['k/b', 'm'], ['n', 'k/b']]);
  const fs = aMano(ar, ['k'], lasQueTocan('k'));
  assert.deepEqual(puntas(fs), ['k -> m', 'n -> k']);
  assert.equal(fs.find(f => f.a === 'm')?.cuantas, 2);

  const API = 'front/api', api = casosDe(grafo).carpetas.find(c => c.nombre === API)!;
  const deApi = preparar(arbol, api.estado).fijas;
  const vecinos = deApi.map(f => f.de === API ? f.a : f.de);
  assert.ok(deApi.length > 1 && deApi.every(f => f.de === API || f.a === API));
  assert.equal(new Set(vecinos).size, vecinos.length);
});

test('las del ratón no repiten las que ya están, pero sí un paso', () => {
  const ar = arbolDe(['a', 'b', 'c', 'd'], [['a', 'b'], ['a', 'c'], ['a', 'd']]);
  const e = estadoDeVista(grafo, null, {
    abiertas: [], flechas: entre('a', 'b'), pasos: [{ de: 'a', a: 'c' }], extra: [{ de: 'a', a: 'd', papel: 'acompaña' }],
  });
  const { cajas, enlaces, fijas } = preparar(ar, e);
  assert.deepEqual(fijas.map(f => f.papel), ['paso', 'acompaña', 'relacion']);
  assert.deepEqual(puntas(flechasDeGrupos(ar, cajas, enlaces, lasQueTocan('a'), fijas)), ['a -> c']);
  assert.equal(flechasDeGrupos(ar, cajas, enlaces, lasQueTocan('a')).length, 3);
  assert.deepEqual(flechasDeGrupos(ar, cajas, enlaces, []), []);
});

test('al abrir no hay ninguna flecha', () => {
  assert.deepEqual(fijasDe(null), []);
  assert.ok(casosDe(grafo).cerrado.estado.flechas.length && preparar(arbol, casosDe(grafo).cerrado.estado).fijas.length > 10);
});

const LISTADO = 'listado-por-paginas';
const pasosDe = (fs: readonly Flecha[]): number[] => fs.flatMap(f => f.pasos).sort((a, b) => a - b);

test('los pasos de una vista: el primero, sin origen, numera su destino y no lleva flecha', () => {
  const e = estadoDeVista(grafo, LISTADO), { cajas, fijas } = preparar(arbol, e);
  assert.deepEqual(pasosDe(fijas), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(fijas.filter(f => f.papel === 'acompaña').length, 2);
  assert.deepEqual(numerosDe(arbol, cajas, e.pasos).get(e.pasos[0]!.a), [0]);
});

test('con una carpeta cerrada, los números de dentro se leen en ella', () => {
  const abiertas = estadoDeVista(grafo, LISTADO).abiertas.filter(i => !i.startsWith('back'));
  const e = estadoDeVista(grafo, LISTADO, { abiertas }), { cajas, fijas } = preparar(arbol, e);
  const enBack = numerosDe(arbol, cajas, e.pasos).get('back')!;
  assert.deepEqual(enBack, [2, 3, 4, 5, 6, 7]);
  assert.equal(textoNumeros(enBack), '3–8');
  assert.deepEqual(pasosDe(fijas), [1, 2, 8]);
});

test('en «Antes» siguen los 9 números, y las de `extra` solo si existían sus puntas', () => {
  const e = estadoDeVista(grafo, LISTADO, { version: 'antes' }), { cajas, fijas } = preparar(arbol, e);
  assert.deepEqual([...numerosDe(arbol, cajas, e.pasos).values()].flat().sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  for (const f of fijas.filter(f => f.papel === 'acompaña')) for (const id of [f.de, f.a]) assert.equal(arbol.nodo(id).en, 'ambas');
  const ar = arbolDe(['a', 'b'], [['a', 'b', { en: 'ahora' }]]);
  assert.deepEqual(aMano(ar, [], TODAS, { version: 'antes' }), []);
});

test('un paso de vuelta es otra flecha, y dos con las mismas puntas son una', () => {
  const ar = arbolDe(['a', 'b']);
  const fs = aMano(ar, [], [], { pasos: [{ de: 'a', a: 'b' }, { de: 'b', a: 'a', vuelta: true }, { de: 'a', a: 'b' }] });
  assert.deepEqual(fs.map(f => [f.de, f.a, f.vuelta, f.pasos]), [['a', 'b', false, [0, 2]], ['b', 'a', true, [1]]]);
});

test('un id que no existe se ignora', () => {
  const ar = arbolDe(['a', 'b'], [['a', 'b']]);
  const fs = aMano(ar, [], lasQueTocan('z'), { pasos: [{ de: 'a', a: 'z' }], extra: [{ de: 'z', a: 'a', papel: 'comparar' }], visibles: ['a', 'b', 'z'] });
  assert.deepEqual(fs, []);
});

test('cómo se escriben los números', () => {
  const casos: [number[], string][] = [[[], ''], [[0], '1'], [[0, 3], '1 · 4'], [[2, 3], '3 · 4'], [[2, 3, 4], '3–5'], [[0, 2, 3, 4, 8], '1 · 3–5 · 9']];
  for (const [numeros, texto] of casos) assert.equal(textoNumeros(numeros), texto);
});

test('las marcas de una vista: letras por zona y ▣ en la página, solo en las de pantalla', () => {
  const marcas = (vista: string) => Object.fromEntries(Object.entries(estadoDeVista(grafo, vista).marcas).map(([id, m]) => [m, id.split('/').at(-1)]));
  assert.deepEqual(marcas('pantalla-menu'), { A: 'menu-lateral', B: 'cabecera', C: 'texto', '▣': 'inicio' });
  assert.deepEqual(marcas(LISTADO), { A: 'paginador', B: 'provincia-selector', C: 'campo-edicion' });
  assert.deepEqual(estadoDeVista(grafo, null).marcas, {});
  assert.throws(() => estadoDeVista(grafo, 'no-existe'), /no-existe/);
});

test('los casos que se miden', () => {
  const c = casosDe(grafo);
  assert.deepEqual([c.vistas.length, c.carpetas.length, c.piezas.length], [13, 44, 156]);
});
