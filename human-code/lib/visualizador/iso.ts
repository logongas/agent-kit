/** La proyección isométrica: del suelo a la pantalla, qué tapa cada edificio y dónde se pone la cámara. */
import type { Arbol, Id } from '../grafo/index.ts';
import { FIGURA, MOVIMIENTO, NOMBRE, ROTULO, alturaDe } from './ajustes.ts';
import type { Caja, Cajas, Camara, Fotograma, MedirTexto, Punto, Rect } from './tipos.ts';

export const proyectar = (c: Camara, x: number, y: number, z = 0): Punto =>
  [c.x + (x - y) * 0.866 * c.s, c.y + (x + y) * 0.5 * c.s - z * c.s];

/** Lo que sube desde el suelo. Una carpeta, 0: su canto cuelga hacia abajo. Un edificio a medio crecer, en proporción a su base. */
export function alto(arbol: Arbol, id: Id, c: Caja): number {
  if (c.figura !== 'edificio') return 0;
  const { mas, menos } = arbol.pieza(id).lineas;
  return alturaDe(mas + menos) * (c.w / FIGURA.lado);
}

/** ¿Tapa el edificio este punto del suelo? Lo tapa si al avanzar en (t, t, t) hacia el ojo se entra en él. */
export const tapa = (c: Caja, altura: number, x: number, y: number): boolean =>
  Math.min(altura, c.x + c.w - x, c.y + c.h - y) - Math.max(0, c.x - x, c.y - y) > 0.05;

/** La letra, en píxeles, del nombre escrito en el suelo de una carpeta abierta. 0 si saldría demasiado pequeña: no se escribe. */
export function letraDelSuelo(nombre: string, c: Caja, s: number, medir: MedirTexto): number {
  const largo = medir(nombre, 100) * 1.06 / 100; // en letras; va en negrita, que ocupa algo más de lo que se mide
  const letra = Math.min(NOMBRE.letra, (c.w - 0.9) / largo) * s;
  return letra < ROTULO.minSuelo ? 0 : letra;
}

/** El trozo de pantalla que ocupa ese nombre: cuatro esquinas, o ninguna si no se escribe. */
export function contornoDelNombre(nombre: string, c: Caja, camara: Camara, medir: MedirTexto): Punto[] {
  const letra = letraDelSuelo(nombre, c, camara.s, medir) / camara.s;
  if (!letra) return [];
  const x = c.x + NOMBRE.x, X = x + medir(nombre, 100) * 1.06 / 100 * letra, y = c.y + c.h - NOMBRE.y;
  return ([[x, y - 0.75 * letra], [X, y - 0.75 * letra], [X, y + 0.2 * letra], [x, y + 0.2 * letra]] as const).map(p => proyectar(camara, ...p));
}

/** ¿Tapa el rectángulo algo de esa figura convexa? Tocarse no cuenta, y de una figura sin esquinas no hay nada que tapar. */
export function pisa(r: Rect, figura: readonly Punto[]): boolean {
  const esquinas: Punto[] = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  // Si no se pisan, el lado de una de las dos tiene a cada una a un lado distinto
  const separa = (lados: readonly Punto[], otra: readonly Punto[]): boolean => lados.some(([ax, ay], k) => {
    const [bx, by] = lados[(k + 1) % lados.length]!, lado = ([x, y]: Punto): number => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    const suyos = lados.map(lado), ajenos = otra.map(lado);
    return Math.max(...suyos) <= Math.min(...ajenos) + 1e-6 || Math.max(...ajenos) <= Math.min(...suyos) + 1e-6;
  });
  return figura.length > 2 && !separa(esquinas, figura) && !separa(figura, esquinas);
}

/** El rectángulo de la pantalla que ocupa una figura. */
export function contornoDe(arbol: Arbol, camara: Camara, id: Id, c: Caja): Rect {
  const zs = [c.figura === 'edificio' ? 0 : -FIGURA.carpeta, alto(arbol, id, c)];
  const puntos = [c.x, c.x + c.w].flatMap(x => [c.y, c.y + c.h].flatMap(y => zs.map(z => proyectar(camara, x, y, z))));
  const xs = puntos.map(p => p[0]), ys = puntos.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** La cámara que centra esos nodos, con lo que lleven dentro. Si no se ve ninguno, todo el mapa. */
export function encajar(arbol: Arbol, cajas: Cajas, ids: 'todo' | readonly Id[], anchoMapa: number, altoMapa: number): Camara {
  const elegidos = new Set(ids === 'todo' ? [] : ids.flatMap(id => seVeEn(arbol, cajas, id)));
  const suelo: Camara = { s: 1, x: 0, y: 0 };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [id, c] of cajas) {
    if (elegidos.size && !arbol.ruta(id).some(i => elegidos.has(i))) continue;
    const r = contornoDe(arbol, suelo, id, c);
    x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x + r.w); y0 = Math.min(y0, r.y); y1 = Math.max(y1, r.y + r.h);
  }
  const maxima = MOVIMIENTO.escala[1]!;
  if (x0 === Infinity) return { s: maxima, x: anchoMapa / 2, y: altoMapa / 2 };
  // Al menos 1 px: el mapa puede medir 0 mientras la página se coloca.
  const hueco = (lado: number): number => Math.max(1, lado - 2 * MOVIMIENTO.margen);
  const s = Math.min(maxima, hueco(anchoMapa) / (x1 - x0), hueco(altoMapa) / (y1 - y0));
  return { s, x: anchoMapa / 2 - s * (x0 + x1) / 2, y: altoMapa / 2 - s * (y0 + y1) / 2 };
}

