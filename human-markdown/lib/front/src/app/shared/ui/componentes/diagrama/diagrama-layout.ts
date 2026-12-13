/*
 * Parte pura (sin DOM) del diagrama: capas, posiciones, rutas, puertos, etiquetas, resaltado, zoom y arrastre.
 * Es el port de `layeredGraph()` del prototipo. Ninguna función toca el navegador ni muta sus entradas.
 */

export interface Punto {
  x: number;
  y: number;
}

export interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Medidas = Record<string, { w: number; h: number }>;

export type Posiciones = Record<string, Caja>;

export interface AristaDiagrama {
  from: string;
  to: string;
  label?: string;
  labelBack?: string;
  both?: boolean;
  cls?: string;
  /** Multiplicidades UML en los extremos. */
  ends?: { from?: string; to?: string };
}

export type Lado = 'L' | 'R' | 'T' | 'B';
export type Relacion = 'right' | 'left' | 'below' | 'above';

export interface Ruta {
  /** Posición de la arista en la lista de entrada. */
  indice: number;
  arista: AristaDiagrama;
  kind: 'loop' | 'back' | Relacion;
  lados?: [Lado, Lado];
  pts?: [Punto, Punto];
}

/** Un tramo de una ruta: recta (`L`), cúbica (`C`) o cuadrática (`Q`). */
export type Segmento =
  | { tipo: 'L'; p0: Punto; p1: Punto }
  | { tipo: 'C'; p0: Punto; c1: Punto; c2: Punto; p1: Punto }
  | { tipo: 'Q'; p0: Punto; c: Punto; p1: Punto };

export interface PuntoEnRuta {
  x: number;
  y: number;
  /** Normal unitaria al trazado en ese punto (la tangente girada 90 grados). */
  nx: number;
  ny: number;
}

export interface Trazo {
  /** Atributo `d` del `<path>`. */
  d: string;
  segmentos: Segmento[];
  /** Hasta dónde llega la ruta si se sale de las cajas (bucles y rutas por debajo). */
  maxX?: number;
  maxY?: number;
}

export interface PosicionEtiquetas {
  /** Centro de la etiqueta de la arista. */
  etiqueta: Punto;
  /** Si es `true` la etiqueta cuelga a la derecha del punto y centrada en vertical (bucle en vertical). */
  lateral: boolean;
  /** Multiplicidades del extremo `from` y del extremo `to`. */
  extremos: [Punto, Punto];
}

export interface OpcionesProfundidad {
  roots?: string[];
  longest?: boolean;
}

export interface OpcionesHuecos {
  colGap: number;
  fitLabels?: boolean;
  vertical?: boolean;
}

export interface OpcionesColocacion {
  rowGap: number;
  pad: number;
  vertical?: boolean;
}

export interface OpcionesRutas {
  custom: boolean;
  backBelow?: boolean;
}

export interface ResultadoResaltado {
  /** Nodos a resaltar (el seleccionado y sus vecinos); vacío si no hay selección. */
  near: Set<string>;
  /** Una entrada por arista, en el mismo orden que las de entrada. */
  aristas: { on: boolean; dir: '' | 'fwd' | 'rev' }[];
}

export interface ResultadoMover {
  pos: Posiciones;
  /** Lo que se han apartado las demás cajas; quien arrastra debe sumarlo a su `origen` para los siguientes movimientos. */
  empuje: Punto;
}

const RADIO_ESQUINA = 14;
const SEPARACION_BACK = 18;
const MUESTRAS_CURVA = 24;
const DISTANCIA_MULTIPLICIDAD = 16;
const DESPLAZAMIENTO_MULTIPLICIDAD = 11;
const BORDE_AUTOSCROLL = 50;
const PASO_AUTOSCROLL = 14;
const ZOOM_MINIMO = 0.6;
/** Margen del lienzo alrededor del dibujo, si no se pide otro. */
export const PAD_DIAGRAMA = 30;

const LADOS_POR_RELACION: Record<Relacion, [Lado, Lado]> = {
  right: ['R', 'L'],
  left: ['L', 'R'],
  below: ['B', 'T'],
  above: ['T', 'B'],
};

