import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearArbol, type Relacion } from '../index.ts';
import { leerEjemplo, leerMinimo } from './datos.ts';

const arbol = crearArbol(leerMinimo());

/** Una relación en una línea, para comparar listas de un vistazo. */
const corta = (r: Relacion): string => `${r.de} > ${r.a} ${r.clase} ${r.en}`;

const DE_BACK_CLIENTE = [
  'back/cliente/Cliente', 'back/cliente/ClienteAntiguo', 'back/cliente/ClienteController',
  'back/cliente/ClienteService', 'back/cliente/ClienteServiceImpl', 'back/cliente/cliente-sql',
];
const DE_FRONT = [
  'front/api/cliente', 'front/cliente/cliente-detalle', 'front/cliente/cliente-listado',
  'front/cliente/cliente-tabla', 'front/pedido/pedido-listado',
];

test('hijos: los de la raíz y los de una carpeta, en orden; una pieza no tiene', () => {
  assert.deepEqual(arbol.hijos(''), ['back', 'front']);
  assert.deepEqual(arbol.hijos('front'), ['front/api', 'front/cliente', 'front/pedido']);
  // Por código de carácter, las mayúsculas van antes: con localeCompare, cliente-sql no sería el último.
  assert.deepEqual(arbol.hijos('back/cliente'), DE_BACK_CLIENTE);
  assert.deepEqual(arbol.hijos('front/api/cliente'), []);
});

test('ruta: de la raíz al propio nodo', () => {
  assert.deepEqual(arbol.ruta('front/api/cliente'), ['front', 'front/api', 'front/api/cliente']);
  assert.deepEqual(arbol.ruta('front'), ['front']);
  assert.deepEqual(arbol.ruta(''), []);
});

test('el padre sale de `padre`, no del texto del id', () => {
  const grafo = leerMinimo();
  grafo.nodos.find((n) => n.id === 'front/api/cliente')!.padre = 'back';
  const movido = crearArbol(grafo);
  assert.deepEqual(movido.ruta('front/api/cliente'), ['back', 'front/api/cliente']);
  assert.deepEqual(movido.hijos('front/api'), []);
  assert.deepEqual(movido.piezas('back'), [...DE_BACK_CLIENTE, 'front/api/cliente']);
});

test('piezas: las de dentro a cualquier profundidad, en orden; de una pieza, ella misma', () => {
  assert.deepEqual(arbol.piezas('front'), DE_FRONT);
  assert.deepEqual(arbol.piezas('front/api/cliente'), ['front/api/cliente']);
  assert.deepEqual(arbol.piezas(''), [...DE_BACK_CLIENTE, ...DE_FRONT]);
});

test('salen y entran: las relaciones de una pieza, de las dos versiones; de una carpeta, ninguna', () => {
  assert.deepEqual(arbol.salen('back/cliente/ClienteController').map(corta), [
    'back/cliente/ClienteController > back/cliente/ClienteAntiguo usa antes',
    'back/cliente/ClienteController > back/cliente/ClienteService usa ahora',
  ]);
  assert.deepEqual(arbol.entran('front/api/cliente').map(corta), [
    'front/cliente/cliente-listado > front/api/cliente usa ambas',
    'front/pedido/pedido-listado > front/api/cliente usa ahora',
  ]);
  assert.deepEqual(arbol.salen('back/cliente/Cliente'), []);
  assert.deepEqual(arbol.salen('front/cliente'), []);
  assert.deepEqual(arbol.entran('front/cliente'), []);
});

test('relaciones: todas, ordenadas por de, a, clase y en', () => {
  const grafo = leerMinimo();
  const [de, a] = ['front/pedido/pedido-listado', 'front/cliente/cliente-tabla'];
  const nueva = (clase: string, en: Relacion['en']): Relacion => ({ de, a, clase, flujo: 'directo', en });
  grafo.relaciones.unshift(nueva('usa', 'antes'), nueva('usa', 'ahora'), nueva('abre', 'ambas'));
  const { relaciones } = crearArbol(grafo);
  assert.equal(relaciones.length, grafo.relaciones.length);
  assert.equal(relaciones[0]!.de, 'back/cliente/ClienteController');
  assert.deepEqual(relaciones.slice(-4).map(corta), [
    `${de} > front/api/cliente usa ahora`, `${de} > ${a} abre ambas`, `${de} > ${a} usa ahora`, `${de} > ${a} usa antes`,
  ]);
});

