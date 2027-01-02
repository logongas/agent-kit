import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crearArbol, type Arbol, type Grafo, type Id } from '../../grafo/index.ts';
import { BORDE, CARA, COLOR, FIGURA, FLECHA, OPACIDAD, alturaDe } from '../ajustes.ts';
import { casosDe, estadoDeVista, lasQueTocan } from '../casos.ts';
import { dibujar } from '../dibujar.ts';
import { grosorEn } from '../flechas.ts';
import { encajar, proyectar } from '../iso.ts';
import { anchoAproximado, preparar, rotular } from '../medir.ts';
import { calcularOrden } from '../orden.ts';
import { ponerRotulos } from '../rotulos.ts';
import type { Boton, EstadoMapa } from '../tipos.ts';
import { trazar } from '../trazar.ts';
import { comparando, grafo, grafoDe, grafoDeVersiones } from './apoyo.ts';

const S = 40;

/** Solo figuras, flechas y botones, con 40 píxeles por unidad. */
function pintar(g: Grafo, cambios: Partial<EstadoMapa> = {}, vista: string | null = null, botones: Boton[] = []): string {
  const arbol = crearArbol(g), estado = estadoDeVista(g, vista, cambios);
  const { cajas, flechas } = preparar(arbol, calcularOrden(arbol), estado);
  const caminos = trazar(arbol, cajas, flechas), camara = { s: S, x: 0, y: 0 };
  return dibujar({ arbol, estado, cajas, flechas, caminos, camara, botones, rotulos: [], senalado: null, foco: null, ancho: 0, alto: 0, medir: anchoAproximado, quieta: true });
}
/** Como en la página: encajado en una ventana, con sus rótulos y la ficha de `senalado`. */
function pintarEntero(g: Grafo, cambios: Partial<EstadoMapa> = {}, vista: string | null = null, senalado: Id | null = null, [ancho, alto]: readonly [number, number] = [1012, 814]): string {
  const arbol = crearArbol(g), estado = estadoDeVista(g, vista, cambios);
  const { cajas, flechas } = preparar(arbol, calcularOrden(arbol), estado);
  const caminos = trazar(arbol, cajas, flechas), camara = encajar(arbol, cajas, estado.encuadre, ancho, alto);
  const rotulos = ponerRotulos(arbol, cajas, camara, estado, flechas, caminos, ancho, alto, anchoAproximado).puestos;
  return dibujar({ arbol, estado, cajas, flechas, caminos, camara, botones: [], rotulos, senalado, foco: null, ancho, alto, medir: anchoAproximado, quieta: true });
}
const rotulo = (svg: string, id: Id): string => svg.match(new RegExp(`<g data-rotulo="${id}".*?</g>`))?.[0] ?? assert.fail(`${id} no tiene rótulo`);
const pildoras = (svg: string): string[] => svg.match(/<g data-flecha.*?<\/g>/g) ?? [];
const textos = (svg: string): string[] => [...svg.matchAll(/<text[^>]*>([^<]*)</g)].map(m => m[1]!);
const atributo = (etiqueta: string, nombre: string): number => Number(etiqueta.match(new RegExp(` ${nombre}="([^"]*)"`))![1]);
const ids = (svg: string): Id[] => [...svg.matchAll(/data-id="([^"]*)"/g)].map(m => m[1]!);
const zonas = (svg: string): string[] => [...svg.matchAll(/data-flecha="([^"]*)"/g)].map(m => m[1]!.replaceAll('&quot;', '"'));
/** El `<g>` de un nodo: dentro no lleva otro. */
const figura = (svg: string, id: Id): string => svg.match(new RegExp(`<g data-id="${id}".*?</g>`))?.[0] ?? assert.fail(`No está ${id}`);
/** Las tres caras: la de la izquierda, la de la derecha y la de arriba, con sus cuatro esquinas. */
const caras = (g: string): number[][][] => [...g.matchAll(/points="([^"]*)"/g)].map(m => m[1]!.split(' ').map(p => p.split(',').map(Number)));
/** Las líneas de las flechas, sin repetir las de encima. */
const lineas = (svg: string): string[] => svg.slice(svg.indexOf('</defs>'), svg.indexOf('<g data-puntas')).match(/<path [^>]*>/g) ?? [];
/** Las puntas que se repiten sobre los nombres del suelo. */
const puntas = (svg: string): string[] => svg.match(/<g data-puntas.*?<\/g>/)?.[0].match(/<path /g) ?? [];

/** El alto, en unidades, del borde izquierdo de la cara de delante. */
const canto = (g: string): number => { const [izquierda] = caras(g); return (izquierda![3]![1]! - izquierda![0]![1]!) / S; };
const casi = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 0.01, `${a}, y se esperaba ${b}`);

const todas = [{ de: null, a: null }];
const abiertas = grafo.nodos.filter(n => n.clase === 'carpeta').map(n => n.id);

test('la altura de una pieza sale de sus líneas, y la de una carpeta es siempre la misma', () => {
  const g = grafoDe(['a', 'b', 'c', 'k/d']);
  const lineasDe: Record<Id, [number, number]> = { a: [0, 0], b: [7, 3], c: [8381, 0] };
  for (const n of g.nodos) if (n.clase === 'fichero' && lineasDe[n.id]) { const [mas, menos] = lineasDe[n.id]!; n.lineas = { mas, menos }; }
  const svg = pintar(g);
  casi(canto(figura(svg, 'a')), alturaDe(0));
  casi(canto(figura(svg, 'b')), alturaDe(10));
  casi(canto(figura(svg, 'c')), alturaDe(8381));
  casi(canto(figura(svg, 'k')), FIGURA.carpeta);
  casi(canto(figura(pintar(g, { abiertas: [] }), 'k')), FIGURA.carpeta);
});