const centroX = (b: Caja): number => b.x + b.w / 2;
const centroY = (b: Caja): number => b.y + b.h / 2;

/* ------------------------------------------------------------------ */
/* Capas y posiciones iniciales                                        */
/* ------------------------------------------------------------------ */

/** Capa de cada nodo: BFS desde las raíces o, con `longest`, por el camino más largo (grafos sin ciclos). */
export function calcularProfundidad(
  ids: string[],
  aristas: AristaDiagrama[],
  opciones: OpcionesProfundidad = {},
): Record<string, number> {
  const conocidos = new Set(ids);
  const roots =
    opciones.roots ?? ids.filter((id) => !aristas.some((a) => a.to === id && a.from !== id));
  const salientes = new Map<string, string[]>();
  for (const a of aristas) {
    const lista = salientes.get(a.from);
    if (lista) lista.push(a.to);
    else salientes.set(a.from, [a.to]);
  }

  const alcanzado = new Map<string, number>();
  const cola = [...roots];
  roots.forEach((r) => alcanzado.set(r, 0));
  for (let i = 0; i < cola.length; i++) {
    const id = cola[i];
    const nivel = alcanzado.get(id) ?? 0;
    for (const to of salientes.get(id) ?? []) {
      if (!conocidos.has(to) || alcanzado.has(to)) continue;
      alcanzado.set(to, nivel + 1);
      cola.push(to);
    }
  }

  const depth: Record<string, number> = {};
  ids.forEach((id) => (depth[id] = alcanzado.get(id) ?? 0));

  if (opciones.longest) {
    for (let i = 0; i < ids.length; i++) {
      for (const a of aristas) {
        if (a.from === a.to || !conocidos.has(a.from) || !conocidos.has(a.to)) continue;
        depth[a.to] = Math.max(depth[a.to], depth[a.from] + 1);
      }
    }
  }
  return depth;
}

/** Los nodos de cada capa, respetando el orden de `ids`. Las capas vacías son `[]` (no hay huecos en el array). */
export function agruparCapas(ids: string[], depth: Record<string, number>): string[][] {
  let ultima = -1;
  for (const id of ids) ultima = Math.max(ultima, depth[id] ?? 0);
  const capas: string[][] = Array.from({ length: ultima + 1 }, () => []);
  for (const id of ids) capas[depth[id] ?? 0].push(id);
  return capas;
}

/** Separación tras cada capa: `colGap`, o lo que pida la etiqueta más grande entre dos capas contiguas. */
export function calcularHuecos(
  capas: string[][],
  depth: Record<string, number>,
  aristas: AristaDiagrama[],
  opciones: OpcionesHuecos,
  medirEtiqueta: (arista: AristaDiagrama) => { w: number; h: number },
): number[] {
  const huecos = capas.map(() => opciones.colGap);
  if (!opciones.fitLabels) return huecos;
  for (const a of aristas) {
    const desde = depth[a.from];
    const hasta = depth[a.to];
    if (desde === undefined || hasta === undefined || hasta !== desde + 1 || desde >= huecos.length) continue;
    const m = a.label ? medirEtiqueta(a) : { w: 0, h: 0 };
    huecos[desde] = Math.max(huecos[desde], opciones.vertical ? m.h + 40 : m.w + 50);
  }
  return huecos;
}

/** Posición inicial de cada caja: capa a capa (columnas, o filas en vertical), cada capa centrada respecto a la más alta. */
export function colocarCapas(
  capas: string[][],
  medidas: Medidas,
  huecos: number[],
  opciones: OpcionesColocacion,
): Posiciones {
  const vertical = !!opciones.vertical;
  const medida = (id: string) => medidas[id] ?? { w: 0, h: 0 };
  const grosor = (id: string) => (vertical ? medida(id).h : medida(id).w);
  const largo = (id: string) => (vertical ? medida(id).w : medida(id).h);

  const anchoCapa = capas.map((c) => c.reduce((m, id) => Math.max(m, grosor(id)), 0));
  const altoCapa = capas.map(
    (c) => c.reduce((s, id) => s + largo(id), 0) + opciones.rowGap * Math.max(0, c.length - 1),
  );
  const alto = altoCapa.reduce((m, h) => Math.max(m, h), 0);

  const pos: Posiciones = {};
  let x = opciones.pad;
  capas.forEach((capa, i) => {
    let y = opciones.pad + (alto - altoCapa[i]) / 2;
    for (const id of capa) {
      const { w, h } = medida(id);
      pos[id] = vertical
        ? { x: y, y: x + (anchoCapa[i] - h) / 2, w, h }
        : { x: x + (anchoCapa[i] - w) / 2, y, w, h };
      y += largo(id) + opciones.rowGap;
    }
    x += anchoCapa[i] + (huecos[i] ?? 0);
  });
  return pos;
}

