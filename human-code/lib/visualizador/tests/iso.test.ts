import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearArbol, type Id } from '../../grafo/index.ts';
import { leerMinimo } from '../../grafo/tests/datos.ts';
import { FIGURA, MOVIMIENTO, alturaDe } from '../ajustes.ts';
import { estadoDeVista } from '../casos.ts';
import { colocar } from '../colocar.ts';
import { acercar, alto, asomar, contornoDelNombre, encajar, fotograma, pisa, proyectar, siguiente, sujetar, tapa } from '../iso.ts';
import { calcularOrden } from '../orden.ts';
import { anclaDe } from '../rotulos.ts';
import type { Caja, Cajas, Camara, Punto } from '../tipos.ts';
import { arbol as arbolDelEjemplo, estadosAlAzar, grafo } from './apoyo.ts';

const arbol = crearArbol(leerMinimo());
const edificio = (x: number, y: number): Caja => ({ x, y, w: 1, h: 1, figura: 'edificio' });

// front abierta, con api cerrada y cliente abierta; back, cerrada.
const cajas: Cajas = new Map<Id, Caja>([
  ['front', { x: -12, y: 0, w: 12, h: 5, figura: 'abierta' }],
  ['front/api', { x: -3, y: 1, w: 2, h: 2, figura: 'cerrada' }],
  ['front/cliente', { x: -11, y: 0.5, w: 6, h: 3, figura: 'abierta' }],
  ['front/cliente/cliente-listado', edificio(-10.5, 1)],
  ['front/cliente/cliente-tabla', edificio(-7, 1)],
  ['back', { x: -2, y: 8, w: 2, h: 2, figura: 'cerrada' }],
]);
const MAPAS = [[1012, 814], [624, 714], [580, 330], [300, 900]] as const;

/** Lo que sobra por cada lado entre las esquinas de esas cajas y el borde del mapa. */
function margenes(camara: Camara, ids: readonly Id[], ancho: number, altura: number): number[] {
  const puntos = ids.flatMap(id => {
    const c = cajas.get(id)!, zs = c.figura === 'edificio' ? [0, alto(arbol, id, c)] : [-FIGURA.carpeta, 0];
    return [c.x, c.x + c.w].flatMap(x => [c.y, c.y + c.h].flatMap(y => zs.map(z => proyectar(camara, x, y, z))));
  });
  const xs = puntos.map(p => p[0]), ys = puntos.map(p => p[1]);
  return [Math.min(...xs), ancho - Math.max(...xs), Math.min(...ys), altura - Math.max(...ys)];
}
const dentro = (sobra: number[]): boolean => sobra.every(m => m >= MOVIMIENTO.margen - 1e-6);

test('alturaDe: logarítmica, desde 0,90', () => {
  assert.deepEqual([0, 1, 10, 100, 200, 8381].map(n => alturaDe(n).toFixed(2)), ['0.90', '1.05', '1.42', '1.90', '2.05', '2.86']);
});

test('alto: el de un fichero sale de sus líneas; el de una carpeta es 0', () => {
  const id = 'front/cliente/cliente-listado';
  assert.equal(alto(arbol, id, cajas.get(id)!), alturaDe(9));
  assert.equal(alto(arbol, 'front', cajas.get('front')!), 0);
  assert.equal(alto(arbol, 'back', cajas.get('back')!), 0);
});

test('proyectar: x baja a la derecha, y baja a la izquierda y z sube', () => {
  const camara = { s: 10, x: 100, y: 50 };
  assert.deepEqual(proyectar(camara, 0, 0), [100, 50]);
  assert.deepEqual(proyectar(camara, 1, 0), [108.66, 55]);
  assert.deepEqual(proyectar(camara, 0, 1), [91.34, 55]);
  assert.deepEqual(proyectar(camara, 0, 0, 1), [100, 40]);
});