test('en el ejemplo, un fichero sin cambios mide el triple que una carpeta, y ninguno es más alto que el que más cambia', () => {
  const svg = pintar(grafo, { abiertas }), piezas = grafo.nodos.filter(n => n.clase === 'fichero');
  const altura = (id: Id): number => canto(figura(svg, id)), lineas = (n: typeof piezas[number]): number => n.lineas.mas + n.lineas.menos;
  casi(altura(piezas.find(n => n.estado === 'igual')!.id) / altura('front'), 3);
  const masCambia = piezas.reduce((a, b) => lineas(b) > lineas(a) ? b : a).id;
  assert.equal(masCambia, 'back/db/V4__territorio');
  for (const { id } of piezas) assert.ok(altura(id) <= altura(masCambia), id);
});

test('ningún color del mapa es el de un estado', () => {
  const deEstado = grafo.estados.map(e => e.color);
  assert.equal(deEstado.length, 5);
  assert.deepEqual(Object.values(COLOR).flat().filter(c => deEstado.includes(c)), []);
});

test('las tres caras comparten la esquina de delante, y la de arriba lleva el color entero', () => {
  const g = grafoDe(['k/a']), svg = pintar(g);
  for (const id of ['k', 'k/a']) {
    const [izquierda, derecha, arriba] = caras(figura(svg, id));
    assert.deepEqual(izquierda![1], arriba![2]);
    assert.deepEqual(derecha![1], arriba![2]);
    assert.ok(arriba![3]![0]! < arriba![2]![0]! && arriba![2]![0]! < arriba![1]![0]!, 'izquierda, delante, derecha');
    assert.ok(izquierda![2]![1]! > izquierda![1]![1]!, 'los lados van hacia abajo');
  }
  const colores = [...figura(svg, 'k/a').matchAll(/fill="([^"]*)"/g)].map(m => m[1]);
  assert.deepEqual(colores, ['#c27916', '#89550f', g.estados.find(e => e.id === 'nuevo')!.color]);
});

test('la cara de arriba de una carpeta está en el suelo, abierta o cerrada, y su canto cuelga', () => {
  const g = grafoDe(['k/a']), arbol = crearArbol(g), camara = { s: S, x: 0, y: 0 };
  for (const abiertas of [['k'], []]) {
    const c = preparar(arbol, calcularOrden(arbol), estadoDeVista(g, null, { abiertas })).cajas.get('k')!;
    const arriba = caras(figura(pintar(g, { abiertas }), 'k'))[2]!;
    const [x, y] = proyectar(camara, c.x + c.w, c.y + c.h);
    casi(arriba[2]![0]! / S, x / S);
    casi(arriba[2]![1]! / S, y / S);
  }
});

test('al abrir se ven las raíces y no hay ninguna flecha', () => {
  const svg = pintar(grafo);
  assert.ok(ids(svg).includes('front') && ids(svg).includes('back'));
  assert.deepEqual(zonas(svg), []);
  assert.ok(!svg.includes('<path'));
});

