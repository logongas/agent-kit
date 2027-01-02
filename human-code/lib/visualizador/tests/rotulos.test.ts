import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearArbol, type Id } from '../../grafo/index.ts';
import { BOTON, ROTULO, alturaDe } from '../ajustes.ts';
import { casosDe, estadoDeVista, lasQueTocan } from '../casos.ts';
import { contornoDelNombre, encajar, pisa, proyectar } from '../iso.ts';
import { colocar } from '../colocar.ts';
import { TAMANOS, anchoAproximado, medirRotulos, preparar, rotular } from '../medir.ts';
import { calcularOrden } from '../orden.ts';
import { anclaDe, botonesCon, botonesDe, botonesFijos, detalle, leido, ponerFicha, ponerPildoras, ponerRotulos, prioridad, rectDe, textoCarpeta, textoPildora, type Papel } from '../rotulos.ts';
import type { Boton, Cajas, EstadoMapa, Rect, Rotulo } from '../tipos.ts';
import { trazar } from '../trazar.ts';
import { arbol, arbolDe, comparando, estadosAlAzar, grafo, grafoDeVersiones } from './apoyo.ts';

const camara = { s: 40, x: 0, y: 0 };
const cajas: Cajas = new Map([
  ['k', { x: 0, y: 0, w: 6, h: 6, figura: 'abierta' }],
  ['k/j', { x: 3, y: 3, w: 2, h: 2, figura: 'cerrada' }],
  ['k/a', { x: 1, y: 1, w: 1, h: 1, figura: 'edificio' }],
]);
const de = (id: Id, botones: readonly Boton[]): string[] => botones.filter(b => b.id === id).map(b => b.accion);

test('(−) en la abierta y (+) en la cerrada, en la esquina de delante; (◎) y (✕), solo en las pedidas; en un fichero, nada', () => {
  const ids = [...cajas.keys()], sin = botonesDe(cajas, camara, ids, new Set()), con = botonesDe(cajas, camara, ids, new Set(['k', 'k/a']));
  assert.deepEqual([de('k', sin), de('k/j', sin), de('k/a', sin)], [['cerrar'], ['abrir'], []]);
  assert.deepEqual([de('k', con), de('k/j', con), de('k/a', con)], [['cerrar', 'centrar', 'esconder'], ['abrir'], []]);
  const { x, y } = sin.find(b => b.id === 'k')!;
  assert.deepEqual([x, y], proyectar(camara, 6, 6));
});

test('en mapas de verdad ningún botón queda encima de otro, y los (−) y (+) no se mueven al salir (◎) y (✕)', () => {
  for (const { abiertas, visibles } of estadosAlAzar) {
    const mapa = colocar(arbol, calcularOrden(arbol), abiertas, visibles), ids = [...mapa.keys()].filter(arbol.esCarpeta);
    const k = encajar(arbol, mapa, 'todo', 624, 714), fijos = botonesDe(mapa, k, ids, new Set()), todos = botonesDe(mapa, k, ids, new Set(ids));
    assert.equal(todos.length, 3 * ids.length);
    assert.deepEqual(todos.slice(0, ids.length), fijos);
    todos.forEach((a, i) => { for (const b of todos.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= BOTON.separacion, `${a.id} y ${b.id}`); });
  }
});

// --- Los rótulos ---

const orden = calcularOrden(arbol), carpetas = grafo.nodos.filter(n => n.clase === 'carpeta').map(n => n.id);

/** Los rótulos de un estado y lo que hace falta para mirarlos: sus rectángulos y lo que no pueden pisar. */
function poner(estado: EstadoMapa, ancho = 1012, alto = 814, acercar = 1) {
  const { cajas, flechas } = preparar(arbol, orden, estado), caminos = trazar(arbol, cajas, flechas);
  const k = encajar(arbol, cajas, estado.encuadre, ancho, alto);
  const camara = { s: k.s * acercar, x: ancho / 2 + (k.x - ancho / 2) * acercar, y: alto / 2 + (k.y - alto / 2) * acercar };
  const { puestos, perdidos } = ponerRotulos(arbol, cajas, camara, estado, flechas, caminos, ancho, alto, anchoAproximado);
  const rects = puestos.map(r => {
    const { x, y, w, h } = rectDe(arbol, cajas, camara, r);
    return { id: r.id, x, y, X: x + w, Y: y + h };
  });
  const enVentana = (r: Rotulo): boolean => {
    const [x, y] = anclaDe(arbol, cajas, camara, r.id);
    return x >= 0 && x <= ancho && y >= 0 && y <= alto;
  };
  const puntas = flechas.flatMap((f, i) => f.papel === 'paso' && caminos[i] ? [proyectar(camara, ...caminos[i].at(-1)!)] : []);
  return { cajas, camara, flechas, caminos, puestos, perdidos, rects, enVentana, puntas, botones: botonesFijos(arbol, cajas, camara, estado) };
}
const el = (id: Id, { puestos }: { puestos: readonly Rotulo[] }): Rotulo => puestos.find(r => r.id === id) ?? assert.fail(`«${id}» no tiene rótulo`);