test('tapa: solo lo de detrás, y hasta donde alcanza la altura', () => {
  const c = edificio(0, 0);
  assert.equal(tapa(c, 0.9, -0.3, -0.3), true, 'justo detrás');
  assert.equal(tapa(c, 0.9, 1.5, 0.5), false, 'a la derecha');
  assert.equal(tapa(c, 0.9, 0.5, 1.5), false, 'a la izquierda');
  assert.equal(tapa(c, 0.9, 1.2, 1.2), false, 'delante');
  assert.equal(tapa(c, 0.9, -1, -1), false, 'más lejos de lo que alcanza');
  assert.equal(tapa(c, 1.9, -1, -1), true, 'el mismo punto, con un edificio más alto');
});

test('encajar: todas las esquinas dentro, con el margen justo', () => {
  for (const [ancho, altura] of MAPAS) {
    const camara = encajar(arbol, cajas, 'todo', ancho, altura), sobra = margenes(camara, [...cajas.keys()], ancho, altura);
    assert.ok(dentro(sobra), `${ancho}×${altura}: ${sobra}`);
    assert.ok(camara.s === MOVIMIENTO.escala[1] || Math.abs(Math.min(...sobra) - MOVIMIENTO.margen) < 1e-6, `${ancho}×${altura}: ${sobra}`);
  }
});

test('encajar: una carpeta, con los edificios que lleva dentro y sin acercarse demasiado', () => {
  const suyas = ['front/cliente', 'front/cliente/cliente-listado', 'front/cliente/cliente-tabla'];
  for (const [ancho, altura] of MAPAS) {
    const camara = encajar(arbol, cajas, ['front/cliente'], ancho, altura);
    assert.ok(dentro(margenes(camara, suyas, ancho, altura)));
  }
  assert.ok(encajar(arbol, cajas, ['front/cliente'], 580, 330).s > encajar(arbol, cajas, 'todo', 580, 330).s);
  assert.equal(encajar(arbol, cajas, ['front/cliente/cliente-tabla'], 1012, 814).s, MOVIMIENTO.escala[1]);
});

test('encajar: lo de una carpeta cerrada vale por ella, y sin nada que se vea encaja todo', () => {
  const con = (ids: 'todo' | Id[]) => encajar(arbol, cajas, ids, 1012, 814);
  assert.deepEqual(con(['front/api/cliente']), con(['front/api']));
  assert.notDeepEqual(con(['front/api']), con('todo'));
  // El segundo está escondido en una carpeta abierta: no vale por ella.
  for (const ids of [[], ['front/cliente/cliente-detalle'], ['no/existe']]) assert.deepEqual(con(ids), con('todo'));
});

test('encajar: sin cajas o con tamaño 0 salen números', () => {
  for (const camara of [
    encajar(arbol, new Map(), 'todo', 1012, 814), encajar(arbol, new Map(), ['front'], 0, 0),
    encajar(arbol, cajas, 'todo', 0, 0), encajar(arbol, cajas, 'todo', 1012, 0),
  ]) assert.ok(Object.values(camara).every(Number.isFinite) && camara.s > 0, JSON.stringify(camara));
});

test('un rectángulo pisa una figura si comparten algo más que el borde', () => {
  const rombo = [[10, 0], [20, 5], [10, 10], [0, 5]] as const, en = (x: number, y: number, w = 4, h = 4) => pisa({ x, y, w, h }, rombo);
  assert.ok(en(8, 3), 'dentro');
  assert.ok(en(-5, -5, 40, 40), 'lo contiene');
  assert.ok(en(9, -3), 'le corta la esquina de arriba');
  assert.ok(!en(0, 0, 4, 2), 'en la esquina de su caja, pero fuera');
  assert.ok(!en(20, 3), 'solo se tocan');
  assert.ok(!pisa({ x: 0, y: 0, w: 9, h: 9 }, []));
});

test('el contorno del nombre del suelo cae dentro de su carpeta, y no hay si no se escribe', () => {
  const c: Caja = { x: 2, y: 3, w: 6, h: 4, figura: 'abierta' }, medir = (t: string, px: number): number => t.length * 0.57 * px;
  const suelo = (s: number) => contornoDelNombre('territorio', c, { s, x: 0, y: 0 }, medir);
  const esquinas = suelo(40).map(([x, y]) => [(y / 0.5 + x / 0.866) / 80, (y / 0.5 - x / 0.866) / 80] as const);
  assert.equal(esquinas.length, 4);
  for (const [x, y] of esquinas) assert.ok(x > 2 && x < 8 && y > 6 && y < 7, `${x}, ${y}`);
  assert.deepEqual(suelo(5), []);
});