/** Mezcla las posiciones guardadas (solo `x` e `y`) sobre las automáticas. `custom` es que haya alguna guardada. */
export function combinarGuardadas(
  pos: Posiciones,
  guardadas: Record<string, Punto> | null | undefined,
): { pos: Posiciones; custom: boolean } {
  const nueva: Posiciones = {};
  for (const id of Object.keys(pos)) {
    const g = guardadas?.[id];
    nueva[id] = g ? { ...pos[id], x: g.x, y: g.y } : { ...pos[id] };
  }
  return { pos: nueva, custom: !!guardadas && Object.keys(guardadas).length > 0 };
}

/* ------------------------------------------------------------------ */
/* Rutas                                                               */
/* ------------------------------------------------------------------ */

/**
 * Lado por el que se unen dos cajas: el que mira hacia la otra. Si están más separadas en horizontal que en vertical
 * (y más de 24 px), la flecha sale por un lateral; si no, por arriba o por abajo.
 */
export function relacionCajas(a: Caja, b: Caja): Relacion {
  const gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  if (gx > 24 && gx >= gy) return centroX(b) > centroX(a) ? 'right' : 'left';
  return centroY(b) >= centroY(a) ? 'below' : 'above';
}

/** ¿Una vertical en `x`, entre `y1` e `y2`, atraviesa alguna caja (salvo las de `ignorar`)? */
export function cruzaCaja(pos: Posiciones, x: number, y1: number, y2: number, ignorar: string[]): boolean {
  return Object.entries(pos).some(
    ([id, o]) =>
      !ignorar.includes(id) &&
      x > o.x &&
      x < o.x + o.w &&
      Math.max(y1, y2) > o.y &&
      Math.min(y1, y2) < o.y + o.h,
  );
}

/** Altura (y) a la que corre horizontalmente una ruta por debajo entre las cajas `a` y `b`, sin escalonar. */
function nivelPorDebajo(a: Caja, b: Caja, pos: Posiciones): number {
  const x1 = centroX(a) - 12;
  const x2 = centroX(b) + 12;
  const lo = Math.min(x1, x2);
  const hi = Math.max(x1, x2);
  let bajo = Math.max(a.y + a.h, b.y + b.h);
  for (const o of Object.values(pos)) if (o.x < hi && o.x + o.w > lo) bajo = Math.max(bajo, o.y + o.h);
  return bajo + 30;
}

/** ¿Puede la arista volver atrás por debajo? Solo con colocación automática, si no es `both` y nada la tapa. */
export function puedeRutaPorDebajo(
  arista: AristaDiagrama,
  a: Caja,
  b: Caja,
  pos: Posiciones,
  opciones: OpcionesRutas,
): boolean {
  if (opciones.custom || !opciones.backBelow || arista.both) return false;
  const x1 = centroX(a) - 12;
  const x2 = centroX(b) + 12;
  const bajo = nivelPorDebajo(a, b, pos);
  return (
    !cruzaCaja(pos, x1, a.y + a.h, bajo, [arista.from]) && !cruzaCaja(pos, x2, b.y + b.h, bajo, [arista.to])
  );
}

/** El tipo de ruta de cada arista (descarta las que apuntan a una caja que no existe). */
export function elegirRutas(aristas: AristaDiagrama[], pos: Posiciones, opciones: OpcionesRutas): Ruta[] {
  const rutas: Ruta[] = [];
  aristas.forEach((arista, indice) => {
    const a = pos[arista.from];
    const b = pos[arista.to];
    if (!a || !b) return;
    if (arista.from === arista.to) {
      rutas.push({ indice, arista, kind: 'loop' });
      return;
    }
    const rel = relacionCajas(a, b);
    if (rel === 'left' && puedeRutaPorDebajo(arista, a, b, pos, opciones)) {
      rutas.push({ indice, arista, kind: 'back' });
      return;
    }
    rutas.push({ indice, arista, kind: rel, lados: LADOS_POR_RELACION[rel] });
  });
  return rutas;
}