function nadaSePisa({ rects, puntas, botones }: ReturnType<typeof poner>): void {
  rects.forEach((a, i) => {
    for (const b of rects.slice(i + 1)) assert.ok(a.X <= b.x || b.X <= a.x || a.Y <= b.y || b.Y <= a.y, `${a.id} pisa a ${b.id}`);
    const lejos = (x: number, y: number): number => Math.hypot(Math.max(a.x - x, 0, x - a.X), Math.max(a.y - y, 0, y - a.Y));
    for (const b of botones) assert.ok(lejos(b.x, b.y) >= BOTON.radio, `${a.id} pisa un botón de ${b.id}`);
    for (const [x, y] of puntas) assert.ok(lejos(x, y) > 0, `${a.id} pisa la punta de un paso`);
  });
}

test('la prioridad: pasos, destacados y marcas, carpetas cerradas, lo que cambia, lo demás y los apagados', () => {
  const nada: Papel = { numero: '', marca: '', destacado: false, apagado: false };
  const deEstado = (estado: string): Id => grafo.nodos.find(n => n.clase === 'fichero' && n.estado === estado)!.id;
  const nuevo = deEstado('nuevo'), de = (id: Id, figura: 'edificio' | 'abierta' | 'cerrada', p: Partial<Papel> = {}) => prioridad(arbol, id, figura, { ...nada, ...p });
  assert.deepEqual([de(nuevo, 'edificio', { numero: '1', apagado: true, destacado: true }), de(nuevo, 'edificio', { destacado: true, apagado: true }), de(nuevo, 'edificio', { marca: 'A' })], [0, 1, 1]);
  assert.deepEqual([de('back', 'cerrada'), de('back', 'abierta'), de('back', 'cerrada', { apagado: true })], [2, 3, 5]);
  assert.deepEqual(['nuevo', 'cambiado', 'receta', 'igual'].map(e => de(deEstado(e), 'edificio')), [3, 3, 4, 4]);
  assert.equal(de(nuevo, 'edificio', { apagado: true }), 5);
});

test('cada rótulo sale con la prioridad de lo que es en el estado', () => {
  const [a, b, c] = ['front/api/municipio', 'front/api/provincia', 'front/api/comunidad-autonoma'] as const;
  const mapa = poner(estadoDeVista(grafo, null, {
    abiertas: ['front', 'front/api'], pasos: [{ de: null, a }], seleccionado: b, apagados: ['back'], extra: [{ de: c, a, papel: 'comparar' }],
  }));
  assert.deepEqual([a, b, c, 'front/features/territorio', 'back'].map(id => el(id, mapa).prioridad), [0, 1, 1, 2, 5]);
  const orden = mapa.puestos.map(r => r.prioridad);
  assert.deepEqual(orden, orden.toSorted());
});

test('una carpeta cerrada dice cuántas de sus piezas no están igual, solo con las de la versión', () => {
  const mapa = poner(estadoDeVista(grafo, null)), ahora = { version: 'ahora', rotulos: {} } as const;
  const { lineas, h } = el('back/territorio', mapa);
  assert.deepEqual([lineas, h], [['territorio', '45 de 45'], 2 * ROTULO.alto]);
  const igual = grafo.nodos.filter(n => n.id.startsWith('front/') && n.clase === 'fichero' && n.estado === 'igual').length, todas = arbol.piezas('front').length;
  assert.deepEqual(textoCarpeta(arbol, ahora, 'front'), ['front', `${todas - igual} de ${todas}`]);
  assert.deepEqual(textoCarpeta(arbol, { version: 'antes', rotulos: { 'back/territorio': 'otro' } }, 'back/territorio'), ['otro', '0 de 0']);
});