const casi = (a: readonly number[], b: readonly number[]): void => a.forEach((n, k) => assert.ok(Math.abs(n - b[k]!) < 1e-6, `${a} y ${b}`));

test('acercar: lo que hay en ese punto no se mueve, y lo demás se aleja de él en proporción', () => {
  const camara = { s: 20, x: 300, y: 100 }, suelo = [4, 7] as const, punto = proyectar(camara, ...suelo);
  for (const factor of [0.5, 1, 1.3, 4]) {
    const nueva = acercar(camara, punto, factor);
    assert.equal(nueva.s, 20 * factor);
    casi(proyectar(nueva, ...suelo), punto);
    const [x, y] = proyectar(camara, 0, 0), [X, Y] = proyectar(nueva, 0, 0);
    casi([X - punto[0], Y - punto[1]], [(x - punto[0]) * factor, (y - punto[1]) * factor]);
  }
});

test('acercar: no pasa de los topes, ni da un salto si ya se estaba más lejos del mínimo', () => {
  const [minima, , maxima] = MOVIMIENTO.escala as [number, number, number], con = (s: number, factor: number) => acercar({ s, x: 300, y: 100 }, [50, 60], factor);
  assert.equal(con(20, 100).s, maxima);
  assert.equal(con(20, 0.01).s, minima);
  assert.deepEqual(con(maxima, 2), { s: maxima, x: 300, y: 100 });
  assert.deepEqual(con(5, 0.5), { s: 5, x: 300, y: 100 });
  assert.equal(con(5, 1.2).s, 6);
});

test('sujetar: la esquina cercana se queda en su píxel, a la misma escala', () => {
  const camara = { s: 20, x: 300, y: 100 }, antes: Caja = { x: -3, y: 1, w: 2, h: 2, figura: 'cerrada' }, ahora: Caja = { x: -9, y: 2, w: 8, h: 5, figura: 'abierta' };
  const nueva = sujetar(camara, antes, ahora);
  assert.equal(nueva.s, 20);
  casi(proyectar(nueva, -1, 7), proyectar(camara, -1, 3));
  assert.deepEqual(sujetar(camara, antes, antes), camara);
});

test('fotograma: empieza en lo que había, acaba justo en lo que va a haber y a la mitad va por la mitad', () => {
  const desde = { cajas: new Map<Id, Caja>([['front', { x: -2, y: 0, w: 2, h: 2, figura: 'cerrada' }], ['back', { x: -2, y: 4, w: 2, h: 2, figura: 'cerrada' }]]), camara: { s: 40, x: 500, y: 100 } };
  const hasta = { cajas, camara: { s: 20, x: 300, y: 200 } };
  const en = (k: number) => fotograma(arbol, desde, hasta, k);
  assert.deepEqual(en(1), hasta);
  assert.deepEqual(en(0).camara, desde.camara);
  assert.deepEqual(en(0).cajas.get('back'), desde.cajas.get('back'));
  assert.deepEqual(en(0.5).camara, { s: 30, x: 400, y: 150 });
  assert.deepEqual(en(0.5).cajas.get('back'), { x: -2, y: 6, w: 2, h: 2, figura: 'cerrada' });
  // Arranca y frena despacio
  assert.ok(en(0.1).camara.s > 39 && en(0.9).camara.s < 21);

  // Lo nuevo, desde el centro de la primera carpeta que ya estaba, aunque la suya también sea nueva, y sin salirse de ella
  for (const id of ['front/api', 'front/cliente', 'front/cliente/cliente-tabla']) assert.deepEqual(en(0).cajas.get(id), { ...cajas.get(id)!, x: -1, y: 1, w: 0, h: 0 }, id);
  for (const k of [0.2, 0.5, 0.8]) {
    const f = en(k).cajas.get('front')!;
    for (const [id, c] of en(k).cajas) if (id.startsWith('front/')) assert.ok(c.x >= f.x && c.y >= f.y && c.x + c.w <= f.x + f.w && c.y + c.h <= f.y + f.h, `${id} en ${k}`);
  }
  // Y un edificio a medio crecer no es una aguja
  const id = 'front/cliente/cliente-tabla', c = en(0.5).cajas.get(id)!;
  assert.ok(Math.abs(alto(arbol, id, c) - alto(arbol, id, cajas.get(id)!) * c.w) < 1e-9 && c.w === 0.5);
});

