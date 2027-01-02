/** Por dónde va cada flecha: el camino más barato por una cuadrícula del suelo. Lo que cuesta cada cosa está en COSTE. */
import type { Arbol, Id } from '../grafo/index.ts';
import { COSTE, HUECO } from './ajustes.ts';
import { alto, tapa } from './iso.ts';
import type { Caja, Cajas, Camino, Flecha, Punto } from './tipos.ts';

// Las cuatro direcciones: derecha, abajo, izquierda y arriba. Las pares son horizontales; la contraria de d es (d + 2) % 4
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
const PRIMERO: Record<Flecha['papel'], number> = { paso: 0, acompaña: 1, comparar: 1, relacion: 2 };

/** Un camino por flecha, en su orden. Los de `ya`, trazados con las mismas cajas, se esquivan y no cambian. */
export function trazar(arbol: Arbol, cajas: Cajas, flechas: readonly Flecha[], ya: readonly Camino[] = []): Camino[] {
  const caminos: Camino[] = flechas.map(() => null);
  if (!cajas.size || !flechas.length) return caminos;
  const suelo = prepararSuelo(arbol, cajas);
  for (const camino of ya) if (camino) ocupar(suelo, camino);

  // Las primeras se llevan el mejor camino: los pasos, luego `extra` y luego el resto; en cada grupo, de corta a larga
  const turnos = flechas.flatMap((f, k) => {
    const a = cajas.get(f.de), b = cajas.get(f.a);
    return a && b ? [{ f, k, a, b, largo: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) }] : [];
  }).sort((p, q) => PRIMERO[p.f.papel] - PRIMERO[q.f.papel] || p.largo - q.largo);

  const buscar = buscador(arbol, suelo);
  for (const { f, k, a, b } of turnos) {
    const camino = buscar(f, a, b);
    if (!camino) continue;
    ocupar(suelo, camino);
    const entero = retroceder(camino, b, alto(arbol, f.a, b));
    // Un ciclo tiene punta en los dos lados. En las demás, el origen sale de detrás de su edificio
    caminos[k] = f.ciclo ? retroceder(entero.toReversed(), a, alto(arbol, f.de, a)).toReversed() : entero;
  }
  return caminos;
}

interface Suelo {
  celda: number;
  nx: number;
  ny: number;
  x0: number;
  y0: number;
  /** Lo que cuesta entrar en cada celda, sin contar las flechas. */
  coste: Float64Array;
  /** De qué edificio o carpeta cerrada es cada celda: su número, o -1. */
  dueno: Int32Array;
  numero: ReadonlyMap<Id, number>;
  /** Por dónde pasa ya otra flecha, en horizontal y en vertical. */
  horizontal: Uint8Array;
  vertical: Uint8Array;
}

const columna = (s: Suelo, x: number): number => Math.round((x - s.x0) / s.celda);
const fila = (s: Suelo, y: number): number => Math.round((y - s.y0) / s.celda);

function prepararSuelo(arbol: Arbol, cajas: Cajas): Suelo {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cajas.values()) {
    x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); x1 = Math.max(x1, c.x + c.w); y1 = Math.max(y1, c.y + c.h);
  }
  x0 -= COSTE.margen; y0 -= COSTE.margen; x1 += COSTE.margen; y1 += COSTE.margen;
  const celdas = (largo: number, celda: number): number => Math.ceil(largo / celda) + 1;
  const muchas = celdas(x1 - x0, COSTE.celda) * celdas(y1 - y0, COSTE.celda) > COSTE.celdasMax;
  const celda = muchas ? COSTE.celdaGrande : COSTE.celda;
  const nx = celdas(x1 - x0, celda), ny = celdas(y1 - y0, celda), total = nx * ny;
  const numero = new Map([...cajas.keys()].map((id, k) => [id, k]));
  const s: Suelo = {
    celda, nx, ny, x0, y0, numero, coste: new Float64Array(total).fill(celda), dueno: new Int32Array(total).fill(-1),
    horizontal: new Uint8Array(total), vertical: new Uint8Array(total),
  };

  const enCada = (x: number, y: number, w: number, h: number, hacer: (c: number, x: number, y: number) => void): void => {
    for (let j = Math.max(0, fila(s, y)); j <= Math.min(ny - 1, fila(s, y + h)); j++)
      for (let i = Math.max(0, columna(s, x)); i <= Math.min(nx - 1, columna(s, x + w)); i++) hacer(j * nx + i, x0 + i * celda, y0 + j * celda);
  };
  for (const [id, c] of cajas) {
    if (c.figura === 'abierta') { // solo estorba su nombre, escrito en el suelo
      enCada(c.x, c.y + c.h - HUECO.nombre + 0.1, Math.min(c.w, 4), 0.6, z => { s.coste[z]! += COSTE.nombre * celda; });
      continue;
    }
    const z = alto(arbol, id, c);
    enCada(c.x - z, c.y - z, c.w + z, c.h + z, (k, x, y) => { if (tapa(c, z, x, y)) s.coste[k]! += COSTE.sombra * celda; });
    enCada(c.x - 0.1, c.y - 0.1, c.w + 0.2, c.h + 0.2, k => { s.coste[k]! += COSTE.junto * celda; });
    enCada(c.x, c.y, c.w, c.h, k => { s.dueno[k] = numero.get(id)!; });
  }
  return s;
}