test('lo borrado suma en su carpeta cerrada, solo en «Ahora»; una que solo tiene borradas no lleva rótulo', () => {
  const g = grafoDeVersiones(), arbol = crearArbol(g), texto = (version: EstadoMapa['version'], id: Id) => textoCarpeta(arbol, { version, rotulos: {} }, id)[1];
  assert.deepEqual([texto('ahora', 'k'), texto('antes', 'k')], ['5 de 6 · 2 borradas', '3 de 4']);
  assert.deepEqual([texto('ahora', 'otra'), texto('antes', 'otra')], ['0 de 1 · 1 borrada', '1 de 2']);
  assert.deepEqual([detalle(arbol, 'ahora', 'k')[1], detalle(arbol, 'antes', 'k')[1]], ['5 de 6 cambiadas · 2 borradas', '3 de 4 cambiadas']);
  assert.equal(leido(arbol, 'ahora', 'k', 'cerrada'), 'k, carpeta cerrada, 5 de 6 cambiadas, 2 borradas');
  const conRotulo = (version: EstadoMapa['version']) => rotular(arbol, calcularOrden(arbol), estadoDeVista(g, null, { version }), 1012, 814).puestos.map(r => r.id).sort();
  assert.deepEqual(conRotulo('ahora'), ['k/cambiada', 'k/igual', 'k/nueva', 'k/receta', 'k/reciente', 'otra/igual']);
  assert.deepEqual(conRotulo('antes'), ['k/borrada', 'k/cambiada', 'k/igual', 'k/vieja', 'otra/borrada', 'otra/igual']);
});

test('en «Antes», un paso que aún no existía conserva su número, sin contador, colgado del suelo', () => {
  const g = grafoDeVersiones(), arbol = crearArbol(g), pasos = [{ de: null, a: 'k/reciente/a' }, { de: 'k/igual', a: 'k/nueva' }, { de: null, a: 'k/igual' }];
  const { cajas, camara, puestos } = rotular(arbol, calcularOrden(arbol), estadoDeVista(g, null, { version: 'antes', pasos }), 1012, 814);
  const de = (id: Id): Rotulo => el(id, { puestos });
  assert.deepEqual(['k/reciente', 'k/nueva', 'k/igual'].map(id => [de(id).numero, de(id).falta, de(id).lineas]), [['1', true, ['reciente']], ['2', true, ['nueva']], ['3', false, ['igual']]]);
  const c = cajas.get('k/nueva')!, centro = proyectar(camara, c.x + c.w / 2, c.y + c.h / 2);
  assert.deepEqual(anclaDe(arbol, cajas, camara, 'k/nueva', true), centro);
  const r = rectDe(arbol, cajas, camara, de('k/nueva'));
  assert.deepEqual([r.x - de('k/nueva').dx, r.y - de('k/nueva').dy].map(Math.round), centro.map(Math.round));
});

test('en «Antes» tampoco se pisa nada ni se pierde un paso, en todas las vistas y a los cuatro tamaños', () => {
  for (const { id, pasos } of grafo.vistas) for (const [ancho, alto] of TAMANOS) {
    const estado = estadoDeVista(grafo, id, { version: 'antes' }), mapa = poner(estado, ancho, alto);
    assert.equal(medirRotulos(arbol, mapa.cajas, mapa.camara, estado, mapa.flechas, mapa.caminos, mapa.puestos, anchoAproximado).pisados, 0, id);
    nadaSePisa(mapa);
    for (const { a } of pasos) el(a, mapa);
  }
  const listado = poner(estadoDeVista(grafo, 'listado-por-paginas', { version: 'antes' }));
  assert.deepEqual(listado.puestos.map(r => r.numero).filter(Boolean).sort(), ['1', '2', '3', '4', '5', '6', '7', '8', '9']);
});

test('la ficha dice el estado con palabras y las líneas', () => {
  const listado = detalle(arbol, 'ahora', 'front/features/territorio/municipio/municipio-listado');
  assert.deepEqual(listado, ['municipio-listado', 'Nuevo · +87 −0']);
  assert.deepEqual(detalle(arbol, 'ahora', 'back/territorio'), ['territorio', '45 de 45 cambiadas']);
  assert.deepEqual(detalle(arbol, 'ahora', grafo.nodos.find(n => n.clase === 'fichero' && n.estado === 'igual')!.id)[1], 'Sin cambios');
});

