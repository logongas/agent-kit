/** Del mapa ya calculado al texto del SVG. Aquí está el aspecto de todo: figuras, flechas, rótulos y botones. No toca el DOM. */
import type { Arbol, Id, IdEstado } from '../grafo/index.ts';
import { BORDE, BOTON, CARA, COLOR, FICHA, FIGURA, FLECHA, FUENTE, NOMBRE, OPACIDAD, PILDORA, ROTULO } from './ajustes.ts';
import { apagados, grosorDe, grosorEn, numerosDe, subir } from './flechas.ts';
import { alto, letraDelSuelo, proyectar } from './iso.ts';
import { anchoDeParte, anclaDe, detalle, existe, leido, ponerFicha, ponerPildoras, rectDe } from './rotulos.ts';
import type { Boton, Caja, Cajas, Camara, Camino, EstadoMapa, Flecha, MedirTexto, Punto, Rect, Rotulo } from './tipos.ts';

export interface Escena {
  arbol: Arbol;
  estado: EstadoMapa;
  cajas: Cajas;
  camara: Camara;
  /** Todas, también las del ratón, que van las últimas. */
  flechas: readonly Flecha[];
  /** Cuántas no son del ratón. Si falta, todas. */
  fijas?: number;
  /** Uno por flecha, en su orden. */
  caminos: readonly Camino[];
  rotulos: readonly Rotulo[];
  botones: readonly Boton[];
  /** El nodo que lleva la ficha. Si está dentro de una carpeta cerrada, sale la de la carpeta. */
  senalado: Id | null;
  /** El nodo con el foco del teclado, si el mapa lo tiene. Es siempre uno de los que se ven. */
  foco: Id | null;
  /** Los de la ventana, en píxeles. */
  ancho: number;
  alto: number;
  medir: MedirTexto;
  /** `false` mientras se anima: entonces solo salen las figuras. */
  quieta: boolean;
}

/** El interior del `<svg>`. Lo que va después tapa a lo de antes. */
export function dibujar(e: Escena): string {
  const { arbol, cajas, estado } = e;
  const figuras = [...cajas].filter(([id]) => existe(arbol, estado, id));
  const de = (figura: Caja['figura']) => figuras.filter(([, c]) => c.figura === figura);
  const elegido = estado.seleccionado === null ? null : subir(arbol, cajas, estado.seleccionado);
  const encendidos = new Set(estado.resaltado?.ids.map(id => subir(arbol, cajas, id)));
  const estaApagado = apagados(arbol, estado), apagado = (id: Id): boolean => id !== e.foco && !encendidos.has(id) && estaApagado(id);
  const contorno = (id: Id): Contorno => id === elegido ? 'elegido' : encendidos.has(id) ? 'encendido' : null;

  const color = colorEn(arbol, estado);

  const numeros = new Map(todos(arbol).map((id, k) => [id, k]));
  const figura = (id: Id, opacidad: number, dentro: string): string => etiqueta('g', {
    'data-id': id, id: `hc-nodo-${numeros.get(id)}`, role: 'button', 'aria-label': leido(arbol, estado.version, id, cajas.get(id)!.figura),
    opacity: opacidad, cursor: 'pointer',
  }, (id === e.foco ? halo(e, id) : '') + dentro);

  const abiertas = de('abierta').sort(([a], [b]) => arbol.ruta(a).length - arbol.ruta(b).length);
  // Todos miden 1×1 y ninguno pisa a otro: por x + y, el de delante siempre va después
  const edificios = de('edificio').sort(([, a], [, b]) => a.x + a.y - b.x - b.y);
  const superficies = [
    ...abiertas.map(([id, c]) => {
      const color = COLOR.suelo[Math.min(arbol.ruta(id).length, COLOR.suelo.length) - 1]!;
      return figura(id, 1, superficie(e.camara, c, color, contorno(id)));
    }),
    ...de('cerrada').map(([id, c]) => figura(id, apagado(id) ? OPACIDAD.carpeta : 1, superficie(e.camara, c, COLOR.cerrada, contorno(id)))),
    ...contornos(e),
  ];
  const alzados = edificios.map(([id, c]) =>
    figura(id, apagado(id) ? OPACIDAD.pieza : 1, edificio(e.camara, c, alto(arbol, id, c), color(id), contorno(id))));
  if (!e.quieta) return [...superficies, ...alzados].join('');

  const flechas = dibujarFlechas(e, elegido), conRotulo = new Set(e.rotulos.map(r => r.id));
  // La ficha sale antes que las flechas del ratón y no puede saltar: son sus píldoras las que se apartan
  const ficha = sitioDeLaFicha(e);
  return [
    ...superficies,
    flechas.debajo,
    // Después de todas las superficies, que con su canto taparían medio nombre, y de las flechas, que lo tacharían
    ...abiertas.filter(([id]) => !conRotulo.has(id)).map(([id, c]) => nombreEnElSuelo(e, id, c)),
    flechas.puntas,
    flechas.zonas,
    ...alzados,
    flechas.encima,
    ...e.rotulos.map(r => guia(e, r)),
    ...dibujarRotulos(e, estaApagado),
    ...dibujarPildoras(e, elegido, ficha?.rect ?? null),
    ...e.botones.map(boton),
    ficha ? dibujarFicha(ficha) : '',
  ].join('');
}