/** Apunta por qué celdas pasa un camino. */
function ocupar(s: Suelo, camino: readonly Punto[]): void {
  for (let k = 1; k < camino.length; k++) {
    const [xa, ya] = camino[k - 1]!, [xb, yb] = camino[k]!;
    const tumbada = Math.abs(xb - xa) > Math.abs(yb - ya), por = tumbada ? s.horizontal : s.vertical;
    const ia = columna(s, Math.min(xa, xb)), ib = columna(s, Math.max(xa, xb)), ja = fila(s, Math.min(ya, yb)), jb = fila(s, Math.max(ya, yb));
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) por[j * s.nx + i] = 1;
  }
}

/** A*. Cada estado es una celda y la dirección en que se llega a ella: `celda * 4 + dirección`. */
function buscador(arbol: Arbol, s: Suelo): (f: Flecha, a: Caja, b: Caja) => Punto[] | null {
  const { nx, ny, celda, horizontal, vertical } = s;
  const coste = new Float64Array(nx * ny * 4), previo = new Int32Array(nx * ny * 4), cola = new Monticulo();

  /** Las celdas de los cuatro lados, sin las esquinas, con la dirección de salida y lo que cuesta cada una. */
  const borde = (c: Caja, haciaDentro: boolean): [estado: number, coste: number][] => DX.flatMap((_, d) => {
    const tumbada = d % 2 === 0, sale = haciaDentro ? (d + 2) % 4 : d, r: [number, number][] = [];
    const fijo = tumbada ? columna(s, d === 0 ? c.x + c.w : c.x) : fila(s, d === 1 ? c.y + c.h : c.y);
    const desde = tumbada ? c.y : c.x, largo = tumbada ? c.h : c.w, celdaDe = tumbada ? fila : columna;
    const origen = tumbada ? s.y0 : s.x0;
    for (let k = celdaDe(s, desde + 0.15); k <= celdaDe(s, desde + largo - 0.15); k++) {
      const z = tumbada ? k * nx + fijo : fijo * nx + k;
      const alCentro = Math.abs(origen + k * celda - desde - largo / 2);
      r.push([z * 4 + sale, alCentro * COSTE.descentrar + (horizontal[z] || vertical[z] ? COSTE.ocupada : 0)]);
    }
    return r;
  });

  return (f, a, b) => {
    const na = s.numero.get(f.de), nb = s.numero.get(f.a);
    const ia = columna(s, b.x), ib = columna(s, b.x + b.w), ja = fila(s, b.y), jb = fila(s, b.y + b.h);
    const dentroDeB = arbol.ruta(f.de).includes(f.a);
    // Lo que falta como poco: en línea recta hasta la caja; si se sale de dentro de ella, no se sabe
    const falta = (i: number, j: number): number => dentroDeB ? 0 : (Math.max(0, ia - i, i - ib) + Math.max(0, ja - j, j - jb)) * celda;
    const meter = (estado: number, c: number, desde: number): void => {
      if (c >= coste[estado]!) return;
      coste[estado] = c; previo[estado] = desde;
      const z = estado >> 2, i = z % nx;
      cola.meter(c + falta(i, (z - i) / nx), estado);
    };
    coste.fill(Infinity);
    cola.vaciar();
    for (const [estado, c] of borde(a, arbol.ruta(f.a).includes(f.de))) meter(estado, c, -1);
    const llegadas = new Map<number, number>();
    for (const [estado, c] of borde(b, dentroDeB)) llegadas.set(estado ^ 2, c); // se llega en la dirección contraria

    let mejor = Infinity, ultimo = -1;
    while (cola.largo && cola.menor < mejor) {
      const total = cola.menor, estado = cola.sacar(), c = coste[estado]!, z = estado >> 2, d = estado & 3, i = z % nx, j = (z - i) / nx;
      if (total > c + falta(i, j)) continue; // después se encontró algo mejor
      const llegar = llegadas.get(estado);
      if (llegar !== undefined && c + llegar < mejor) { mejor = c + llegar; ultimo = estado; }
      for (let e = 0; e < 4; e++) {
        const x = i + DX[e]!, y = j + DY[e]!;
        if (e === (d + 2) % 4 || x < 0 || y < 0 || x >= nx || y >= ny) continue;
        const v = y * nx + x, dueno = s.dueno[v]!, tumbada = e % 2 === 0;
        const mismas = tumbada ? horizontal : vertical, otras = tumbada ? vertical : horizontal, lado = tumbada ? nx : 1;
        let w = s.coste[v]!;
        if (dueno >= 0) w += dueno === na || dueno === nb ? COSTE.propio : COSTE.pisar;
        if (mismas[v]) w += COSTE.encima; else if (otras[v]) w += COSTE.cruzar;
        if (mismas[v - lado] || mismas[v + lado]) w += COSTE.pegada;
        if (e !== d) w += COSTE.girar;
        meter(v * 4 + e, c + w, estado);
      }
    }
    if (ultimo < 0) return null;

    const estados: number[] = [];
    for (let e = ultimo; e >= 0; e = previo[e]!) estados.push(e);
    estados.reverse();
    // Solo los extremos y donde gira
    return estados.filter((e, k) => k === 0 || k === estados.length - 1 || (estados[k + 1]! & 3) !== (e & 3))
      .map(e => { const z = e >> 2, i = z % nx; return [s.x0 + i * celda, s.y0 + (z - i) / nx * celda]; });
  };
}