test('el número va en el rótulo de su destino: «3–8» con `back` cerrado, y el primer paso aunque no tenga `de`', () => {
  const vista = estadoDeVista(grafo, 'listado-por-paginas'), listado = 'front/features/territorio/municipio/municipio-listado';
  const mapa = poner({ ...vista, abiertas: vista.abiertas.filter(id => !id.startsWith('back')) });
  assert.deepEqual([el('back', mapa).numero, el(listado, mapa).numero], ['3–8', '1']);
  const sin = poner({ ...vista, pasos: [] });
  assert.ok(el(listado, mapa).w > el(listado, sin).w, 'el número ocupa sitio dentro del rótulo');
  const abierto = poner(vista);
  assert.deepEqual(abierto.puestos.filter(r => r.numero).map(r => r.numero).sort(), ['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  assert.deepEqual(el('front/shared/ui/paginador', abierto).lineas, ['+ paginador']);
});

test('una marca o una selección de dentro de una carpeta cerrada son de ella; si caen dos marcas, salen las dos', () => {
  const marcas = { 'back/territorio/usecase/MunicipioUseCase': 'B', 'back/territorio/controller/MunicipioController': 'A' };
  const cerrada = el('back/territorio', poner(estadoDeVista(grafo, null, { marcas })));
  assert.deepEqual([cerrada.marca, cerrada.prioridad], ['A · B', 1]);
  const elegida = poner(estadoDeVista(grafo, null, { seleccionado: 'back/territorio/usecase/MunicipioUseCase' }));
  assert.equal(el('back/territorio', elegida).prioridad, 1);
});

test('una carpeta abierta solo lleva rótulo si su nombre no se lee en el suelo o tiene una marca o un número', () => {
  const abiertas = ['front', 'back'], tiene = (mapa: ReturnType<typeof poner>): boolean => mapa.puestos.some(r => r.id === 'front');
  assert.equal(tiene(poner(estadoDeVista(grafo, null, { abiertas }))), false);
  assert.equal(tiene(poner(estadoDeVista(grafo, null, { abiertas, marcas: { front: 'A' } }))), true);
  assert.equal(tiene(poner(estadoDeVista(grafo, null, { abiertas, pasos: [{ de: null, a: 'front' }] }))), true);
  const lejos = el('front', poner(estadoDeVista(grafo, null, { abiertas }), 1012, 814, 0.3));
  assert.deepEqual([lejos.lineas, lejos.prioridad], [['front'], 3]);
});

test('(◎) y (✕) de la carpeta señalada salen sin mover ningún otro botón; si está dentro de una cerrada, los de esa', () => {
  const mapa = colocar(arbol, calcularOrden(arbol), new Set(grafo.nodos.map(n => n.id)), null), k = encajar(arbol, mapa, 'todo', 624, 714);
  const carpetas = [...mapa.keys()].filter(arbol.esCarpeta), estado = { version: 'ahora' as const, seleccionado: 'front/api', compacto: false };
  const fijos = botonesFijos(arbol, mapa, k, estado);
  for (const id of carpetas) {
    const todos = botonesCon(arbol, mapa, k, estado, id);
    assert.deepEqual(todos.slice(0, fijos.length), fijos, id);
    assert.deepEqual(todos.slice(fijos.length).map(b => [b.id, b.accion]), id === 'front/api' ? [] : [[id, 'centrar'], [id, 'esconder']]);
  }
  const cerrado = colocar(arbol, calcularOrden(arbol), new Set(), null);
  assert.deepEqual(botonesCon(arbol, cerrado, k, { version: 'ahora', seleccionado: null, compacto: false }, 'back/territorio').slice(-2).map(b => b.id), ['back', 'back']);
});

test('cambiar `flechas` o `resaltado` no cambia ningún rótulo', () => {
  const grupos = lasQueTocan('front/api');
  for (const id of [null, 'listado-por-paginas', 'pantalla-municipios']) {
    const estado = estadoDeVista(grafo, id), antes = poner(estado);
    assert.ok(antes.puestos.length > 5);
    const resaltado = { ids: ['front/api'], flechas: grupos };
    for (const cambios of [{ flechas: grupos }, { flechas: [{ de: null, a: null }] }, { resaltado }]) {
      const { puestos, perdidos } = poner({ ...estado, ...cambios });
      assert.deepEqual({ puestos, perdidos }, { puestos: antes.puestos, perdidos: antes.perdidos });
    }
  }
});

test('con todo abierto hay un tope, que no quita pasos ni carpetas cerradas, y nada se pisa', () => {
  const vista = estadoDeVista(grafo, 'listado-por-paginas'), cerradas = ['front/api', 'back/territorio/persistence', 'back/trabajador'];
  const abiertas = carpetas.filter(id => !cerradas.includes(id));
  // Una ventana grande, para que lo que falte sea por el tope y no por el sitio
  const mapa = poner({ ...vista, visibles: null, abiertas }, 4000, 3000);
  const contados = mapa.puestos.filter(r => r.prioridad >= 3);
  assert.equal(contados.length, ROTULO.maximo);
  assert.ok(mapa.perdidos.length > 0 && mapa.perdidos.every(r => r.prioridad >= 3));
  assert.deepEqual(cerradas.map(id => el(id, mapa).numero), ['2', '7 · 8', '']);
  assert.equal(new Set([...mapa.puestos, ...mapa.perdidos].map(r => r.id)).size, mapa.puestos.length + mapa.perdidos.length);
  nadaSePisa(mapa);

  // Al acercarse, los de fuera de la ventana no gastan tope
  const cerca = poner({ ...vista, visibles: null, abiertas }, 4000, 3000, 3);
  const fuera = cerca.puestos.filter(r => r.prioridad >= 3 && !cerca.enVentana(r));
  assert.ok(fuera.length > 0 && cerca.puestos.filter(r => r.prioridad >= 3).length > ROTULO.maximo);
  assert.ok(cerca.puestos.filter(r => r.prioridad >= 3 && cerca.enVentana(r)).length <= ROTULO.maximo);
});

test('los pasos y las marcas no se pierden ni donde no caben: van al sitio libre más cercano', () => {
  for (const [ancho, alto] of [[1012, 814], [260, 180], [90, 60]] as const) {
    const vista = estadoDeVista(grafo, 'listado-por-paginas', { marcas: { 'front/shared/ui/campo-edicion': 'A' } }), mapa = poner(vista, ancho, alto);
    assert.equal(mapa.puestos.filter(r => r.numero).length, 9);
    assert.equal(el('front/shared/ui/campo-edicion', mapa).marca, 'A');
    assert.ok(mapa.perdidos.every(r => r.prioridad > 1));
    nadaSePisa(mapa);
  }
});

test('si hay sitio, el rótulo no tapa el tejado de otra pieza, ni sale de la ventana, ni pisa la punta de un paso', () => {
  // `b` queda en la pantalla justo encima de `a`, que es donde iría su rótulo
  const suelto = arbolDe(['a', 'b']), k = { s: 40, x: 300, y: 200 };
  const mapa: Cajas = new Map([['a', { x: 1, y: 1, w: 1, h: 1, figura: 'edificio' }], ['b', { x: 0, y: 0, w: 1, h: 1, figura: 'edificio' }]]);
  const estado = { version: 'ahora', visibles: null, apagados: [], seleccionado: 'a', extra: [], pasos: [], rotulos: {}, marcas: {}, pasoActual: null, compacto: false } as const;
  const rectDe = (id: Id, camara = k, camino: readonly (readonly [number, number])[] | null = null) => {
    const paso = { de: 'b', a: 'a', papel: 'paso', cuantas: 1, http: [], ciclo: false, aTrazos: false, vuelta: false, pasos: [0] } as const;
    const { puestos } = ponerRotulos(suelto, mapa, camara, estado, [paso], [camino], 600, 400, anchoAproximado);
    const r = puestos.find(p => p.id === id)!, [x, y] = anclaDe(suelto, mapa, camara, id);
    return { x: x + r.dx, y: y + r.dy, X: x + r.dx + r.w, Y: y + r.dy + r.h };
  };
  const dentro = ([x, y]: readonly [number, number], r: ReturnType<typeof rectDe>): boolean => x > r.x && x < r.X && y > r.y && y < r.Y;
  const a = rectDe('a'), tejado = anclaDe(suelto, mapa, k, 'b');
  // Su tejado es un rombo que baja 20 px desde su centro
  assert.ok(!dentro([tejado[0], tejado[1] + 19], a));

  const pegado = { ...k, x: 5 }, orilla = rectDe('b', pegado);
  assert.ok(orilla.x >= 0 && orilla.y >= 0 && orilla.X <= 600 && orilla.Y <= 400);

  // Una punta en medio de donde estaba el rótulo lo aparta. Del suelo a la pantalla, al revés
  const [px, py] = [((a.x + a.X) / 2 - k.x) / (0.866 * k.s), ((a.y + a.Y) / 2 - k.y) / (0.5 * k.s)], punta = [(py + px) / 2, (py - px) / 2] as const;
  const apartado = rectDe('a', k, [[punta[0] - 3, punta[1]], punta]);
  assert.ok(dentro(proyectar(k, ...punta), a) && !dentro(proyectar(k, ...punta), apartado));
});

test('en todas las vistas, a los cuatro tamaños y en cualquier paso, nada se pisa ni se pierde un paso o una marca', () => {
  assert.equal(grafo.vistas.length, 13);
  for (const { id, pasos } of grafo.vistas) for (const [ancho, alto] of TAMANOS) for (const pasoActual of [null, ...pasos.keys()]) {
    const estado = estadoDeVista(grafo, id, { pasoActual }), mapa = poner(estado, ancho, alto), donde = `${id}, ${ancho}×${alto}, paso ${pasoActual}`;
    const { pisados, sinPaso } = medirRotulos(arbol, mapa.cajas, mapa.camara, estado, mapa.flechas, mapa.caminos, mapa.puestos, anchoAproximado);
    assert.deepEqual({ pisados, sinPaso }, { pisados: 0, sinPaso: 0 }, donde);
    nadaSePisa(mapa);
    for (const a of [...pasos.map(p => p.a), ...Object.keys(estado.marcas)]) el(a, mapa);
  }
});

test('con comparar tampoco se pisa ni se pierde ninguna pieza, a los cuatro tamaños', () => {
  const vista = 'listado-por-paginas', { pasos, comparar } = grafo.vistas.find(v => v.id === vista)!;
  for (const [ancho, alto] of TAMANOS) for (const pasoActual of [null, ...pasos.keys()]) {
    const estado = estadoDeVista(grafo, vista, { ...comparando(vista), pasoActual }), mapa = poner(estado, ancho, alto), donde = `${ancho}×${alto}, paso ${pasoActual}`;
    const { pisados, sinPaso } = medirRotulos(arbol, mapa.cajas, mapa.camara, estado, mapa.flechas, mapa.caminos, mapa.puestos, anchoAproximado);
    assert.deepEqual({ pisados, sinPaso }, { pisados: 0, sinPaso: 0 }, donde);
    nadaSePisa(mapa);
    for (const a of [...pasos.map(p => p.a), ...Object.keys(estado.marcas)]) el(a, mapa);
    for (const id of comparar!.visibles) assert.equal(el(id, mapa).prioridad, 1, `${id}, ${donde}`);
    // Lo que puede no caber es el nombre de una carpeta abierta
    assert.deepEqual(mapa.perdidos.filter(r => !arbol.esCarpeta(r.id)), [], donde);
  }
});

test('la medida ve un rótulo encima de otro, de un botón, de la punta de un paso o de un nombre del suelo, y los que faltan', () => {
  const estado = estadoDeVista(grafo, 'listado-por-paginas', { marcas: { 'front/shared/ui/campo-edicion': 'A' } });
  const { cajas, camara, flechas, caminos, puestos } = rotular(arbol, orden, estado, 1012, 814);
  const con = (lista: readonly Rotulo[]) => medirRotulos(arbol, cajas, camara, estado, flechas, caminos, lista, anchoAproximado);
  /** Con el primero de los rótulos centrado en ese punto. */
  const movido = ([x, y]: readonly [number, number]) => {
    const [r, ...otros] = puestos, [ax, ay] = anclaDe(arbol, cajas, camara, r!.id);
    return con([{ ...r!, dx: x - ax - r!.w / 2, dy: y - ay - r!.h / 2 }, ...otros]);
  };
  assert.deepEqual([con(puestos).pisados, con(puestos).sinPaso], [0, 0]);
  const otro = rectDe(arbol, cajas, camara, puestos[1]!), boton = botonesFijos(arbol, cajas, camara, estado)[0]!;
  const paso = flechas.findIndex(f => f.papel === 'paso'), { x, y, w, h } = cajas.get('front')!;
  assert.ok(movido([otro.x + otro.w / 2, otro.y + otro.h / 2]).pisados > 0);
  assert.ok(movido([boton.x, boton.y]).pisados > 0);
  assert.ok(movido(proyectar(camara, ...caminos[paso]!.at(-1)!)).pisados > 0);
  const lejos = movido([-500, -500]), suelo = movido(proyectar(camara, x + Math.min(1, w), y + h - 0.3));
  assert.deepEqual([lejos.pisados, lejos.conGuia], [0, con(puestos.slice(1)).conGuia + 1]);
  assert.ok(suelo.nombres > lejos.nombres);
  assert.equal(con(puestos.map(r => ({ ...r, numero: '' }))).sinPaso, 9);
  assert.equal(con(puestos.map(r => ({ ...r, marca: '' }))).sinPaso, 1);
});

test('si hay sitio cerca, el rótulo no tapa el nombre de una carpeta escrito en el suelo', () => {
  // `a` queda delante del borde de `k`, y su rótulo iría justo encima del nombre
  const suelto = arbolDe(['k/b', 'a']), k = { s: 40, x: 300, y: 100 };
  const estado = { version: 'ahora', visibles: null, apagados: [], seleccionado: null, extra: [], pasos: [], rotulos: {}, marcas: {}, pasoActual: null, compacto: false } as const;
  const mapa: Cajas = new Map([['k', { x: 0, y: 0, w: 5, h: 4, figura: 'abierta' }], ['a', { x: 1.6, y: 5, w: 1, h: 1, figura: 'edificio' }]]);
  const nombres = (cajas: Cajas): boolean => {
    const { puestos } = ponerRotulos(suelto, cajas, k, estado, [], [], 600, 500, anchoAproximado), a = puestos.find(r => r.id === 'a')!;
    return pisa(rectDe(suelto, mapa, k, a), contornoDelNombre('k', mapa.get('k')!, k, anchoAproximado));
  };
  assert.ok(nombres(new Map([...mapa].filter(([id]) => id === 'a'))), 'sin la carpeta, caería ahí');
  assert.ok(!nombres(mapa));
});

// --- Las píldoras y la ficha ---

const sueltos = (a: Rect, b: Rect): boolean => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
const enSuSitio = (r: Rect, ancho: number, alto: number): boolean => r.x >= 0 && r.y >= 0 && r.x + r.w <= ancho && r.y + r.h <= alto;

test('las píldoras no pisan nada, están sobre su flecha y las del ratón no mueven las demás', () => {
  const [ancho, alto] = [1012, 814], { cerrado, carpetas } = casosDe(grafo);
  let puestas = 0;
  for (const { nombre, estado } of [cerrado, ...carpetas]) {
    const { cajas, flechas } = preparar(arbol, orden, estado), caminos = trazar(arbol, cajas, flechas), camara = encajar(arbol, cajas, 'todo', ancho, alto);
    const { puestos } = ponerRotulos(arbol, cajas, camara, estado, flechas, caminos, ancho, alto, anchoAproximado);
    const con = (n: number) => ponerPildoras(arbol, cajas, camara, estado, flechas.slice(0, n), caminos.slice(0, n), puestos, ancho, alto, anchoAproximado);
    const pildoras = con(flechas.length), rotulos = puestos.map(r => rectDe(arbol, cajas, camara, r)), botones = botonesFijos(arbol, cajas, camara, estado);
    puestas += pildoras.length;
    pildoras.forEach((p, k) => {
      assert.equal(p.texto, textoPildora(flechas[p.flecha]!));
      assert.ok(enSuSitio(p, ancho, alto), nombre);
      for (const otro of [...rotulos, ...pildoras.slice(k + 1)]) assert.ok(sueltos(p, otro), `${nombre}: ${p.texto}`);
      for (const b of botones) assert.ok(sueltos(p, { x: b.x - BOTON.radio, y: b.y - BOTON.radio, w: 2 * BOTON.radio, h: 2 * BOTON.radio }), nombre);
      const camino = caminos[p.flecha]!.map(([x, y]) => proyectar(camara, x, y)), x = p.x + p.w / 2, y = p.y + p.h / 2;
      assert.ok(camino.slice(1).some((b, i) => {
        const a = camino[i]!, largo = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return Math.abs(Math.hypot(x - a[0], y - a[1]) + Math.hypot(x - b[0], y - b[1]) - largo) < 0.01;
      }), `${nombre}: fuera de su flecha`);
    });
    const mitad = Math.floor(flechas.length / 2);
    assert.deepEqual(con(mitad), pildoras.filter(p => p.flecha < mitad));
  }
  assert.ok(puestas > 20, `solo ${puestas}`);
});

test('la ficha no se sale de la ventana ni tapa un rótulo con número ni los botones de su carpeta', () => {
  const estado = estadoDeVista(grafo, 'listado-por-paginas');
  for (const [ancho, alto] of [[1012, 814], [736, 532]] as const) {
    const { cajas, flechas } = preparar(arbol, orden, estado), caminos = trazar(arbol, cajas, flechas);
    const entero = encajar(arbol, cajas, 'todo', ancho, alto), cerca = { s: entero.s * 3, x: entero.x * 3 - ancho, y: entero.y * 3 - alto };
    for (const camara of [entero, cerca]) {
      const { puestos } = ponerRotulos(arbol, cajas, camara, estado, flechas, caminos, ancho, alto, anchoAproximado);
      for (const id of cajas.keys()) {
        const botones = botonesCon(arbol, cajas, camara, estado, id);
        const ficha = ponerFicha(arbol, cajas, camara, id, detalle(arbol, 'ahora', id), puestos, botones, [], ancho, alto, anchoAproximado);
        assert.ok(enSuSitio(ficha, ancho, alto), id);
        for (const r of puestos.filter(p => p.numero)) assert.ok(sueltos(ficha, rectDe(arbol, cajas, camara, r)), `${id} tapa el número de ${r.id}`);
        for (const { x, y, accion } of botones.filter(b => b.id === id)) assert.ok(sueltos(ficha, { x: x - 8, y: y - 8, w: 16, h: 16 }), `${id} tapa su botón de ${accion}`);
      }
    }
  }
  // Donde no cabe, sale igual, pegada a la esquina
  const { x, y } = ponerFicha(arbol, new Map([['front', { x: 0, y: 0, w: 2, h: 2, figura: 'cerrada' }]]), camara, 'front', ['front', 'x'], [], [], [], 20, 20, anchoAproximado);
  assert.deepEqual([x, y], [0, 0]);
});

test('en compacto, solo los rótulos del seleccionado y del paso actual, aunque estén en una carpeta cerrada, y ningún botón', () => {
  const ids = (campos: Partial<EstadoMapa>): Id[] => {
    const mapa = poner(estadoDeVista(grafo, 'listado-por-paginas', { compacto: true, ...campos }), 435, 301);
    assert.deepEqual([mapa.botones, mapa.perdidos], [[], []]);
    nadaSePisa(mapa);
    return mapa.puestos.map(r => r.id).sort();
  };
  const api = 'front/api/municipio', controlador = 'back/territorio/controller/MunicipioController';
  assert.deepEqual(ids({}), []);
  assert.deepEqual(ids({ seleccionado: api }), [api]);
  assert.deepEqual(ids({ pasoActual: 3 }), [controlador]);
  assert.deepEqual(ids({ seleccionado: api, pasoActual: 3, marcas: { [controlador]: 'A' } }), [controlador, api]);
  assert.deepEqual(ids({ seleccionado: controlador, pasoActual: 3 }), [controlador]);
  assert.deepEqual(ids({ abiertas: ['front'], seleccionado: api, pasoActual: 3 }), ['back', 'front/api']);
});

test('en compacto, el rótulo del seleccionado no tapa su propio edificio', () => {
  const dao = 'back/territorio/persistence/dao/impl/MunicipioDaoImpl';
  const { cajas, camara, puestos } = poner(estadoDeVista(grafo, 'listado-por-paginas', { compacto: true, seleccionado: dao, pasoActual: 4 }), 435, 301);
  const caja = cajas.get(dao)!, [x, y] = proyectar(camara, caja.x + 0.5, caja.y + 0.5, alturaDe(arbol.pieza(dao).lineas.mas + arbol.pieza(dao).lineas.menos) / 2);
  const r = rectDe(arbol, cajas, camara, puestos.find(p => p.id === dao)!);
  assert.ok(!(x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h), JSON.stringify(r));
});
