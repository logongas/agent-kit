/** Lo que va escrito o se pulsa encima del mapa, y dónde cae. */
import type { Arbol, Id } from '../grafo/index.ts';
import { BOTON, FICHA, FLECHA, HUECO, PILDORA, ROTULO } from './ajustes.ts';
import { apagados, grosorDe, grosorEn, numerosDe, subir, textoNumeros } from './flechas.ts';
import { alto as alturaDelTejado, contornoDelNombre, letraDelSuelo, pisa, proyectar } from './iso.ts';
import type { Boton, Caja, Cajas, Camara, Camino, EstadoMapa, Flecha, MedirTexto, Punto, Rect, Rotulo } from './tipos.ts';

// --- Qué dicen ---

/** Lo que mandan los rótulos. Faltan a propósito `flechas` y `resaltado`: si contaran, los rótulos bailarían al pasar el ratón. */
export type EstadoRotulos = Pick<EstadoMapa, 'version' | 'visibles' | 'apagados' | 'seleccionado' | 'extra' | 'pasos' | 'pasoActual' | 'rotulos' | 'marcas' | 'compacto'>;

/** Lo que hace especial a un nodo de los que se ven. */
export interface Papel { numero: string; marca: string; destacado: boolean; apagado: boolean }

/** Quién elige sitio antes: el 0, el primero. Hasta dónde se aleja cada uno está en `ROTULO.lejos`. */
export function prioridad(arbol: Arbol, id: Id, figura: Caja['figura'], papel: Papel): number {
  if (papel.numero) return 0;
  if (papel.destacado || papel.marca) return 1;
  if (papel.apagado) return 5;
  if (figura === 'cerrada') return 2;
  if (figura === 'abierta') return 3;
  return ['nuevo', 'cambiado', 'borrado'].includes(arbol.pieza(id).estado) ? 3 : 4;
}

/** «territorio» y, debajo, «45 de 45», o «4 de 6 · 2 borradas». */
export function textoCarpeta(arbol: Arbol, estado: Pick<EstadoMapa, 'version' | 'rotulos'>, id: Id): string[] {
  return [nombreDe(arbol, estado, id), cuantasCambian(arbol, estado.version, id) + borradas(arbol, estado.version, id)];
}

/** Lo que dice la ficha: «municipio-listado» y «Nuevo · +87 −0», o «4 de 6 cambiadas» en una carpeta. */
export function detalle(arbol: Arbol, version: EstadoMapa['version'], id: Id): string[] {
  const { nombre } = arbol.nodo(id);
  if (arbol.esCarpeta(id)) return [nombre, `${cuantasCambian(arbol, version, id)} cambiadas${borradas(arbol, version, id)}`];
  const { estado, lineas: { mas, menos } } = arbol.pieza(id);
  const palabras = arbol.estados.find(e => e.id === estado)!.nombre;
  return [nombre, mas + menos ? `${palabras} · +${mas} −${menos}` : palabras];
}

/** Lo que lee un lector de pantalla: «municipio-listado, Nuevo, +87 −0» o «territorio, carpeta cerrada, 45 de 45 cambiadas». */
export function leido(arbol: Arbol, version: EstadoMapa['version'], id: Id, figura: Caja['figura']): string {
  const [nombre, resto] = detalle(arbol, version, id) as [string, string];
  return [nombre, ...figura === 'edificio' ? [] : [`carpeta ${figura}`], resto.replace(' · ', ', ')].join(', ');
}

/** Las piezas que no están `igual`, del total. Cuenta también las escondidas: es un dato de la carpeta, no de lo que se ve. */
function cuantasCambian(arbol: Arbol, version: EstadoMapa['version'], id: Id): string {
  const piezas = arbol.piezas(id).filter(p => existe(arbol, { version }, p));
  return `${piezas.filter(p => arbol.pieza(p).estado !== 'igual').length} de ${piezas.length}`;
}