const colorDe = (arbol: Arbol, estado: IdEstado): string => arbol.estados.find(s => s.id === estado)!.color;
/** El color de una pieza: el de su estado o, si solo está en el camino con el que se compara, gris. */
function colorEn(arbol: Arbol, { extra, pasos }: EstadoMapa): (pieza: Id) => string {
  const grises = new Set(extra.filter(x => x.papel === 'comparar').flatMap(x => [x.de, x.a]));
  for (const { de, a } of pasos) for (const id of [de, a]) if (id !== null) grises.delete(id);
  return pieza => grises.has(pieza) ? COLOR.comparar : colorDe(arbol, arbol.pieza(pieza).estado);
}
/** Todos los nodos del grafo, siempre en el mismo orden: su posición sirve de `id` en la página, donde los del grafo, con `/`, no valen. */
const todos = (arbol: Arbol, id: Id = ''): Id[] => arbol.hijos(id).flatMap(h => [h, ...todos(arbol, h)]);

// --- Las figuras ---

/** Lo que se distingue por su borde: el seleccionado y lo de `resaltado`. */
type Contorno = 'elegido' | 'encendido' | null;
const BORDES = {
  elegido: [COLOR.elegido, CARA.elegida], encendido: [COLOR.encendido, CARA.encendida],
} as const;

/** Un fichero: se apoya en el suelo y sube. */
function edificio(k: Camara, c: Caja, altura: number, color: string, contorno: Contorno): string {
  return caras(k, c, 0, altura, color, ...contorno ? BORDES[contorno] : [COLOR.borde, CARA.borde] as const);
}

/** Una carpeta, abierta o cerrada: su cara de arriba es el suelo y su canto cuelga hacia abajo. */
function superficie(k: Camara, c: Caja, color: string, contorno: Contorno): string {
  return caras(k, c, -FIGURA.carpeta, 0, color, ...contorno ? BORDES[contorno] : [COLOR.canto, CARA.bordeCarpeta] as const);
}

/** Las tres caras que se ven de una caja, de la altura `z0` a la `z1`: las dos de los lados y la de arriba. */
function caras(k: Camara, { x, y, w, h }: Caja, z0: number, z1: number, color: string, borde: string, grosor: number): string {
  const cara = (fill: string, ...esquinas: [number, number, number][]): string => etiqueta('polygon', {
    points: esquinas.map(p => punto(proyectar(k, ...p))).join(' '), fill, stroke: borde, 'stroke-width': grosor, 'stroke-linejoin': 'round',
  });
  const X = x + w, Y = y + h;
  return cara(oscurecer(color, CARA.izquierda), [x, Y, z1], [X, Y, z1], [X, Y, z0], [x, Y, z0])
    + cara(oscurecer(color, CARA.derecha), [X, y, z1], [X, Y, z1], [X, Y, z0], [X, y, z0])
    + cara(color, [x, y, z1], [X, y, z1], [X, Y, z1], [x, Y, z1]);
}