/** Reparte los enganches de cada lado de cada caja, ordenados por la posición del otro extremo. */
export function repartirPuertos(rutas: Ruta[], pos: Posiciones): Ruta[] {
  interface Enganche {
    ruta: number;
    extremo: 0 | 1;
    otro: number;
  }
  const puertos = new Map<string, { caja: Caja; lado: Lado; lista: Enganche[] }>();
  const anyadir = (id: string, lado: Lado, enganche: Enganche) => {
    const clave = id + lado;
    let puerto = puertos.get(clave);
    if (!puerto) {
      puerto = { caja: pos[id], lado, lista: [] };
      puertos.set(clave, puerto);
    }
    puerto.lista.push(enganche);
  };

  rutas.forEach((r, i) => {
    if (!r.lados) return;
    const a = pos[r.arista.from];
    const b = pos[r.arista.to];
    const [l1, l2] = r.lados;
    anyadir(r.arista.from, l1, { ruta: i, extremo: 0, otro: 'LR'.includes(l1) ? centroY(b) : centroX(b) });
    anyadir(r.arista.to, l2, { ruta: i, extremo: 1, otro: 'LR'.includes(l2) ? centroY(a) : centroX(a) });
  });

  const puntos: [Punto | undefined, Punto | undefined][] = rutas.map(() => [undefined, undefined]);
  for (const { caja: b, lado, lista } of puertos.values()) {
    lista.sort((u, v) => u.otro - v.otro);
    lista.forEach((p, i) => {
      const f = lista.length === 1 ? 0.5 : (i + 0.5) / lista.length;
      let pt: Punto;
      if (lado === 'L' || lado === 'R') {
        const top = b.y + Math.min(30, b.h * 0.3);
        const span = b.y + b.h - 10 - top;
        pt = { x: lado === 'L' ? b.x : b.x + b.w, y: lista.length === 1 ? centroY(b) : top + span * f };
      } else {
        const left = b.x + 20;
        const span = b.w - 40;
        pt = { x: left + span * f, y: lado === 'T' ? b.y : b.y + b.h };
      }
      puntos[p.ruta][p.extremo] = pt;
    });
  }

  return rutas.map((r, i) => {
    const [p1, p2] = puntos[i];
    return p1 && p2 ? { ...r, pts: [p1, p2] as [Punto, Punto] } : { ...r };
  });
}

/** Punto central del lado de una caja (para rutas a las que no se han repartido puertos). */
function puntoDeLado(b: Caja, lado: Lado): Punto {
  switch (lado) {
    case 'L':
      return { x: b.x, y: centroY(b) };
    case 'R':
      return { x: b.x + b.w, y: centroY(b) };
    case 'T':
      return { x: centroX(b), y: b.y };
    case 'B':
      return { x: centroX(b), y: b.y + b.h };
  }
}