/** Lo que ya no está, que en «Ahora» no se ve de otra forma. Vacío si no hay. */
function borradas(arbol: Arbol, version: EstadoMapa['version'], id: Id): string {
  const cuantas = version === 'ahora' ? arbol.piezas(id).filter(p => arbol.nodo(p).en === 'antes').length : 0;
  return cuantas ? ` · ${cuantas} ${cuantas === 1 ? 'borrada' : 'borradas'}` : '';
}

const nombreDe = (arbol: Arbol, { rotulos }: Pick<EstadoMapa, 'rotulos'>, id: Id): string => rotulos[id] ?? arbol.nodo(id).nombre;

// --- Dónde van ---

/** El punto del que cuelga el rótulo: el centro del tejado o, en una carpeta abierta, donde iría su nombre en el suelo. Si la figura `falta`, no hay tejado: el centro de su hueco. */
export function anclaDe(arbol: Arbol, cajas: Cajas, camara: Camara, id: Id, falta = false): Punto {
  const c = cajas.get(id)!;
  return proyectar(camara, c.x + c.w / 2, c.figura === 'abierta' ? c.y + c.h - HUECO.nombre / 2 : c.y + c.h / 2, falta ? 0 : alturaDelTejado(arbol, id, c));
}

/** El rótulo en la pantalla. */
export function rectDe(arbol: Arbol, cajas: Cajas, camara: Camara, { id, dx, dy, w, h, falta }: Rotulo): Rect {
  const [x, y] = anclaDe(arbol, cajas, camara, id, falta);
  return { x: x + dx, y: y + dy, w, h };
}

/** Lo que ocupa en un rótulo cada una de sus partes, una al lado de otra: el número, la marca y el texto. */
export const anchoDeParte = (texto: string, medir: MedirTexto): number => texto ? medir(texto, ROTULO.letra) + 2 * ROTULO.relleno : 0;

/**
 * Los rótulos que salen, con su sitio, y los que no caben. Ninguno pisa a otro, a un botón ni a la punta de un paso.
 * De `fijas` solo mira los pasos; `caminos` lleva uno por flecha, en su orden.
 */
export function ponerRotulos(
  arbol: Arbol, cajas: Cajas, camara: Camara, estado: EstadoRotulos, fijas: readonly Flecha[], caminos: readonly Camino[],
  ancho: number, alto: number, medir: MedirTexto,
): { puestos: Rotulo[]; perdidos: Rotulo[] } {
  const ocupado = intocable(arbol, cajas, camara, estado, fijas, caminos);
  // Las carpetas cerradas y los edificios son cuadrados: en la pantalla, rombos
  const tejados = [...cajas].filter(([id, c]) => c.figura !== 'abierta' && existe(arbol, estado, id))
    .map(([id, c]) => ({ id, centro: anclaDe(arbol, cajas, camara, id), a: 0.866 * c.w * camara.s, b: 0.5 * c.w * camara.s }));
  const ventana: Rect = { x: 0, y: 0, w: ancho, h: alto };

  const todos = pedidos(arbol, cajas, camara, estado, medir), conRotulo = new Set(todos.map(r => r.id));
  // Los de las carpetas abiertas que no llevan rótulo
  const nombres = [...cajas].filter(([id, c]) => c.figura === 'abierta' && !conRotulo.has(id) && existe(arbol, estado, id))
    .map(([id, c]) => contornoDelNombre(nombreDe(arbol, estado, id), c, camara, medir));

  const puestos: Rotulo[] = [], perdidos: Rotulo[] = [];
  let contados = 0;
  for (const { ancla, ...r } of todos) {
    const dentro = cabe({ x: ancla[0], y: ancla[1], w: 0, h: 0 }, ventana), cuenta = dentro && r.prioridad >= 3;
    const ajenos = tejados.filter(t => t.id !== r.id), suya = cajas.get(r.id)!;
    const medio: Punto | null = estado.compacto && suya.figura === 'edificio' && !r.falta ? [ancla[0], ancla[1] + alturaDelTejado(arbol, r.id, suya) * camara.s / 2] : null;
    const sitio = cuenta && contados >= ROTULO.maximo ? null : buscarSitio(ancla, r, ROTULO.lejos[r.prioridad]!, (rect, lejos) => {
      // Si su pieza se ve, el rótulo entero también. Solo deja de pedirse cuando ya no queda ventana donde buscar
      if (dentro && lejos <= ancho + alto && !cabe(rect, ventana)) return null;
      if (ocupado.some(o => sePisan(o, rect))) return null;
      return ROTULO.tejado * ajenos.filter(t => pisaRombo(rect, t.centro, t.a, t.b)).length
        + ROTULO.nombre * nombres.filter(n => pisa(rect, n)).length
        + (medio && cabe({ x: medio[0], y: medio[1], w: 0, h: 0 }, rect) ? ROTULO.propia : 0);
    });
    if (!sitio) { perdidos.push(r); continue; }
    if (cuenta) contados++;
    ocupado.push(sitio);
    puestos.push({ ...r, dx: sitio.x - ancla[0], dy: sitio.y - ancla[1] });
  }
  return { puestos, perdidos };
}