test('fotograma: lo que se va no sale, y lo nuevo sin carpeta a la vista crece desde su sitio', () => {
  const camara = { s: 40, x: 0, y: 0 }, back = cajas.get('back')!;
  const f = fotograma(arbol, { cajas: new Map([['front', cajas.get('front')!]]), camara }, { cajas: new Map([['back', back]]), camara }, 0);
  assert.deepEqual([...f.cajas], [['back', { ...back, x: back.x + 1, y: back.y + 1, w: 0, h: 0 }]]);
});

const DIRECCIONES: readonly Punto[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

test('siguiente: el más cercano a 45° o menos de la dirección, aunque haya otro más cerca a un lado', () => {
  const puntos = new Map<Id, Punto>([['aqui', [0, 0]], ['recto', [50, 0]], ['lejos', [90, 0]], ['esquina', [20, 20]], ['bajo', [5, 30]], ['izquierda', [-70, 60]]]);
  const hacia = (x: number, y: number) => siguiente(puntos, 'aqui', [x, y]);
  assert.equal(hacia(1, 0), 'esquina', 'a 45° justos también cuenta');
  assert.equal(hacia(0, 1), 'esquina');
  assert.equal(hacia(-1, 0), 'izquierda');
  assert.equal(hacia(0, -1), null);
  puntos.delete('esquina');
  assert.equal(hacia(1, 0), 'recto');
  assert.equal(hacia(0, 1), 'bajo');
});

test('con las cuatro flechas se llega de cualquier figura a todas las demás: en la entrada, en las vistas y en los 60 estados al azar', () => {
  const orden = calcularOrden(arbolDelEjemplo), camara = { s: 1, x: 0, y: 0 };
  for (const [k, e] of [estadoDeVista(grafo, null), ...grafo.vistas.map(v => estadoDeVista(grafo, v.id)), ...estadosAlAzar].entries()) {
    const suyas = colocar(arbolDelEjemplo, orden, new Set(e.abiertas), e.visibles && new Set(e.visibles));
    const puntos = new Map([...suyas.keys()].map(id => [id, anclaDe(arbolDelEjemplo, suyas, camara, id)]));
    const vecinos = new Map([...puntos.keys()].map(id => [id, DIRECCIONES.flatMap(d => siguiente(puntos, id, d) ?? [])]));
    for (const id of puntos.keys()) {
      const vistos = new Set([id]);
      for (const visto of vistos) for (const otro of vecinos.get(visto)!) vistos.add(otro);
      assert.equal(vistos.size, puntos.size, `estado ${k}, desde ${id}`);
    }
  }
});

test('asomar: lo justo para que se vea entero, nada si ya se ve y, si no cabe, hasta llenar la ventana', () => {
  const m = MOVIMIENTO.asomar, con = (x: number, y: number, w = 50, h = 40) => asomar({ x, y, w, h }, 400, 300).map(n => n + 0);
  assert.deepEqual(con(100, 100), [0, 0]);
  assert.deepEqual(con(m, 300 - m - 40), [0, 0], 'pegado al margen');
  assert.deepEqual(con(-80, 100), [m + 80, 0]);
  assert.deepEqual(con(500, 290), [400 - m - 550, 300 - m - 330]);
  assert.deepEqual(con(-100, 100, 1000), [0, 0], 'ya la llena');
  assert.deepEqual(con(200, 100, 1000), [m - 200, 0]);
  assert.deepEqual(con(-900, 100, 1000), [400 - m - 100, 0]);
});