/** El `d` del `<path>` y los segmentos de una ruta. `backN` es el número de rutas `back` anteriores (para escalonarlas). */
export function trazarRuta(
  ruta: Ruta,
  pos: Posiciones,
  opciones: { vertical?: boolean; backN?: number } = {},
): Trazo {
  const { arista } = ruta;
  const a = pos[arista.from];
  const b = pos[arista.to];

  if (ruta.kind === 'loop') {
    if (opciones.vertical) {
      // en vertical, abajo pasan las flechas: el bucle va por la derecha
      const c = centroY(a);
      const x0 = a.x + a.w;
      const p0 = { x: x0, y: c - 10 };
      const c1 = { x: x0 + 50, y: c - 40 };
      const c2 = { x: x0 + 50, y: c + 40 };
      const p1 = { x: x0, y: c + 10 };
      return {
        d: `M${p0.x},${p0.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p1.x},${p1.y}`,
        segmentos: [{ tipo: 'C', p0, c1, c2, p1 }],
        maxX: x0 + 40,
      };
    }
    const c = centroX(a);
    const y0 = a.y + a.h;
    const p0 = { x: c - 14, y: y0 };
    const c1 = { x: c - 40, y: y0 + 46 };
    const c2 = { x: c + 40, y: y0 + 46 };
    const p1 = { x: c + 14, y: y0 };
    return {
      d: `M${p0.x},${p0.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p1.x},${p1.y}`,
      segmentos: [{ tipo: 'C', p0, c1, c2, p1 }],
      maxY: y0 + 40,
    };
  }

  if (ruta.kind === 'back') {
    // navegación hacia atrás: baja, cruza por debajo de las cajas y sube
    const x1 = centroX(a) - 12;
    const y1 = a.y + a.h;
    const x2 = centroX(b) + 12;
    const y2 = b.y + b.h;
    const low = nivelPorDebajo(a, b, pos) + (opciones.backN ?? 0) * SEPARACION_BACK;
    const rr = RADIO_ESQUINA;
    const dir = x2 < x1 ? -1 : 1;
    const segmentos: Segmento[] = [
      { tipo: 'L', p0: { x: x1, y: y1 }, p1: { x: x1, y: low - rr } },
      { tipo: 'Q', p0: { x: x1, y: low - rr }, c: { x: x1, y: low }, p1: { x: x1 + dir * rr, y: low } },
      { tipo: 'L', p0: { x: x1 + dir * rr, y: low }, p1: { x: x2 - dir * rr, y: low } },
      { tipo: 'Q', p0: { x: x2 - dir * rr, y: low }, c: { x: x2, y: low }, p1: { x: x2, y: low - rr } },
      { tipo: 'L', p0: { x: x2, y: low - rr }, p1: { x: x2, y: y2 } },
    ];
    const d =
      `M${x1},${y1} L${x1},${low - rr} Q${x1},${low} ${x1 + dir * rr},${low} ` +
      `L${x2 - dir * rr},${low} Q${x2},${low} ${x2},${low - rr} L${x2},${y2}`;
    return { d, segmentos, maxY: low + 12 };
  }

  const lados = ruta.lados ?? LADOS_POR_RELACION[ruta.kind];
  const [p1, p2] = ruta.pts ?? [puntoDeLado(a, lados[0]), puntoDeLado(b, lados[1])];
  let c1: Punto;
  let c2: Punto;
  if (ruta.kind === 'right' || ruta.kind === 'left') {
    const s = ruta.kind === 'right' ? 1 : -1;
    const dx = Math.max(40, Math.abs(p2.x - p1.x) / 2) * s;
    c1 = { x: p1.x + dx, y: p1.y };
    c2 = { x: p2.x - dx, y: p2.y };
  } else {
    const s = ruta.kind === 'below' ? 1 : -1;
    const dy = Math.max(30, Math.abs(p2.y - p1.y) / 2) * s;
    c1 = { x: p1.x, y: p1.y + dy };
    c2 = { x: p2.x, y: p2.y - dy };
  }
  return {
    d: `M${p1.x},${p1.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`,
    segmentos: [{ tipo: 'C', p0: p1, c1, c2, p1: p2 }],
  };
}

/* ------------------------------------------------------------------ */
/* Medir la ruta (sustituye a getTotalLength / getPointAtLength)       */
/* ------------------------------------------------------------------ */

/** Polilínea que aproxima el trazado: las rectas tal cual y las curvas en `MUESTRAS_CURVA` tramos. */
function polilinea(segmentos: Segmento[]): Punto[] {
  const puntos: Punto[] = [];
  for (const s of segmentos) {
    if (puntos.length === 0) puntos.push(s.p0);
    if (s.tipo === 'L') {
      puntos.push(s.p1);
      continue;
    }
    for (let i = 1; i <= MUESTRAS_CURVA; i++) {
      const t = i / MUESTRAS_CURVA;
      const u = 1 - t;
      if (s.tipo === 'C') {
        puntos.push({
          x: u * u * u * s.p0.x + 3 * u * u * t * s.c1.x + 3 * u * t * t * s.c2.x + t * t * t * s.p1.x,
          y: u * u * u * s.p0.y + 3 * u * u * t * s.c1.y + 3 * u * t * t * s.c2.y + t * t * t * s.p1.y,
        });
      } else {
        puntos.push({
          x: u * u * s.p0.x + 2 * u * t * s.c.x + t * t * s.p1.x,
          y: u * u * s.p0.y + 2 * u * t * s.c.y + t * t * s.p1.y,
        });
      }
    }
  }
  return puntos;
}