/** Todos los que tendrían que salir, aún sin sitio: por prioridad y, en empate, de arriba abajo. */
function pedidos(arbol: Arbol, cajas: Cajas, camara: Camara, estado: EstadoRotulos, medir: MedirTexto): (Rotulo & { ancla: Punto })[] {
  const numeros = numerosDe(arbol, cajas, estado.pasos), apagado = apagados(arbol, estado);
  const marcas = new Map<Id, string[]>();
  for (const [pieza, marca] of Object.entries(estado.marcas)) {
    const id = subir(arbol, cajas, pieza);
    if (id !== null) marcas.set(id, [...marcas.get(id) ?? [], marca]);
  }
  const comparadas = estado.extra.filter(x => x.papel === 'comparar').flatMap(x => [x.de, x.a]);
  const actual = estado.pasos[estado.pasoActual ?? -1]?.a;
  const enCompacto = new Set([estado.seleccionado, actual].map(i => i == null ? null : subir(arbol, cajas, i)));
  const destacados = new Set([...comparadas, ...estado.seleccionado === null ? [] : [estado.seleccionado]].map(i => subir(arbol, cajas, i)));

  return [...cajas].flatMap(([id, c]) => {
    if (estado.compacto && !enCompacto.has(id)) return [];
    const numero = textoNumeros(numeros.get(id) ?? []), marca = [...new Set(marcas.get(id))].sort().join(' · ');
    // Un paso conserva su número aunque su pieza no exista en esta versión
    const falta = !existe(arbol, estado, id);
    if (falta && !numero) return [];
    const nombre = nombreDe(arbol, estado, id);
    // El nombre de una abierta ya va en el suelo, si se lee. Pero un número o una marca solo se ven en un rótulo
    if (c.figura === 'abierta' && !numero && !marca && letraDelSuelo(nombre, c, camara.s, medir)) return [];
    const lineas = c.figura === 'cerrada' && !falta ? textoCarpeta(arbol, estado, id) : [nombre];
    return [{
      id, lineas, numero, marca, falta, dx: 0, dy: 0,
      prioridad: prioridad(arbol, id, c.figura, { numero, marca, destacado: destacados.has(id), apagado: apagado(id) }),
      w: anchoDeParte(numero, medir) + anchoDeParte(marca, medir) + Math.max(...lineas.map(l => anchoDeParte(l, medir))),
      h: ROTULO.alto * lineas.length,
      ancla: anclaDe(arbol, cajas, camara, id, falta),
    }];
  }).sort((p, q) => p.prioridad - q.prioridad || p.ancla[1] - q.ancla[1] || p.ancla[0] - q.ancla[0]);
}

/**
 * Prueba sitios alrededor del ancla, cada vez más lejos y empezando por encima, y se queda el de menos coste: lo que se separa
 * más lo que diga `molesta`, que da `null` donde no puede ir. Con un tope infinito, `molesta` tiene que acabar dejando alguno.
 */