test('el orden de la entrada no cambia nada', () => {
  const alReves = leerMinimo(), girado = leerMinimo();
  alReves.nodos.reverse();
  alReves.relaciones.reverse();
  girado.nodos.push(...girado.nodos.splice(0, 7));
  girado.relaciones.push(...girado.relaciones.splice(0, 4));
  const ids = ['', ...leerMinimo().nodos.map((n) => n.id)];
  for (const otro of [crearArbol(alReves), crearArbol(girado)]) {
    assert.deepEqual(otro.relaciones, arbol.relaciones);
    for (const id of ids) {
      for (const lista of ['hijos', 'ruta', 'piezas', 'salen', 'entran'] as const) {
        assert.deepEqual(otro[lista](id), arbol[lista](id), `${lista} de «${id}»`);
      }
    }
  }
});

test('nodo, pieza y esCarpeta', () => {
  assert.equal(arbol.nodo('front/api').nombre, 'api');
  assert.equal(arbol.pieza('front/api/cliente').tipo, 'api');
  assert.equal(arbol.esCarpeta('front/api'), true);
  assert.equal(arbol.esCarpeta('front/api/cliente'), false);
});

test('nodo y pieza fallan, nombrando el id, si no existe; pieza, también con una carpeta', () => {
  assert.throws(() => arbol.nodo('front/nada'), /«front\/nada»/);
  assert.throws(() => arbol.pieza('front/nada'), /«front\/nada»/);
  assert.throws(() => arbol.pieza('front/api'), /«front\/api» es una carpeta/);
});

test('existe: vale con cualquier cosa', () => {
  assert.equal(arbol.existe('front/api'), true);
  for (const otro of ['front/nada', '', 'constructor', undefined, null, 7, ['front'], {}]) assert.equal(arbol.existe(otro), false);
});

test('calcular una lista dos veces da la misma', () => {
  for (const lista of ['hijos', 'ruta', 'piezas', 'salen', 'entran'] as const) {
    assert.equal(arbol[lista]('front/cliente'), arbol[lista]('front/cliente'), lista);
  }
});

test('el grafo que recibe no cambia', () => {
  const grafo = leerMinimo();
  grafo.nodos.reverse();
  grafo.relaciones.reverse();
  const antes = structuredClone(grafo);
  const suyo = crearArbol(grafo);
  for (const id of ['', ...grafo.nodos.map((n) => n.id)]) { suyo.hijos(id); suyo.ruta(id); suyo.piezas(id); suyo.salen(id); suyo.entran(id); }
  assert.deepEqual(grafo, antes);
});

test('el ejemplo se recorre entero', () => {
  const ejemplo = crearArbol(leerEjemplo());
  assert.deepEqual(ejemplo.hijos(''), ['back', 'front']);
  assert.equal(ejemplo.piezas('').length, 156);
  assert.equal(ejemplo.piezas('back/territorio').length, 45);
  assert.deepEqual(ejemplo.ruta('front/api/municipio'), ['front', 'front/api', 'front/api/municipio']);
});

/** No se lanza: lo mira `tsc`, que falla si alguna de estas líneas deja de ser un error. */
export function lasListasNoSeTocan(): void {
  // @ts-expect-error
  arbol.hijos('').reverse();
  // @ts-expect-error
  arbol.ruta('').reverse();
  // @ts-expect-error
  arbol.piezas('').sort();
  // @ts-expect-error
  arbol.salen('').reverse();
  // @ts-expect-error
  arbol.entran('').reverse();
  // @ts-expect-error
  arbol.relaciones.sort();
  // @ts-expect-error
  arbol.estados.reverse();
}