/** Longitud aproximada de la ruta. */
export function longitudRuta(segmentos: Segmento[]): number {
  const p = polilinea(segmentos);
  let total = 0;
  for (let i = 1; i < p.length; i++) total += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
  return total;
}

/** El punto a `distancia` del inicio de la ruta (se limita a `[0, longitud]`) y la normal en él. */
export function puntoEnRuta(segmentos: Segmento[], distancia: number): PuntoEnRuta {
  const p = polilinea(segmentos);
  if (p.length === 0) return { x: 0, y: 0, nx: 0, ny: 0 };
  if (p.length === 1) return { x: p[0].x, y: p[0].y, nx: 0, ny: 0 };

  let resto = Math.max(0, distancia);
  let tramo = 1;
  for (; tramo < p.length - 1; tramo++) {
    const largo = Math.hypot(p[tramo].x - p[tramo - 1].x, p[tramo].y - p[tramo - 1].y);
    if (resto <= largo) break;
    resto -= largo;
  }
  const a = p[tramo - 1];
  const b = p[tramo];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const largo = Math.hypot(dx, dy);
  const t = largo === 0 ? 0 : Math.min(1, resto / largo);
  return {
    x: a.x + dx * t,
    y: a.y + dy * t,
    nx: largo === 0 ? 0 : -dy / largo,
    ny: largo === 0 ? 0 : dx / largo,
  };
}

/** Dónde van la etiqueta de la arista (en el punto medio) y las multiplicidades (a 16 px de cada extremo, hacia un lado). */
export function posicionEtiquetas(
  ruta: Ruta,
  trazo: Pick<Trazo, 'segmentos'>,
  opciones: { vertical?: boolean } = {},
): PosicionEtiquetas {
  const total = longitudRuta(trazo.segmentos);
  const medio = puntoEnRuta(trazo.segmentos, total / 2);
  const lateral = ruta.kind === 'loop' && !!opciones.vertical;
  const etiqueta = { x: lateral ? medio.x + 6 : medio.x, y: medio.y };

  const extremo = (distancia: number, signo: 1 | -1): Punto => {
    const q = puntoEnRuta(trazo.segmentos, distancia);
    return {
      x: q.x + signo * q.nx * DESPLAZAMIENTO_MULTIPLICIDAD,
      y: q.y + signo * q.ny * DESPLAZAMIENTO_MULTIPLICIDAD - 3,
    };
  };
  return {
    etiqueta,
    lateral,
    // al final de la ruta el prototipo mira hacia atrás, así que la normal se invierte
    extremos: [
      extremo(DISTANCIA_MULTIPLICIDAD, 1),
      extremo(total - DISTANCIA_MULTIPLICIDAD, total - DISTANCIA_MULTIPLICIDAD < total / 2 ? 1 : -1),
    ],
  };
}