function buscarSitio([x, y]: Punto, { w, h }: Pick<Rect, 'w' | 'h'>, tope: number, molesta: (rect: Rect, lejos: number) => number | null): Rect | null {
  let mejor: Rect | null = null, menos = Infinity;
  for (let lejos = 0; lejos <= tope && lejos < menos; lejos += ROTULO.paso) {
    const vueltas = Math.max(16, Math.ceil(2 * Math.PI * lejos / (2 * ROTULO.paso)));
    for (let k = 0; k < vueltas; k++) {
      // 0, arriba; después, a un lado y a otro
      const giro = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2 * Math.PI / vueltas, ex = Math.sin(giro), ey = -Math.cos(giro);
      // El borde del rótulo, y no su centro, es lo que queda a esa distancia: nunca cae encima del ancla
      const borde = Math.max(Math.abs(ex), Math.abs(ey));
      const rect = { x: x + ex * lejos + (ex / borde - 1) * w / 2, y: y + ey * lejos + (ey / borde - 1) * h / 2, w, h };
      const molestia = molesta(rect, lejos);
      if (molestia !== null && lejos + molestia < menos) { menos = lejos + molestia; mejor = rect; }
    }
  }
  return mejor;
}

/** ¿Está en esa versión? */
export const existe = (arbol: Arbol, { version }: Pick<EstadoMapa, 'version'>, id: Id): boolean => ['ambas', version].includes(arbol.nodo(id).en);

const cabe = (r: Rect, en: Rect): boolean => r.x >= en.x && r.y >= en.y && r.x + r.w <= en.x + en.w && r.y + r.h <= en.y + en.h;

/** Lo que no tapa ni un rótulo ni una píldora: los botones que no dependen del ratón y las puntas de los pasos. */
const intocable = (
  arbol: Arbol, cajas: Cajas, camara: Camara, estado: Pick<EstadoMapa, 'version' | 'seleccionado' | 'compacto'>, flechas: readonly Flecha[], caminos: readonly Camino[],
): Rect[] => [
  ...botonesFijos(arbol, cajas, camara, estado).map(contornoDelBoton),
  ...flechas.flatMap((f, k) => f.papel === 'paso' && caminos[k] ? [punta(camara, caminos[k], FLECHA.paso * FLECHA.actual)] : []),
];

const contornoDelBoton = ({ x, y }: Boton): Rect => ({ x: x - BOTON.radio, y: y - BOTON.radio, w: 2 * BOTON.radio, h: 2 * BOTON.radio });

/** También si quedan a menos de `ROTULO.aire`. */
const sePisan = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w + ROTULO.aire && b.x < a.x + a.w + ROTULO.aire && a.y < b.y + b.h + ROTULO.aire && b.y < a.y + a.h + ROTULO.aire;

/** `a` y `b`, del centro del rombo a sus esquinas de los lados y a las de arriba y abajo. */
function pisaRombo(r: Rect, [x, y]: Punto, a: number, b: number): boolean {
  // El punto del rótulo más cercano al centro
  const dx = Math.max(r.x - x, 0, x - r.x - r.w), dy = Math.max(r.y - y, 0, y - r.y - r.h);
  return dx / a + dy / b < 1;
}

/** Lo que ocupa la punta de una flecha. La de un paso se pide con el grosor del actual: así nada se mueve al ir de un paso a otro. */
function punta(camara: Camara, camino: readonly Punto[], grosor: number): Rect {
  const [fx, fy] = proyectar(camara, ...camino.at(-1)!), [px, py] = proyectar(camara, ...camino.at(-2)!);
  const largo = Math.hypot(fx - px, fy - py) || 1, ex = (fx - px) / largo, ey = (fy - py) / largo;
  // Se pinta acabando un poco más allá que el camino: dos décimas de lo que mide
  const lado = grosorEn(grosor, camara.s) * FLECHA.punta, x = fx + ex * lado * 0.2, y = fy + ey * lado * 0.2, xs = [x, x - ex * lado - ey * lado / 2, x - ex * lado + ey * lado / 2];
  const ys = [y, y - ey * lado + ex * lado / 2, y - ey * lado - ex * lado / 2];
  const izquierda = Math.min(...xs), arriba = Math.min(...ys);
  return { x: izquierda, y: arriba, w: Math.max(...xs) - izquierda, h: Math.max(...ys) - arriba };
}