/** Acorta el final hasta donde el edificio de destino deja de taparlo. Si lo tapa todo, se queda como está. */
function retroceder(camino: readonly Punto[], c: Caja, altura: number): readonly Punto[] {
  for (let k = camino.length - 1; k > 0; k--) {
    const [x, y] = camino[k]!, [xa, ya] = camino[k - 1]!, largo = Math.hypot(xa - x, ya - y);
    for (let d = 0; d < largo; d += 0.05) {
      const px = x + (xa - x) * d / largo, py = y + (ya - y) * d / largo;
      if (!tapa(c, altura, px, py)) return [...camino.slice(0, k), [px, py]];
    }
  }
  return camino;
}

/** Cola de prioridad: sale primero el de menor clave. En arrays tipados, que se doblan cuando se llenan. */
class Monticulo {
  largo = 0;
  #claves = new Float64Array(1024);
  #valores = new Int32Array(1024);

  get menor(): number { return this.#claves[0]!; }
  vaciar(): void { this.largo = 0; }

  meter(clave: number, valor: number): void {
    if (this.largo === this.#claves.length) {
      const claves = new Float64Array(this.largo * 2), valores = new Int32Array(this.largo * 2);
      claves.set(this.#claves); valores.set(this.#valores);
      this.#claves = claves; this.#valores = valores;
    }
    const K = this.#claves, V = this.#valores;
    let i = this.largo++;
    while (i) {
      const padre = (i - 1) >> 1;
      if (K[padre]! <= clave) break;
      K[i] = K[padre]!; V[i] = V[padre]!;
      i = padre;
    }
    K[i] = clave; V[i] = valor;
  }

  sacar(): number {
    const K = this.#claves, V = this.#valores, sale = V[0]!, n = --this.largo, clave = K[n]!, valor = V[n]!;
    let i = 0;
    for (;;) {
      let hijo = 2 * i + 1;
      if (hijo >= n) break;
      if (hijo + 1 < n && K[hijo + 1]! < K[hijo]!) hijo++;
      if (K[hijo]! >= clave) break;
      K[i] = K[hijo]!; V[i] = V[hijo]!;
      i = hijo;
    }
    K[i] = clave; V[i] = valor;
    return sale;
  }
}