/** La cámara `factor` veces más cerca, con ese punto de la pantalla quieto. */
export function acercar(c: Camara, [x, y]: Punto, factor: number): Camara {
  // Al encajar un mapa grande se puede estar más lejos que la mínima: alejar ahí no hace nada, y acercar no da un salto
  const s = Math.min(MOVIMIENTO.escala[2]!, Math.max(Math.min(MOVIMIENTO.escala[0]!, c.s), c.s * factor)), r = s / c.s;
  return { s, x: x + (c.x - x) * r, y: y + (c.y - y) * r };
}

/** La cámara, a la misma escala, que deja la esquina cercana de una caja en el píxel en el que estaba antes de cambiar. */
export function sujetar(c: Camara, antes: Caja, ahora: Caja): Camara {
  const esquina = ({ x, y, w, h }: Caja): Punto => proyectar(c, x + w, y + h), [x, y] = esquina(antes), [X, Y] = esquina(ahora);
  return { s: c.s, x: c.x + x - X, y: c.y + y - Y };
}

/** Lo justo que hay que correr la cámara para que ese rectángulo se vea entero o, si no cabe, para que llene la ventana. */
export function asomar(r: Rect, ancho: number, alto: number): Punto {
  const correr = (desde: number, largo: number, ventana: number): number => {
    const a = MOVIMIENTO.asomar - desde, b = ventana - MOVIMIENTO.asomar - desde - largo;
    return Math.max(Math.min(a, b), Math.min(Math.max(a, b), 0));
  };
  return [correr(r.x, r.w, ancho), correr(r.y, r.h, alto)];
}

/** El más cercano de los que quedan a 45° o menos de esa dirección de la pantalla, o `null` si no hay ninguno. */
export function siguiente(puntos: ReadonlyMap<Id, Punto>, desde: Id, [dx, dy]: Punto): Id | null {
  const [x0, y0] = puntos.get(desde)!;
  let mejor: Id | null = null, menos = Infinity;
  for (const [id, [x, y]] of puntos) {
    const avanza = (x - x0) * dx + (y - y0) * dy, desvia = Math.abs((x - x0) * dy - (y - y0) * dx), lejos = Math.hypot(avanza, desvia);
    if (avanza <= 0 || desvia > avanza || lejos >= menos) continue;
    mejor = id;
    menos = lejos;
  }
  return mejor;
}

/**
 * Lo que se ve al animar, con `k` de 0 a 1: arranca y frena poco a poco. Solo salen las figuras de `hasta`; las que no estaban en
 * `desde` crecen desde el centro de la carpeta en la que están.
 */
export function fotograma(arbol: Arbol, desde: Fotograma, hasta: Fotograma, k: number): Fotograma {
  const parte = k * k * (3 - 2 * k), entre = (a: number, b: number): number => a + (b - a) * parte;
  const origen = (id: Id, c: Caja): Caja => {
    const estaba = desde.cajas.get(id);
    if (estaba) return estaba;
    const carpeta = arbol.ruta(id).findLast(i => desde.cajas.has(i)), { x, y, w, h } = desde.cajas.get(carpeta ?? '') ?? c;
    return { ...c, x: x + w / 2, y: y + h / 2, w: 0, h: 0 };
  };
  const cajas = new Map([...hasta.cajas].map(([id, c]) => {
    const o = origen(id, c);
    return [id, { figura: c.figura, x: entre(o.x, c.x), y: entre(o.y, c.y), w: entre(o.w, c.w), h: entre(o.h, c.h) }];
  }));
  const a = desde.camara, b = hasta.camara;
  return { cajas, camara: { s: entre(a.s, b.s), x: entre(a.x, b.x), y: entre(a.y, b.y) } };
}

/** El propio nodo o, si está dentro de una carpeta cerrada, esa carpeta. Nada, si no se ve o no existe. */
function seVeEn(arbol: Arbol, cajas: Cajas, id: Id): Id[] {
  if (!arbol.existe(id)) return [];
  return arbol.ruta(id).filter(i => i === id ? cajas.has(i) : cajas.get(i)?.figura === 'cerrada');
}