// --- Las píldoras y la ficha: se ponen cuando ya están los rótulos ---

/** `flecha` es su posición en la lista. */
export interface Pildora extends Rect { texto: string; flecha: number }

/** «HTTP 16», o cuántas relaciones junta. Vacío si no lleva: un paso nunca la lleva, porque su número ya está en el rótulo. */
export const textoPildora = (f: Flecha): string =>
  f.papel === 'paso' ? '' : f.http.length ? `HTTP ${f.http.length}` : f.cuantas > 1 ? String(f.cuantas) : '';

/**
 * Cada una, sobre su flecha y lo más cerca que se pueda de la mitad; si no cabe, no sale. Las primeras flechas eligen antes: las del
 * ratón van las últimas y no mueven las demás. De la `ficha` solo se apartan ellas, las que van a partir de `fijas`: las demás ya
 * estaban, y es la ficha la que las evita.
 */
export function ponerPildoras(
  arbol: Arbol, cajas: Cajas, camara: Camara, estado: Pick<EstadoMapa, 'version' | 'seleccionado' | 'compacto'>, flechas: readonly Flecha[], caminos: readonly Camino[],
  puestos: readonly Rotulo[], ancho: number, alto: number, medir: MedirTexto, ficha: Rect | null = null, fijas = flechas.length,
): Pildora[] {
  const ocupado = [...intocable(arbol, cajas, camara, estado, flechas, caminos), ...puestos.map(r => rectDe(arbol, cajas, camara, r))];
  return flechas.flatMap((f, flecha) => {
    const texto = textoPildora(f), camino = caminos[flecha];
    if (!texto || !camino) return [];
    const w = medir(texto, PILDORA.letra) + 2 * PILDORA.relleno, h = PILDORA.alto, suya = punta(camara, camino, grosorDe(f));
    for (const [x, y] of desdeLaMitad(camino.map(([x, y]) => proyectar(camara, x, y)))) {
      const rect = { x: x - w / 2, y: y - h / 2, w, h };
      if (!cabe(rect, { x: 0, y: 0, w: ancho, h: alto }) || sePisan(rect, suya) || ocupado.some(o => sePisan(o, rect))) continue;
      if (ficha && flecha >= fijas && sePisan(ficha, rect)) continue;
      ocupado.push(rect);
      return [{ ...rect, texto, flecha }];
    }
    return [];
  });
}

/** Puntos de un camino cada `PILDORA.paso`, empezando por la mitad y alejándose a un lado y a otro. */
function desdeLaMitad(camino: readonly Punto[]): Punto[] {
  const puntos = camino.slice(1).flatMap(([X, Y], k) => {
    const [x, y] = camino[k]!, n = Math.ceil(Math.hypot(X - x, Y - y) / PILDORA.paso);
    return Array.from({ length: n }, (_, i): Punto => [x + (X - x) * (i + 0.5) / n, y + (Y - y) * (i + 0.5) / n]);
  });
  const mitad = (puntos.length - 1) / 2;
  return puntos.map((p, k) => ({ p, lejos: Math.abs(k - mitad) })).sort((a, b) => a.lejos - b.lejos).map(({ p }) => p);
}