/** En «Antes», el sitio de lo que aún no existía. Una carpeta nueva es uno solo, y no uno por pieza. Sin eventos: se pulsa lo de detrás. */
function contornos({ arbol, cajas, estado, camara }: Escena): string[] {
  if (estado.version !== 'antes' || !OPACIDAD.contorno) return [];
  const falta = (id: Id | null): boolean => id !== null && !existe(arbol, estado, id);
  return [...cajas].filter(([id]) => falta(id) && !falta(arbol.nodo(id).padre)).map(([id, { x, y, w, h }]) => etiqueta('polygon', {
    'data-contorno': id, points: ([[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as const).map(p => punto(proyectar(camara, ...p))).join(' '),
    fill: 'none', stroke: COLOR.hueco, 'stroke-width': CARA.contorno, 'stroke-dasharray': CARA.trazos, opacity: OPACIDAD.contorno, 'pointer-events': 'none',
  }));
}

/** Lo que rodea la figura que tiene el foco: así se sigue viendo si además está seleccionada o encendida. */
function halo({ arbol, cajas, camara }: Escena, id: Id): string {
  const c = cajas.get(id)!, X = c.x + c.w, Y = c.y + c.h, z1 = alto(arbol, id, c), z0 = c.figura === 'edificio' ? 0 : -FIGURA.carpeta;
  const silueta = [[c.x, c.y, z1], [X, c.y, z1], [X, c.y, z0], [X, Y, z0], [c.x, Y, z0], [c.x, Y, z1]] as const;
  return etiqueta('polygon', {
    'data-foco': id, points: silueta.map(p => punto(proyectar(camara, ...p))).join(' '),
    fill: 'none', stroke: COLOR.foco, 'stroke-width': CARA.foco, 'stroke-linejoin': 'round', 'pointer-events': 'none',
  });
}

/** Tumbado, a lo largo del borde de delante. */
function nombreEnElSuelo({ arbol, estado, camara, medir }: Escena, id: Id, c: Caja): string {
  const nombre = estado.rotulos[id] ?? arbol.nodo(id).nombre, letra = letraDelSuelo(nombre, c, camara.s, medir);
  if (!letra) return '';
  const [x, y] = proyectar(camara, c.x + NOMBRE.x, c.y + c.h - NOMBRE.y);
  return etiqueta('text', {
    transform: `matrix(.866 .5 -.866 .5 ${numero(x)} ${numero(y)})`, 'font-family': FUENTE, 'font-size': numero(letra), 'font-weight': 700,
    fill: COLOR.nombre, stroke: COLOR.contorno, 'stroke-width': numero(letra * NOMBRE.contorno), 'stroke-linejoin': 'round',
    'paint-order': 'stroke', 'pointer-events': 'none',
  }, escapar(nombre));
}

// --- Las flechas ---

/** Van debajo de los edificios, para que no parezca que trepan por ellos, y otra vez encima, muy tenues, para no perderlas. Las puntas se repiten sobre los nombres del suelo, que pueden cortar una línea pero no esconder adónde llega. */
function dibujarFlechas(e: Escena, elegido: Id | null): { debajo: string; puntas: string; zonas: string; encima: string } {
  const hayOtras = e.flechas.some(f => f.papel === 'relacion'), colores = new Set<string>();
  let lineas = '', puntas = '', zonas = '';
  e.flechas.forEach((f, k) => {
    const camino = e.caminos[k];
    if (!camino) return;
    const puntos = camino.map(([x, y]) => proyectar(e.camara, x, y)), d = redondo(puntos), { color, grosor, trazos } = estilo(f, e.estado, elegido);
    colores.add(color);
    const ancho = numero(grosorEn(grosor, e.camara.s)), tenue = f.papel === 'paso' && (hayOtras || !existe(e.arbol, e.estado, f.a));
    lineas += etiqueta('path', {
      d, fill: 'none', stroke: color, 'stroke-width': ancho, 'stroke-dasharray': trazos,
      'marker-end': `url(#${idPunta(color)})`, 'marker-start': f.ciclo ? `url(#${idPunta(color)})` : null,
      opacity: tenue ? OPACIDAD.pasos : null,
    });
    // Una atenuada no se repite: dos veces se vería más que su línea
    if (!tenue) for (const fin of f.ciclo ? [puntos, puntos.toReversed()] : [puntos]) puntas += soloPunta(fin, color, ancho);
    zonas += etiqueta('path', {
      'data-flecha': claveDe(f), d, fill: 'none', stroke: 'transparent', 'stroke-width': FLECHA.zona,
      'pointer-events': 'stroke', cursor: 'pointer',
    });
  });
  if (!lineas) return { debajo: '', puntas: '', zonas: '', encima: '' };
  return {
    debajo: etiqueta('defs', {}, [...colores].map(punta).join('')) + etiqueta('g', { 'pointer-events': 'none' }, lineas),
    puntas: etiqueta('g', { 'data-puntas': '', 'pointer-events': 'none' }, puntas),
    zonas,
    encima: etiqueta('g', { 'pointer-events': 'none', opacity: OPACIDAD.encima }, lineas),
  };
}

/** Qué color manda cuando se cumplen varios, y lo gruesa que es. */
function estilo(f: Flecha, estado: EstadoMapa, elegido: Id | null): { color: string; grosor: number; trazos: string | null } {
  const actual = estado.pasoActual !== null && f.pasos.includes(estado.pasoActual);
  const color = actual ? COLOR.actual
    : f.papel === 'paso' ? COLOR.paso
    : f.papel === 'comparar' ? COLOR.comparar
    : f.ciclo ? COLOR.ciclo
    : f.http.length ? COLOR.http
    : f.de === elegido || f.a === elegido ? COLOR.elegida
    : COLOR.flecha;
  const grosor = f.papel === 'paso' ? (f.vuelta ? FLECHA.vuelta : FLECHA.paso) * (actual ? FLECHA.actual : 1) : grosorDe(f);
  return { color, grosor, trazos: f.aTrazos ? FLECHA.trazos : null };
}

/** El camino, en píxeles, con las esquinas redondeadas. */
function redondo(puntos: readonly Punto[]): string {
  const hacia = (a: Punto, b: Punto): Punto => {
    const largo = Math.hypot(b[0] - a[0], b[1] - a[1]), t = largo ? Math.min(FLECHA.esquina, largo / 2) / largo : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const curvas = puntos.slice(1, -1).map((p, k) => `L${punto(hacia(p, puntos[k]!))}Q${punto(p)} ${punto(hacia(p, puntos[k + 2]!))}`);
  return `M${punto(puntos[0]!)}${curvas.join('')}L${punto(puntos.at(-1)!)}`;
}

/** La punta sin su flecha: un trazo de una décima de píxel, que solo sirve para que mire hacia donde debe. */
function soloPunta(camino: readonly Punto[], color: string, ancho: string): string {
  const [x, y] = camino.at(-1)!, [px, py] = camino.at(-2)!, largo = Math.hypot(x - px, y - py) || 1;
  return etiqueta('path', {
    d: `M${(x - (x - px) / largo / 10).toFixed(3)},${(y - (y - py) / largo / 10).toFixed(3)}L${x.toFixed(3)},${y.toFixed(3)}`,
    fill: 'none', stroke: color, 'stroke-width': ancho, 'marker-end': `url(#${idPunta(color)})`,
  });
}

const claveDe = (f: Flecha): string => JSON.stringify([f.de, f.a]);
const idPunta = (color: string): string => `hc-punta-${color.slice(1)}`;
const punta = (color: string): string => etiqueta('marker', {
  id: idPunta(color), viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: FLECHA.punta, markerHeight: FLECHA.punta, orient: 'auto-start-reverse',
}, etiqueta('path', { d: 'M0 0L10 5L0 10z', fill: color }));

// --- Los rótulos, las píldoras y la ficha ---

/** El número, la marca y el texto, uno al lado de otro. No lleva `data-id`, que es de las figuras: su nodo va en `data-rotulo`. */
function dibujarRotulos(e: Escena, apagado: (id: Id) => boolean): string[] {
  const { arbol, cajas, estado } = e, numeros = numerosDe(arbol, cajas, estado.pasos), color = colorEn(arbol, estado);
  return e.rotulos.map(r => {
    const { x, y, w, h } = rectDe(arbol, cajas, e.camara, r), deEstado = arbol.esCarpeta(r.id) ? null : arbol.pieza(r.id).estado;
    const fondo = deEstado ? color(r.id) : COLOR.carpeta, tenue = r.falta || apagado(r.id), pasos = numeros.get(r.id);
    // Uno apagado se oscurece: con la letra oscura no se leería
    const letra = tenue ? COLOR.claro : letraSobre(fondo);
    let corrido = x, recuadros = caja({ x, y, w, h }, ROTULO.radio, { fill: fondo }) + (deEstado ? borde({ x, y, w, h }, deEstado) : ''), textos = '';
    for (const [parte, suyo] of [[r.numero, COLOR.numero], [r.marca, COLOR.claro]] as const) {
      if (!parte) continue;
      const ancho = anchoDeParte(parte, e.medir), m = ROTULO.metido;
      recuadros += caja({ x: corrido + m, y: y + m, w: ancho - 2 * m, h: h - 2 * m }, ROTULO.radio - 1, { fill: suyo });
      textos += renglones([parte], corrido + ancho / 2, y, h, ROTULO.letra, suyo === COLOR.numero ? COLOR.letraDelNumero : tenue ? COLOR.claro : letraSobre(suyo));
      corrido += ancho;
    }
    textos += renglones(r.lineas, (corrido + x + w) / 2, y, ROTULO.alto, ROTULO.letra, letra);
    return etiqueta('g', {
      'data-rotulo': r.id, 'data-paso': pasos ? pasoAlPulsar(pasos, estado.pasoActual) : null, cursor: 'pointer',
    }, (pasos?.includes(estado.pasoActual ?? -1) ? cerco({ x, y, w, h }) : '') + (tenue
      // Debajo, el fondo del mapa: si no, lo que pasa por detrás taparía la letra
      ? caja({ x, y, w, h }, ROTULO.radio, { fill: COLOR.fondo }) + etiqueta('g', { opacity: OPACIDAD.rotulo }, recuadros) + etiqueta('g', { opacity: OPACIDAD.letra }, textos)
      : recuadros + textos));
  });
}

/** De los pasos de un rótulo, el primero o, si el actual es uno de ellos, el siguiente. Tras el último, otra vez el primero. */
const pasoAlPulsar = (pasos: readonly number[], actual: number | null): number =>
  pasos[actual === null ? 0 : (pasos.indexOf(actual) + 1) % pasos.length]!;

/** Claro, para que se vea sobre el mapa y sobre cualquier estado, y metido hacia dentro: el rótulo no ocupa más. */
function borde({ x, y, w, h }: Rect, estado: IdEstado): string {
  const { grosor, trazos } = BORDE[estado];
  return grosor ? caja({ x: x + grosor / 2, y: y + grosor / 2, w: w - grosor, h: h - grosor }, ROTULO.radio - grosor / 2, {
    fill: 'none', stroke: COLOR.claro, 'stroke-width': grosor, 'stroke-dasharray': trazos, 'stroke-linecap': trazos ? 'round' : null,
  }) : '';
}

/** Lo que rodea por fuera el rótulo del paso actual. Un paso sin flecha, como suele ser el primero, no se señala de otra forma. */
const cerco = ({ x, y, w, h }: Rect): string => {
  const g = ROTULO.actual;
  return caja({ x: x - g, y: y - g, w: w + 2 * g, h: h + 2 * g }, ROTULO.radio + g, { 'data-actual': '', fill: COLOR.actual });
};

/** De la pieza al borde del rótulo, si se ha separado de ella. */
function guia({ arbol, cajas, camara }: Escena, r: Rotulo): string {
  const [x, y] = anclaDe(arbol, cajas, camara, r.id, r.falta), { x: rx, y: ry, w, h } = rectDe(arbol, cajas, camara, r);
  const X = Math.max(rx, Math.min(x, rx + w)), Y = Math.max(ry, Math.min(y, ry + h));
  return Math.hypot(X - x, Y - y) <= ROTULO.guia ? '' : etiqueta('path', {
    'data-guia': r.id, d: `M${punto([x, y])}L${punto([X, Y])}`, fill: 'none', stroke: COLOR.claro, 'stroke-width': ROTULO.grosorGuia, 'pointer-events': 'none',
  });
}

/** Pulsar una píldora es pulsar su flecha. */
function dibujarPildoras(e: Escena, elegido: Id | null, ficha: Rect | null): string[] {
  return ponerPildoras(e.arbol, e.cajas, e.camara, e.estado, e.flechas, e.caminos, e.rotulos, e.ancho, e.alto, e.medir, ficha, e.fijas).map(p => {
    const f = e.flechas[p.flecha]!;
    return etiqueta('g', { 'data-flecha': claveDe(f), cursor: 'pointer' },
      caja(p, p.h / 2, { fill: COLOR.oscuro, stroke: estilo(f, e.estado, elegido).color, 'stroke-width': PILDORA.borde })
      + renglones([p.texto], p.x + p.w / 2, p.y, p.h, PILDORA.letra, COLOR.claro));
  });
}

interface Ficha { id: Id; lineas: string[]; rect: Rect }

function sitioDeLaFicha({ arbol, estado, cajas, camara, flechas, caminos, fijas, rotulos, botones, senalado, ancho, alto, medir }: Escena): Ficha | null {
  const id = senalado === null ? null : subir(arbol, cajas, senalado);
  if (id === null || !existe(arbol, estado, id)) return null;
  const pildoras = ponerPildoras(arbol, cajas, camara, estado, flechas.slice(0, fijas), caminos.slice(0, fijas), rotulos, ancho, alto, medir);
  const lineas = detalle(arbol, estado.version, id);
  return { id, lineas, rect: ponerFicha(arbol, cajas, camara, id, lineas, rotulos, botones, pildoras, ancho, alto, medir) };
}

/** Sin eventos: el ratón sigue estando sobre lo que hay debajo. */
function dibujarFicha({ id, lineas, rect }: Ficha): string {
  return etiqueta('g', { 'data-ficha': id, 'pointer-events': 'none' }, caja(rect, FICHA.radio, { fill: COLOR.oscuro, stroke: COLOR.claro })
    + renglones(lineas, rect.x + rect.w / 2, rect.y + FICHA.relleno / 2, FICHA.linea, FICHA.letra, COLOR.claro));
}

const caja = ({ x, y, w, h }: Rect, radio: number, atributos: Record<string, string | number | null>): string =>
  etiqueta('rect', { x: numero(x), y: numero(y), width: numero(w), height: numero(h), rx: numero(radio), ...atributos });

/** Centrados en `x`, uno por cada `alto` a partir de `y`. Con el peso con el que se mide el texto. */
const renglones = (lineas: readonly string[], x: number, y: number, alto: number, letra: number, color: string): string => lineas.map((linea, k) => etiqueta('text', {
  x: numero(x), y: numero(y + alto * (k + 0.5) + letra * 0.35), 'text-anchor': 'middle', 'font-family': FUENTE, 'font-size': letra, 'font-weight': 600, fill: color,
}, escapar(linea))).join('');

/** La letra que más se lee sobre ese color: la oscura o la clara. */
function letraSobre(color: string): string {
  const [r, g, b] = [1, 3, 5].map(i => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? COLOR.oscuro : COLOR.claro;
}

// --- Los botones ---

const SIGNO: Record<Boton['accion'], string> = (s => ({
  abrir: `M${-s} 0H${s}M0 ${-s}V${s}`,
  cerrar: `M${-s} 0H${s}`,
  centrar: `M${-s} 0a${s} ${s} 0 1 0 ${2 * s} 0a${s} ${s} 0 1 0 ${-2 * s} 0M-.5 0H.5`,
  esconder: `M${-s} ${-s}L${s} ${s}M${s} ${-s}L${-s} ${s}`,
}))(BOTON.signo);

/** Sin `data-id`, que es de las figuras: su carpeta va en `data-carpeta`. */
const boton = ({ id, accion, x, y }: Boton): string => etiqueta('g', {
  'data-accion': accion, 'data-carpeta': id, transform: `translate(${numero(x)} ${numero(y)})`, cursor: 'pointer',
}, etiqueta('circle', { r: BOTON.radio, fill: COLOR.boton, stroke: COLOR.canto })
  + etiqueta('path', { d: SIGNO[accion], fill: 'none', stroke: COLOR.claro, 'stroke-width': BOTON.trazo, 'stroke-linecap': 'round' }));

// --- El texto del SVG ---

/** Los atributos se escapan aquí; lo de dentro tiene que venir ya escapado. Un atributo `null` no sale. */
function etiqueta(nombre: string, atributos: Record<string, string | number | null>, dentro = ''): string {
  const a = Object.entries(atributos).filter(([, v]) => v !== null).map(([k, v]) => ` ${k}="${escapar(String(v))}"`).join('');
  return `<${nombre}${a}>${dentro}</${nombre}>`;
}
const ENTIDADES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapar = (texto: string): string => texto.replace(/[&<>"']/g, c => ENTIDADES[c]!);

const numero = (n: number): string => n.toFixed(1);
const punto = ([x, y]: Punto): string => `${numero(x)},${numero(y)}`;

/** `#rrggbb` con cada componente multiplicado por `parte`. */
const oscurecer = (color: string, parte: number): string =>
  '#' + [1, 3, 5].map(i => Math.round(parseInt(color.slice(i, i + 2), 16) * parte).toString(16).padStart(2, '0')).join('');