test('todo texto del grafo sale escapado, también en los atributos', () => {
  const malo = 'x<b> "y" & \'z\'', svg = pintar(grafoDe([`${malo}/a`, `${malo}/b`], [[`${malo}/a`, `${malo}/b`]]), { flechas: todas });
  assert.ok(!svg.includes('<b>') && !svg.includes('"y"') && !/&(?!amp;|lt;|gt;|quot;|#39;)/.test(svg));
  assert.ok(svg.includes('>x&lt;b&gt; &quot;y&quot; &amp; &#39;z&#39;</text>'), 'el nombre en el suelo');
  assert.ok(svg.includes('data-id="x&lt;b&gt; &quot;y&quot; &amp; &#39;z&#39;/a"'));
  assert.equal(zonas(svg).length, 1);
});

test('una carpeta cerrada no pinta lo de dentro ni escribe su nombre en el suelo', () => {
  const g = grafoDe(['k/a', 'k/j/b', 'c']);
  assert.deepEqual(ids(pintar(g, { abiertas: [] })).sort(), ['c', 'k']);
  assert.ok(!pintar(g, { abiertas: [] }).includes('<text'));
  assert.deepEqual(ids(pintar(g, { abiertas: ['k'] })).sort(), ['c', 'k', 'k/a', 'k/j']);
  assert.ok(pintar(g, { abiertas: ['k'], rotulos: { k: 'Otro nombre' } }).includes('>Otro nombre</text>'));
});

test('de atrás adelante: carpetas abiertas por profundidad, cerradas, flechas, nombres, puntas, edificios por x + y, y las flechas otra vez', () => {
  const arbol: Arbol = crearArbol(grafo), sin = abiertas.filter(id => id !== 'front/api');
  const estado = { abiertas: sin, flechas: lasQueTocan('front/api') }, svg = pintar(grafo, estado);
  const { cajas } = preparar(arbol, calcularOrden(arbol), estadoDeVista(grafo, null, estado));
  const orden = ids(svg), clase = { abierta: 0, cerrada: 1, edificio: 2 };
  assert.deepEqual(orden.toSorted(), [...cajas.keys()].toSorted(), 'están todos, una vez');
  orden.slice(1).forEach((id, k) => {
    const a = cajas.get(orden[k]!)!, b = cajas.get(id)!;
    assert.ok(clase[a.figura] <= clase[b.figura], id);
    if (b.figura === 'edificio' && a.figura === 'edificio') assert.ok(a.x + a.y <= b.x + b.y, id);
    if (b.figura === 'abierta') assert.ok(arbol.ruta(orden[k]!).length <= arbol.ruta(id).length, id);
  });
  const sitios = [
    svg.indexOf('data-id="front/api"'), svg.indexOf('marker-end'), svg.indexOf('<text'), svg.indexOf('data-puntas'), svg.indexOf('data-flecha'),
    svg.indexOf(`data-id="${orden.find(id => cajas.get(id)!.figura === 'edificio')}"`), svg.lastIndexOf('data-id'), svg.lastIndexOf('marker-end'),
  ];
  assert.deepEqual(sitios, sitios.toSorted((a, b) => a - b));
});

test('cada flecha sale debajo, encima muy tenue y con su zona para pulsarla', () => {
  const svg = pintar(grafoDe(['a', 'b'], [['a', 'b']]), { flechas: todas });
  assert.deepEqual(zonas(svg).map(z => JSON.parse(z)), [['a', 'b']]);
  assert.equal(svg.match(/marker-end/g)!.length, 3, 'debajo, su punta sobre los nombres y encima');
  assert.match(svg, new RegExp(`<path data-flecha[^>]*stroke="transparent" stroke-width="${FLECHA.zona}" pointer-events="stroke"`));
  assert.ok(svg.includes(`<g pointer-events="none" opacity="${OPACIDAD.encima}"><path`));
});

test('las puntas se repiten sobre los nombres del suelo: una por flecha, dos en un ciclo y ninguna en un paso atenuado', () => {
  assert.equal(puntas(pintar(grafoDe(['a', 'b', 'c'], [['a', 'b'], ['b', 'c']]), { flechas: todas })).length, 2);
  assert.equal(puntas(pintar(grafoDe(['a', 'b'], [['a', 'b'], ['b', 'a']]), { flechas: todas })).length, 2);
  const g = grafoDe(['a', 'b', 'c'], [['b', 'c']]), pasos = [{ de: 'a', a: 'b' }];
  assert.equal(puntas(pintar(g, { pasos })).length, 1);
  assert.equal(puntas(pintar(g, { pasos, flechas: todas })).length, 1, 'solo la de la relación');
});

test('el color, el grosor y los trazos de cada clase de flecha', () => {
  const g = grafoDe(['a', 'b', 'c'], [['a', 'b'], ['b', 'c', { clase: 'http', detalle: ['GET /c'] }]]);
  const unica = (cambios: Partial<EstadoMapa>, de = g): string => { const l = lineas(pintar(de, cambios)); assert.equal(l.length, 1); return l[0]!; };
  const es = (linea: string, color: string, grosor: number): void => assert.ok(linea.includes(`stroke="${color}" stroke-width="${grosor.toFixed(1)}"`), linea);
  const ab = [{ de: ['a'], a: ['b'] }], bc = [{ de: ['b'], a: ['c'] }], paso = [{ de: 'a', a: 'b' }];

  es(unica({ flechas: ab }), COLOR.flecha, FLECHA.fina);
  es(unica({ flechas: ab, seleccionado: 'b' }), COLOR.elegida, FLECHA.fina);
  es(unica({ flechas: bc, seleccionado: 'b' }), COLOR.http, FLECHA.fina);
  es(unica({ extra: [{ de: 'a', a: 'b', papel: 'comparar' }], seleccionado: 'a' }), COLOR.comparar, FLECHA.fina);
  es(unica({ extra: [{ de: 'a', a: 'b', papel: 'acompaña' }] }), COLOR.flecha, FLECHA.fina);
  es(unica({ pasos: paso }), COLOR.paso, 4);
  es(unica({ pasos: paso, pasoActual: 0 }), COLOR.actual, 6);
  const vuelta = [{ ...paso[0]!, vuelta: true }];
  es(unica({ pasos: vuelta }), COLOR.paso, 1.8);
  es(unica({ pasos: vuelta, pasoActual: 0 }), COLOR.actual, 1.8 * FLECHA.actual);
  assert.ok(!unica({ pasos: vuelta }).includes('stroke-dasharray'), 'a trazos van las que pasan por algo escondido');

  const ciclo = unica({ flechas: ab }, grafoDe(['a', 'b'], [['a', 'b'], ['b', 'a']]));
  es(ciclo, COLOR.ciclo, FLECHA.fina);
  const conHttp = grafoDe(['a', 'b'], [['a', 'b', { clase: 'http', detalle: ['GET /b'] }], ['b', 'a']]);
  es(unica({ flechas: ab, seleccionado: 'a' }, conHttp), COLOR.ciclo, FLECHA.fina);
  assert.ok(ciclo.includes('marker-start') && !unica({ flechas: ab }).includes('marker-start'));

  assert.ok(!unica({ flechas: ab }).includes('stroke-dasharray'));
  assert.ok(unica({ visibles: ['a', 'c'], flechas: todas }).includes(`stroke-dasharray="${FLECHA.trazos}"`), 'pasa por b, que está escondida');

  const muchas = grafoDe(['j/a', 'j/b', 'k/a', 'k/b'], ['a', 'b'].flatMap(x => ['a', 'b'].map(y => [`j/${x}`, `k/${y}`] as const)));
  es(unica({ abiertas: [], flechas: todas }, muchas), COLOR.flecha, FLECHA.fina + 2 * FLECHA.porDoble);
});

test('los pasos se atenúan solo si además se pinta alguna relación', () => {
  const g = grafoDe(['a', 'b', 'c'], [['b', 'c']]), pasos = [{ de: 'a', a: 'b' }], tenue = `opacity="${OPACIDAD.pasos}"`;
  const con = (flechas: EstadoMapa['flechas']): string[] => lineas(pintar(g, { pasos, flechas }));
  assert.deepEqual(con(todas).map(l => l.includes(tenue)), [true, false]);
  assert.deepEqual(con([{ de: ['a'], a: null }]).map(l => l.includes(tenue)), [false], 'ese grupo no pinta ninguna');
});

test('lo apagado se atenúa sin cambiar de color; una carpeta cerrada, si lo está todo lo que se ve de ella', () => {
  const g = grafoDe(['a', 'k/b', 'k/c']);
  const opacidad = (id: Id, cambios: Partial<EstadoMapa>): number => Number(figura(pintar(g, cambios), id).match(/ opacity="([^"]*)"/)![1]);
  assert.equal(opacidad('a', { apagados: ['a'] }), OPACIDAD.pieza);
  assert.equal(opacidad('a', { apagados: ['k'] }), 1);
  assert.equal(opacidad('k', { abiertas: [], apagados: ['k/b', 'k/c'] }), OPACIDAD.carpeta);
  assert.equal(opacidad('k', { abiertas: [], apagados: ['k/b'] }), 1);
  assert.equal(opacidad('k', { abiertas: [], apagados: ['k/b'], visibles: ['k/b'] }), OPACIDAD.carpeta);
  const color = (svg: string) => figura(svg, 'a').match(/fill="[^"]*"/g);
  assert.deepEqual(color(pintar(g, { apagados: ['a'] })), color(pintar(g)));
});

test('lo de `resaltado` se enciende aunque esté apagado; si está dentro de una carpeta cerrada, ella; el seleccionado conserva su contorno', () => {
  const g = grafoDe(['a', 'b', 'k/c']), con = (ids: Id[], cambios: Partial<EstadoMapa> = {}) => pintar(g, { resaltado: { ids, flechas: [] }, ...cambios });
  const encendidos = (svg: string): Id[] => ids(svg).filter(id => figura(svg, id).includes(`stroke="${COLOR.encendido}"`));
  assert.deepEqual(encendidos(pintar(g)), []);
  assert.deepEqual(encendidos(con(['a', 'k/c'], { abiertas: [] })).sort(), ['a', 'k']);
  assert.deepEqual(encendidos(con(['a'], { seleccionado: 'a' })), []);
  const svg = con(['a'], { apagados: ['a', 'b'] });
  assert.match(figura(svg, 'a'), / opacity="1"/);
  assert.ok(figura(svg, 'b').includes(` opacity="${OPACIDAD.pieza}"`));
});

test('solo el seleccionado lleva contorno blanco; si está dentro de una carpeta cerrada, ella', () => {
  const g = grafoDe(['a', 'k/b']), blanco = `stroke="${COLOR.elegido}"`;
  const con = (cambios: Partial<EstadoMapa>): Id[] => { const svg = pintar(g, cambios); return ids(svg).filter(id => figura(svg, id).includes(blanco)); };
  assert.deepEqual(con({}), []);
  assert.deepEqual(con({ seleccionado: 'k/b' }), ['k/b']);
  assert.deepEqual(con({ seleccionado: 'k' }), ['k']);
  assert.deepEqual(con({ seleccionado: 'k/b', abiertas: [] }), ['k']);
  assert.deepEqual(con({ seleccionado: 'no-existe' }), []);
});

// --- Comparar y los pasos de vuelta ---

const arriba = (svg: string, id: Id): string => [...figura(svg, id).matchAll(/fill="([^"]*)"/g)].at(-1)![1]!;
const fondo = (svg: string, id: Id): string => rotulo(svg, id).match(/<rect [^>]*fill="([^"]*)"/)![1]!;

test('al comparar, el otro camino sale en gris, con sus piezas y sus rótulos; las demás piezas y los 9 pasos siguen igual', () => {
  const vista = 'listado-por-paginas', { comparar } = grafo.vistas.find(v => v.id === vista)!;
  const sin = pintarEntero(grafo, {}, vista), con = pintarEntero(grafo, comparando(vista), vista);
  const grises = ids(con).filter(id => arriba(con, id) === COLOR.comparar);
  assert.deepEqual(grises.sort(), comparar!.visibles.toSorted());
  for (const id of grises) assert.equal(fondo(con, id), COLOR.comparar, id);
  const comunes = ids(sin).filter(id => figura(sin, id).includes('<polygon') && !grises.includes(id));
  for (const id of comunes) assert.equal(arriba(con, id), arriba(sin, id), id);

  const deColor = (svg: string, color: string): string[] => lineas(svg).filter(l => l.includes(`stroke="${color}"`)).map(l => l.replace(/ d="[^"]*"/, ''));
  assert.deepEqual([deColor(sin, COLOR.comparar).length, deColor(con, COLOR.comparar).length], [0, comparar!.flechas.length]);
  // El primer paso no tiene flecha, solo número
  assert.equal(deColor(con, COLOR.paso).length, 8);
  assert.deepEqual(deColor(con, COLOR.paso), deColor(sin, COLOR.paso));
  const numeros = (svg: string) => [...svg.matchAll(/<g data-rotulo="([^"]*)" data-paso="(\d+)"/g)].map(m => [Number(m[2]), m[1]]).sort();
  assert.equal(numeros(con).length, 9);
  assert.deepEqual(numeros(con), numeros(sin));
});

test('una pieza que está en los dos caminos conserva su color, también si es el origen de un paso o si la flecha solo acompaña', () => {
  const g = grafoDe(['a', 'b', 'c', 'd']), suyo = g.estados.find(e => e.id === 'nuevo')!.color;
  const colores = (cambios: Partial<EstadoMapa>) => { const svg = pintar(g, cambios); return ['a', 'b', 'c', 'd'].map(id => arriba(svg, id) === COLOR.comparar ? 'gris' : arriba(svg, id) === suyo ? 'suyo' : '?'); };
  const extra = [{ de: 'a', a: 'c', papel: 'comparar' }, { de: 'c', a: 'b', papel: 'comparar' }] as const;
  assert.deepEqual(colores({ extra, pasos: [{ de: 'a', a: 'b' }] }), ['suyo', 'suyo', 'gris', 'suyo']);
  assert.deepEqual(colores({ extra }), ['gris', 'gris', 'gris', 'suyo']);
  assert.deepEqual(colores({ extra: [{ de: 'a', a: 'd', papel: 'acompaña' }] }), ['suyo', 'suyo', 'suyo', 'suyo']);
});

test('en «Padre e hijos», el paso 4 es de vuelta: a trazo fino y con su número; con `pasoActual`, solo cambia el suyo', () => {
  const grosores = (pasoActual: number | null) => lineas(pintar(grafo, { pasoActual }, 'padre-e-hijos'))
    .filter(l => l.includes(`stroke="${COLOR.paso}"`) || l.includes(`stroke="${COLOR.actual}"`)).map(l => atributo(l, 'stroke-width'));
  const { paso, vuelta, actual } = FLECHA;
  assert.deepEqual(grosores(null), [paso, paso, paso, vuelta]);
  assert.deepEqual(grosores(1), [paso, paso * actual, paso, vuelta]);
  assert.deepEqual(grosores(3), [paso, paso, paso, Number((vuelta * actual).toFixed(1))]);
  assert.ok(textos(rotulo(pintarEntero(grafo, {}, 'padre-e-hijos'), 'front/features/territorio/provincia/provincia-detalle')).includes('4'));
});

// --- Antes y Después ---

const contornos = (svg: string): Id[] => [...svg.matchAll(/<polygon data-contorno="([^"]*)"/g)].map(m => m[1]!);

test('solo se pinta lo que existe en la versión; en «Antes», lo demás es un contorno, solo el de más afuera', () => {
  const g = grafoDeVersiones(), todo = { abiertas: ['k', 'k/reciente', 'k/reciente/j', 'k/vieja', 'otra'] };
  const ahora = pintar(g, todo), antes = pintar(g, { ...todo, version: 'antes' });
  assert.deepEqual(ids(ahora).sort(), ['k', 'k/cambiada', 'k/igual', 'k/nueva', 'k/receta', 'k/reciente', 'k/reciente/a', 'k/reciente/j', 'k/reciente/j/b', 'otra', 'otra/igual']);
  assert.deepEqual(ids(antes).sort(), ['k', 'k/borrada', 'k/cambiada', 'k/igual', 'k/vieja', 'k/vieja/a', 'otra', 'otra/borrada', 'otra/igual']);
  assert.deepEqual([contornos(ahora), contornos(antes).sort()], [[], ['k/nueva', 'k/receta', 'k/reciente']], 'lo borrado deja el hueco vacío');
  assert.deepEqual(contornos(pintar(g, { version: 'antes' })).sort(), ['k/nueva', 'k/receta', 'k/reciente'], 'igual con ella cerrada');
  assert.deepEqual(contornos(pintar(g, { version: 'antes', visibles: ['k/igual', 'k/nueva'] })), ['k/nueva'], 'lo escondido no deja contorno');
});

test('un contorno va a trazos en el suelo, debajo de los edificios, sin eventos, sin texto y fuera del teclado; su opacidad a 0 lo quita', () => {
  const g = grafoDeVersiones(), arbol = crearArbol(g), svg = pintar(g, { version: 'antes', flechas: todas });
  const suyo = svg.match(/<polygon data-contorno="k\/reciente"[^>]*>/)![0], c = preparar(arbol, calcularOrden(arbol), estadoDeVista(g, null)).cajas.get('k/reciente')!;
  assert.ok(suyo.includes(`stroke-dasharray="${CARA.trazos}"`) && suyo.includes('fill="none"') && suyo.includes('pointer-events="none"'));
  assert.doesNotMatch(suyo, /data-id|role|aria-| id=/);
  const esquina = proyectar({ s: S, x: 0, y: 0 }, c.x + c.w, c.y + c.h).map(n => n.toFixed(1)).join(',');
  assert.equal(suyo.match(/points="([^"]*)"/)![1]!.split(' ')[2], esquina);
  assert.ok(svg.lastIndexOf('data-contorno') < svg.indexOf('marker-end') && svg.indexOf('data-contorno') > svg.indexOf('data-id="otra"'));
  const { contorno } = OPACIDAD;
  try {
    OPACIDAD.contorno = 0;
    assert.deepEqual(contornos(pintar(g, { version: 'antes' })), []);
  } finally { OPACIDAD.contorno = contorno; }
});

test('las flechas son las de la versión; la de un paso cuyo destino no existe sigue, atenuada', () => {
  const g = grafoDeVersiones(), con = (version: EstadoMapa['version']) => zonas(pintar(g, { version, flechas: todas })).map(z => JSON.parse(z)[0]).sort();
  assert.deepEqual([con('ahora'), con('antes')], [['k/cambiada', 'k/nueva'], ['k/borrada', 'k/cambiada']]);
  const pasos = [{ de: 'k/igual', a: 'k/cambiada' }, { de: 'k/cambiada', a: 'k/nueva' }], tenue = `opacity="${OPACIDAD.pasos}"`;
  const atenuadas = (version: EstadoMapa['version']) => lineas(pintar(g, { version, pasos })).map(l => l.includes(tenue));
  assert.deepEqual([atenuadas('ahora'), atenuadas('antes')], [[false, false], [false, true]]);
});

test('en el ejemplo, en «Antes» hay 84 edificios con todo abierto, y ni las cajas ni la cámara cambian', () => {
  const arbol = crearArbol(grafo), orden = calcularOrden(arbol);
  const edificios = ids(pintar(grafo, { version: 'antes', abiertas })).filter(id => !arbol.esCarpeta(id));
  assert.equal(edificios.length, 84);
  for (const estado of [estadoDeVista(grafo, null, { abiertas }), ...casosDe(grafo).vistas.map(v => v.estado)]) {
    const de = (version: EstadoMapa['version']) => { const { cajas, camara } = rotular(arbol, orden, { ...estado, version }, 1012, 814); return { cajas, camara }; };
    assert.deepEqual(de('antes'), de('ahora'));
    // Lo que está en las dos versiones se pinta igual
    const [antes, ahora] = (['antes', 'ahora'] as const).map(version => pintar(grafo, { ...estado, version }));
    for (const id of ids(antes!)) if (ids(ahora!).includes(id)) assert.deepEqual(caras(figura(antes!, id)), caras(figura(ahora!, id)), id);
  }
});

test('en «Antes», el rótulo de un paso que aún no existía se atenúa y cuelga de su hueco; los demás no', () => {
  const tenue = ` opacity="${OPACIDAD.rotulo}"`, listado = pintarEntero(grafo, { version: 'antes' }, 'listado-por-paginas');
  const conNumero = [...listado.matchAll(/<g data-rotulo="[^"]*" data-paso=.*?<\/g>/g)].map(m => m[0]);
  assert.equal(conNumero.length, 9);
  assert.ok(conNumero.every(r => r.includes(tenue)), 'ninguna de sus piezas existía');
  const svg = pintarEntero(grafoDeVersiones(), { version: 'antes', pasos: [{ de: null, a: 'k/nueva' }, { de: null, a: 'k/igual' }] });
  assert.deepEqual(['k/nueva', 'k/igual'].map(id => rotulo(svg, id).includes(tenue)), [true, false]);
  assert.doesNotMatch(listado + svg, /NaN|undefined/);
});

test('en los casos del ejemplo no sale ningún número roto ni falta ninguna flecha', () => {
  const { cerrado, vistas, carpetas } = casosDe(grafo), arbol = crearArbol(grafo), orden = calcularOrden(arbol);
  for (const { nombre, estado } of [cerrado, ...vistas, ...carpetas]) {
    const svg = pintar(grafo, estado);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/, nombre);
    assert.equal(zonas(svg).length, preparar(arbol, orden, estado).flechas.length, nombre);
  }
});

test('los botones van encima de todo, con su acción y su carpeta escapada', () => {
  const svg = pintar(grafoDe(['a', 'b'], [['a', 'b']]), { flechas: todas }, null, [{ id: 'x"y', accion: 'abrir', x: 12, y: 34 }]);
  assert.ok(svg.indexOf('data-accion') > svg.lastIndexOf('marker-end'));
  assert.ok(svg.includes('<g data-accion="abrir" data-carpeta="x&quot;y" transform="translate(12.0 34.0)"'));
});

// --- Los rótulos, las píldoras y la ficha ---

test('una flecha que junta 16 peticiones dice «HTTP 16»; una que junta varias relaciones, cuántas; una sola, nada', () => {
  const peticiones = (n: number, k: number): string[] => Array.from({ length: n }, (_, i) => `GET /${k}/${i}`);
  const g = grafoDe(['j/a', 'j/b', 'k/a'], [
    ['j/a', 'k/a', { clase: 'http', detalle: peticiones(10, 1) }], ['j/b', 'k/a', { clase: 'http', detalle: peticiones(6, 2) }],
  ]);
  const con = (de: Grafo, cambios: Partial<EstadoMapa> = {}): string[] => pildoras(pintarEntero(de, { abiertas: [], flechas: todas, ...cambios })).flatMap(textos);
  assert.deepEqual(con(g), ['HTTP 16']);
  const usa = grafoDe(['j/a', 'j/b', 'k/a'], [['j/a', 'k/a'], ['j/b', 'k/a']]);
  assert.deepEqual(con(usa), ['2']);
  assert.deepEqual(con(usa, { abiertas: ['j', 'k'] }), []);
  assert.deepEqual(con(usa, { flechas: [], pasos: [{ de: 'j/a', a: 'k/a' }, { de: 'j/b', a: 'k/a' }] }), [], 'un paso no la lleva');
  assert.match(pildoras(pintarEntero(g, { abiertas: [], flechas: todas }))[0]!, /data-flecha="\[&quot;j&quot;,&quot;k&quot;\]"/);
});

test('el borde del rótulo dice el estado, y el fondo es su color', () => {
  const g = grafoDe(['nuevo', 'cambiado', 'receta', 'igual', 'borrado', 'k/a']);
  for (const n of g.nodos) if (n.clase === 'fichero' && n.id !== 'k/a') n.estado = n.id as typeof n.estado;
  const svg = pintarEntero(g, { abiertas: [] });
  const bordes = g.estados.map(({ id, color }) => {
    assert.ok(rotulo(svg, id).includes(`fill="${color}"`), id);
    const borde = rotulo(svg, id).match(/<rect [^>]*stroke=[^>]*>/)?.[0];
    return [id, borde && [atributo(borde, 'stroke-width'), borde.match(/dasharray="([^"]*)"/)?.[1] ?? null]];
  });
  assert.deepEqual(Object.fromEntries(bordes), {
    nuevo: [BORDE.nuevo.grosor, null], cambiado: [BORDE.cambiado.grosor, null],
    receta: [BORDE.receta.grosor, BORDE.receta.trazos], borrado: [BORDE.borrado.grosor, BORDE.borrado.trazos], igual: undefined,
  });
  assert.ok(BORDE.nuevo.grosor > BORDE.cambiado.grosor && BORDE.receta.trazos !== BORDE.borrado.trazos);
  assert.ok(!rotulo(svg, 'k').includes('stroke='), 'una carpeta no tiene estado');
  // Oscura sobre el naranja y clara sobre el azul apagado
  assert.ok(rotulo(svg, 'nuevo').includes(`fill="${COLOR.oscuro}">nuevo<`) && rotulo(svg, 'igual').includes(`fill="${COLOR.claro}">igual<`));
});

test('el número va dentro de su rótulo, a la izquierda del nombre y en blanco sobre su color', () => {
  const svg = pintarEntero(grafo, {}, 'listado-por-paginas');
  const conNumero = [...svg.matchAll(/<g data-rotulo="[^"]*" data-paso=.*?<\/g>/g)].map(m => m[0]);
  assert.equal(conNumero.length, 9);
  for (const r of conNumero) {
    const [todo, ...otros] = r.match(/<rect [^>]*>/g)!, numero = otros.find(o => o.includes(`fill="${COLOR.numero}"`))!;
    const lados = (c: string): number[] => [atributo(c, 'x'), atributo(c, 'y'), atributo(c, 'x') + atributo(c, 'width'), atributo(c, 'y') + atributo(c, 'height')];
    const [x, y, X, Y] = lados(todo!) as [number, number, number, number], [nx, ny, nX, nY] = lados(numero) as [number, number, number, number];
    assert.ok(nx >= x && ny >= y && nX <= X && nY <= Y, r);
    const [suTexto, nombre] = r.match(/<text [^>]*>/g)!;
    assert.ok(suTexto!.includes(`fill="${COLOR.letraDelNumero}"`) && atributo(suTexto!, 'x') > nx && atributo(suTexto!, 'x') < nX && atributo(nombre!, 'x') > nX, r);
  }
});

test('un rótulo con varios pasos lleva el primero o, si el actual es uno de ellos, el siguiente', () => {
  const { abiertas } = estadoDeVista(grafo, 'listado-por-paginas'), cerrado = { abiertas: abiertas.filter(id => !id.startsWith('back')) };
  const paso = (pasoActual: number | null): number => atributo(rotulo(pintarEntero(grafo, { ...cerrado, pasoActual }, 'listado-por-paginas'), 'back'), 'data-paso');
  assert.ok(textos(rotulo(pintarEntero(grafo, cerrado, 'listado-por-paginas'), 'back')).includes('3–8'));
  assert.deepEqual([null, 0, 2, 3, 7].map(paso), [2, 2, 3, 4, 2]);
  assert.ok(!rotulo(pintarEntero(grafo), 'back/territorio').includes('data-paso'));
});

test('un rótulo separado de su pieza lleva una línea hasta ella, y el de una apagada se atenúa', () => {
  const svg = pintarEntero(grafo, {}, 'pantalla-municipios'), guias = [...svg.matchAll(/data-guia="([^"]*)"/g)].map(m => m[1]!);
  const todos = svg.match(/data-rotulo=/g)!.length;
  assert.ok(guias.length > 0 && guias.length < todos);
  for (const id of guias) rotulo(svg, id);
  const solo = (apagados: Id[]): string => rotulo(pintarEntero(grafoDe(['a']), { apagados }), 'a');
  assert.ok(solo(['a']).includes(`opacity="${OPACIDAD.rotulo}"`) && !solo([]).includes('opacity'));
});

test('una carpeta abierta con rótulo no repite su nombre en el suelo', () => {
  const g = grafoDe(['carpeta/a', 'carpeta/b']), veces = (svg: string): number => textos(svg).filter(t => t === 'carpeta').length;
  assert.deepEqual([veces(pintarEntero(g)), veces(pintarEntero(g, { marcas: { carpeta: 'A' } }))], [1, 1]);
  assert.ok(textos(rotulo(pintarEntero(g, { marcas: { carpeta: 'A' } }), 'carpeta')).includes('A'));
});

test('la ficha va encima de todo, sin eventos; si la pieza está en una carpeta cerrada, es la de la carpeta', () => {
  const de = (id: Id | null, cambios: Partial<EstadoMapa> = {}): string => pintarEntero(grafo, cambios, 'listado-por-paginas', id);
  const listado = 'front/features/territorio/municipio/municipio-listado', svg = de(listado), ficha = svg.slice(svg.indexOf('<g data-ficha'));
  assert.deepEqual(textos(ficha), ['municipio-listado', 'Nuevo · +87 −0']);
  assert.match(ficha, /^<g data-ficha="[^"]*" pointer-events="none">/);
  assert.equal(ficha.indexOf('</g>'), ficha.length - '</g>'.length, 'es lo último');
  assert.ok(!de(null).includes('data-ficha'));
  assert.ok(!de('front/app.routes').includes('data-ficha'), 'no se ve en esta vista');
  assert.match(de('back/territorio/usecase/MunicipioUseCase', { abiertas: ['front', 'back'] }), /data-ficha="back\/territorio".*>45 de 45 cambiadas</);
});

test('los rótulos, las píldoras y la ficha escapan el texto', () => {
  const g = grafoDe(['<i>/a', '<i>/b', 'c'], [['<i>/a', 'c'], ['<i>/b', 'c']]);
  const svg = pintarEntero(g, { abiertas: [], flechas: todas, pasos: [{ de: null, a: 'c' }], rotulos: { c: '"<u>"' }, marcas: { c: '<s>' } }, null, '<i>/a');
  assert.ok(!/<[ius]>/.test(svg));
  for (const t of ['&lt;i&gt;', '&quot;&lt;u&gt;&quot;', '&lt;s&gt;']) assert.ok(textos(svg).includes(t), t);
  assert.ok(svg.includes('data-rotulo="&lt;i&gt;"') && svg.includes('data-ficha="&lt;i&gt;"') && pildoras(svg).length === 1);
});

test('mientras se anima solo salen las figuras, las mismas', () => {
  const arbol = crearArbol(grafo), estado = estadoDeVista(grafo, 'listado-por-paginas', { flechas: todas }), ancho = 1012, alto = 814;
  const { cajas, flechas } = preparar(arbol, calcularOrden(arbol), estado), caminos = trazar(arbol, cajas, flechas);
  const camara = encajar(arbol, cajas, estado.encuadre, ancho, alto);
  const rotulos = ponerRotulos(arbol, cajas, camara, estado, flechas, caminos, ancho, alto, anchoAproximado).puestos;
  const escena = { arbol, estado, cajas, flechas, caminos, camara, botones: [], rotulos, senalado: 'back', foco: null, ancho, alto, medir: anchoAproximado };
  const quieta = dibujar({ ...escena, quieta: true }), animada = dibujar({ ...escena, quieta: false });
  assert.deepEqual(ids(animada), ids(quieta));
  for (const id of ids(quieta)) assert.equal(figura(animada, id), figura(quieta, id));
  assert.doesNotMatch(animada, /<(text|path|rect|circle)/);
  assert.deepEqual(contornos(dibujar({ ...escena, estado: { ...estado, version: 'antes' }, quieta: false })), contornos(pintar(grafo, { version: 'antes' }, 'listado-por-paginas')));
});

test('cada figura es un botón con su texto y un `id` propio, que no cambia al abrir otras', () => {
  const g = grafoDe(['k/a', 'k/j/b', 'c']), datos = (abiertas: Id[]) => {
    const svg = pintar(g, { abiertas });
    return new Map(ids(svg).map(id => {
      const [, suyo, leido] = figura(svg, id).match(/ id="([^"]*)" role="button" aria-label="([^"]*)"/)!;
      return [id, { suyo: suyo!, leido: leido! }];
    }));
  };
  const cerrado = datos([]), abierto = datos(['k']);
  assert.equal(cerrado.get('k')!.leido, 'k, carpeta cerrada, 2 de 2 cambiadas');
  assert.equal(abierto.get('k')!.leido, 'k, carpeta abierta, 2 de 2 cambiadas');
  assert.equal(abierto.get('k/a')!.leido, 'a, Nuevo, +10 −0');
  assert.equal(new Set([...abierto.values()].map(d => d.suyo)).size, abierto.size);
  for (const [id, { suyo }] of cerrado) assert.equal(suyo, abierto.get(id)!.suyo);
  for (const { suyo } of abierto.values()) assert.match(suyo, /^[a-z0-9-]+$/);
});

test('el rótulo del paso actual lleva un cerco, también si el paso no tiene flecha; sin paso actual, ninguno', () => {
  const con = (pasoActual: number | null, abiertas?: readonly Id[]): Id[] => {
    const svg = pintarEntero(grafo, { pasoActual, ...abiertas && { abiertas } }, 'listado-por-paginas');
    return [...svg.matchAll(/data-rotulo="([^"]*)"[^>]*><rect[^>]* data-actual/g)].map(m => m[1]!);
  };
  assert.deepEqual(con(null), []);
  assert.deepEqual(con(0), ['front/features/territorio/municipio/municipio-listado']);
  assert.deepEqual(con(4, ['front']), ['back']);
});

test('un rótulo apagado se lee: letra clara, más opaca que su fondo, y nada de detrás la cruza', () => {
  const g = pintarEntero(grafo, { version: 'antes' }, 'listado-por-paginas')
    .match(/<g data-rotulo="back\/territorio\/persistence\/dao\/impl\/MunicipioDaoImpl".*?<\/g><g.*?<\/g><\/g>/)![0];
  assert.match(g, new RegExp(`^<g [^>]*><rect [^>]*fill="${COLOR.fondo}"[^>]*></rect><g opacity="${OPACIDAD.rotulo}">`));
  assert.match(g, new RegExp(`<g opacity="${OPACIDAD.letra}"><text`));
  assert.match(g, new RegExp(`fill="${COLOR.claro}">MunicipioDaoImpl`));
  assert.ok(OPACIDAD.letra > OPACIDAD.rotulo);
});

test('en un mapa pequeño las flechas adelgazan, pero no por debajo de la más fina, y el paso actual sigue siendo el más grueso', () => {
  assert.deepEqual([grosorEn(6, FLECHA.escala), grosorEn(6, 2 * FLECHA.escala)], [6, 6]);
  assert.equal(grosorEn(6, FLECHA.escala / 2), 3);
  assert.equal(grosorEn(FLECHA.paso, 1), FLECHA.fina);
  assert.equal(grosorEn(FLECHA.vuelta, 1), FLECHA.vuelta);
  const svg = pintarEntero(grafo, { compacto: true, pasoActual: 4 }, 'listado-por-paginas', null, [435, 301]);
  const gruesos = lineas(svg).map(l => atributo(l, 'stroke-width'));
  assert.ok(Math.max(...gruesos) < FLECHA.paso, `${gruesos}`);
  assert.equal(gruesos.filter(g => g === Math.max(...gruesos)).length, 1);
});