/** Junto a su nodo, siempre dentro de la ventana, y sin tapar ningún número, de rótulo o de píldora, ni los botones del nodo mientras haya otro sitio. */
export function ponerFicha(
  arbol: Arbol, cajas: Cajas, camara: Camara, id: Id, lineas: readonly string[], puestos: readonly Rotulo[], botones: readonly Boton[],
  pildoras: readonly Rect[], ancho: number, alto: number, medir: MedirTexto,
): Rect {
  const w = Math.max(...lineas.map(l => medir(l, FICHA.letra))) + 2 * FICHA.relleno, h = FICHA.linea * lineas.length + FICHA.relleno;
  const entre = (n: number, tope: number): number => Math.max(0, Math.min(n, tope));
  const [ax, ay] = anclaDe(arbol, cajas, camara, id), x = entre(ax, ancho), y = entre(ay, alto);
  const estorbos = [
    ...puestos.map(r => ({ nunca: r.numero !== '', rect: rectDe(arbol, cajas, camara, r) })),
    ...botones.map(b => ({ nunca: b.id === id, rect: contornoDelBoton(b) })),
    ...pildoras.map(rect => ({ nunca: true, rect })),
  ];
  return buscarSitio([x, y], { w, h }, ancho + alto, rect => {
    const tapados = estorbos.filter(r => sePisan(r.rect, rect));
    return !cabe(rect, { x: 0, y: 0, w: ancho, h: alto }) || tapados.some(r => r.nunca) ? null : FICHA.tapar * tapados.length;
  }) ?? { x: entre(x - w / 2, ancho - w), y: entre(y - h, alto - h), w, h };
}

// --- Los botones ---

/** Los que no dependen del ratón. */
export const botonesFijos = (arbol: Arbol, cajas: Cajas, camara: Camara, estado: Pick<EstadoMapa, 'version' | 'seleccionado' | 'compacto'>): Boton[] =>
  botonesCon(arbol, cajas, camara, estado, null);

/** (−) o (+) en cada carpeta que existe en la versión, y todos en la seleccionada y en la señalada, que va la última: no mueve los demás. En `compacto`, ninguno. */
export function botonesCon(
  arbol: Arbol, cajas: Cajas, camara: Camara, estado: Pick<EstadoMapa, 'version' | 'seleccionado' | 'compacto'>, senalado: Id | null,
): Boton[] {
  if (estado.compacto) return [];
  const conTodos = [estado.seleccionado, senalado].flatMap(id => (id === null ? null : subir(arbol, cajas, id)) ?? []);
  const carpetas = [...cajas.keys()].filter(id => arbol.esCarpeta(id) && existe(arbol, estado, id));
  return botonesDe(cajas, camara, carpetas, new Set(conTodos));
}

/** (−) o (+) en la esquina de delante de cada carpeta de `ids` y, en las de `conTodos`, (◎) y (✕) a su lado: las primeras eligen antes. */
export function botonesDe(cajas: Cajas, camara: Camara, ids: readonly Id[], conTodos: ReadonlySet<Id>): Boton[] {
  const puestos: Boton[] = [];
  const poner = (id: Id, accion: Boton['accion']): void => {
    const { x, y, w, h } = cajas.get(id)!;
    // Si queda encima de otro, sube por el borde derecho, aunque tenga que pasarse de largo
    for (let corrido = 0; ; corrido += BOTON.paso) {
      const [px, py] = proyectar(camara, x + w, y + h - corrido / camara.s);
      if (puestos.some(b => Math.hypot(b.x - px, b.y - py) < BOTON.separacion)) continue;
      puestos.push({ id, accion, x: px, y: py });
      return;
    }
  };
  // Las grandes eligen antes: su borde pasa junto a las de dentro, y un (−) corrido parecería de una de ellas
  const lado = (id: Id): number => cajas.get(id)!.w + cajas.get(id)!.h;
  const carpetas = ids.filter(id => cajas.has(id) && cajas.get(id)!.figura !== 'edificio').sort((a, b) => lado(b) - lado(a));
  for (const id of carpetas) poner(id, cajas.get(id)!.figura === 'abierta' ? 'cerrar' : 'abrir');
  // Después de todos los demás: así, al salir estos dos, ningún (−) ni (+) se mueve
  for (const id of conTodos) if (carpetas.includes(id)) { poner(id, 'centrar'); poner(id, 'esconder'); }
  return puestos;
}