/** Tamaño del lienzo: lo que ocupan las cajas y las rutas que se salen, más `pad`. */
export function calcularLienzo(
  pos: Posiciones,
  extras: { maxX?: number; maxY?: number }[],
  pad: number,
): { ancho: number; alto: number } {
  let maxX = 0;
  let maxY = 0;
  for (const b of Object.values(pos)) {
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  for (const e of extras) {
    if (e.maxX !== undefined) maxX = Math.max(maxX, e.maxX);
    if (e.maxY !== undefined) maxY = Math.max(maxY, e.maxY);
  }
  return { ancho: maxX + pad, alto: maxY + pad };
}

/* ------------------------------------------------------------------ */
/* Resaltado, zoom y arrastre                                          */
/* ------------------------------------------------------------------ */

/**
 * Qué aristas y nodos resaltar al seleccionar `id`. En modo `directional` solo se activan las que salen de `id`
 * (`fwd`) y las `both` que llegan a él (`rev`).
 */
export function calcularResaltado(
  id: string | null,
  aristas: AristaDiagrama[],
  opciones: { directional?: boolean } = {},
): ResultadoResaltado {
  const near = new Set<string>();
  if (id) near.add(id);
  const resultado = aristas.map((a) => {
    let on = false;
    let dir: '' | 'fwd' | 'rev' = '';
    if (!id) return { on, dir };
    if (opciones.directional) {
      if (a.from === id) {
        on = true;
        dir = 'fwd';
        near.add(a.to);
      } else if (a.both && a.to === id) {
        on = true;
        dir = 'rev';
        near.add(a.from);
      }
    } else if (a.from === id || a.to === id) {
      on = true;
      near.add(a.from);
      near.add(a.to);
    }
    return { on, dir };
  });
  return { near, aristas: resultado };
}

/** Zoom para que quepa: nunca por debajo de 0,6; 1 si ya cabe o si `fit` es falso. */
export function calcularZoom(ancho: number, disponible: number, fit = true): number {
  if (!fit || disponible <= 0 || ancho <= disponible) return 1;
  return Math.max(ZOOM_MINIMO, disponible / ancho);
}

/**
 * Mueve la caja `id` desde `origen` (su posición al empezar a arrastrar) `delta` píxeles de pantalla. Si se sale por la
 * izquierda o por arriba, las demás cajas se apartan para que nada quede en negativo.
 */
export function moverCaja(
  pos: Posiciones,
  id: string,
  origen: Punto,
  delta: Punto,
  zoom: number,
): ResultadoMover {
  const z = zoom || 1;
  let nx = origen.x + delta.x / z;
  let ny = origen.y + delta.y / z;
  const empuje = { x: Math.max(0, -nx), y: Math.max(0, -ny) };
  nx += empuje.x;
  ny += empuje.y;

  const nueva: Posiciones = {};
  for (const k of Object.keys(pos)) {
    nueva[k] =
      k === id ? { ...pos[k], x: nx, y: ny } : { ...pos[k], x: pos[k].x + empuje.x, y: pos[k].y + empuje.y };
  }
  return { pos: nueva, empuje };
}

/** Las posiciones a guardar: redondeadas y sin tamaño. */
export function normalizarPosiciones(pos: Posiciones): Record<string, Punto> {
  const salida: Record<string, Punto> = {};
  for (const [id, b] of Object.entries(pos)) salida[id] = { x: Math.round(b.x), y: Math.round(b.y) };
  return salida;
}

/** Distancia (px del lienzo) de la caja más alta al borde de arriba tras «Centrar». */
export const ARRIBA_CENTRAR = 80;

/**
 * «Centrar»: mueve todas las cajas lo mismo para que la de más a la izquierda quede a `pad` del borde (como el lienzo
 * acaba `pad` después de la de más a la derecha, el dibujo queda centrado en horizontal) y la más alta a `arriba` del
 * borde de arriba. No cambia las posiciones relativas.
 */
export function centrarPosiciones(
  pos: Record<string, Punto>,
  pad = PAD_DIAGRAMA,
  arriba = ARRIBA_CENTRAR,
): Record<string, Punto> {
  const puntos = Object.values(pos);
  if (puntos.length === 0) return { ...pos };
  const dx = pad - Math.min(...puntos.map((p) => p.x));
  const dy = arriba - Math.min(...puntos.map((p) => p.y));
  return Object.fromEntries(
    Object.entries(pos).map(([id, p]) => [id, { x: Math.round(p.x + dx), y: Math.round(p.y + dy) }]),
  );
}

/** Hacia dónde desplazarse al arrastrar cerca de un borde: horizontal en el contenedor, vertical en la ventana. */
export function direccionAutoScroll(
  cx: number,
  cy: number,
  rect: { left: number; right: number },
  altoVentana: number,
): { hx: number; vy: number } {
  const hx = cx > rect.right - BORDE_AUTOSCROLL ? PASO_AUTOSCROLL : cx < rect.left + BORDE_AUTOSCROLL ? -PASO_AUTOSCROLL : 0;
  const vy = cy > altoVentana - BORDE_AUTOSCROLL ? PASO_AUTOSCROLL : cy < BORDE_AUTOSCROLL ? -PASO_AUTOSCROLL : 0;
  return { hx, vy };
}

/* ------------------------------------------------------------------ */
/* Todo junto                                                          */
/* ------------------------------------------------------------------ */

export interface OpcionesDiagrama {
  colGap?: number;
  rowGap?: number;
  pad?: number;
  roots?: string[];
  longest?: boolean;
  vertical?: boolean;
  fitLabels?: boolean;
  backBelow?: boolean;
}

export interface EntradaDiagrama {
  ids: string[];
  aristas: AristaDiagrama[];
  /** Tamaño de cada caja, medido por quien llama. */
  medidas: Medidas;
  /** Posiciones guardadas; vacío o `null` es colocación automática. */
  guardadas?: Record<string, Punto> | null;
  opciones?: OpcionesDiagrama;
  /** Tamaño de la etiqueta de una arista (solo se llama si tiene `label`). */
  medirEtiqueta?: (arista: AristaDiagrama) => { w: number; h: number };
}

export interface RutaCalculada extends Ruta {
  d: string;
  segmentos: Segmento[];
  /** Solo si la arista tiene `label`. */
  etiqueta?: Punto;
  /** Solo con `etiqueta`: ver `PosicionEtiquetas.lateral`. */
  etiquetaLateral?: boolean;
  /** Solo si la arista tiene `ends`: multiplicidades de los extremos `from` y `to`. */
  extremos?: [Punto, Punto];
}

export interface DiagramaCalculado {
  pos: Posiciones;
  rutas: RutaCalculada[];
  huecos: number[];
  ancho: number;
  alto: number;
  custom: boolean;
}

/** Encadena todo el cálculo: capas, posiciones, rutas con su trazo, etiquetas y tamaño del lienzo. */
export function calcularDiagrama(entrada: EntradaDiagrama): DiagramaCalculado {
  const { ids, aristas, medidas } = entrada;
  const op = entrada.opciones ?? {};
  const colGap = op.colGap ?? 90;
  const rowGap = op.rowGap ?? 28;
  const pad = op.pad ?? PAD_DIAGRAMA;
  const vertical = !!op.vertical;
  const medirEtiqueta = entrada.medirEtiqueta ?? (() => ({ w: 0, h: 0 }));

  const depth = calcularProfundidad(ids, aristas, { roots: op.roots, longest: op.longest });
  const capas = agruparCapas(ids, depth);
  const huecos = calcularHuecos(capas, depth, aristas, { colGap, fitLabels: op.fitLabels, vertical }, medirEtiqueta);
  const automaticas = colocarCapas(capas, medidas, huecos, { rowGap, pad, vertical });
  const { pos, custom } = combinarGuardadas(automaticas, entrada.guardadas);

  const opcionesRutas = { custom, backBelow: op.backBelow };
  const rutas = repartirPuertos(elegirRutas(aristas, pos, opcionesRutas), pos);

  let backN = 0;
  const extras: { maxX?: number; maxY?: number }[] = [];
  const calculadas = rutas.map((ruta): RutaCalculada => {
    const trazo = trazarRuta(ruta, pos, { vertical, backN });
    if (ruta.kind === 'back') backN++;
    const extra: { maxX?: number; maxY?: number } = { maxX: trazo.maxX, maxY: trazo.maxY };
    const calculada: RutaCalculada = { ...ruta, d: trazo.d, segmentos: trazo.segmentos };
    if (ruta.arista.label || ruta.arista.ends) {
      const p = posicionEtiquetas(ruta, trazo, { vertical });
      if (ruta.arista.label) {
        calculada.etiqueta = p.etiqueta;
        calculada.etiquetaLateral = p.lateral;
        if (p.lateral) extra.maxX = Math.max(extra.maxX ?? 0, p.etiqueta.x + medirEtiqueta(ruta.arista).w);
      }
      if (ruta.arista.ends) calculada.extremos = p.extremos;
    }
    extras.push(extra);
    return calculada;
  });

  const { ancho, alto } = calcularLienzo(pos, extras, pad);
  return { pos, rutas: calculadas, huecos, ancho, alto, custom };
}
