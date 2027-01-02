/** Qué columna y qué fila ocupa cada nodo en su carpeta. Se calcula una vez por grafo, para que nada cambie de sitio. */
import type { Arbol, Id } from '../grafo/index.ts';
import { ORDEN } from './ajustes.ts';

/** Por carpeta ("" es la raíz): [columna][fila]. null es una casilla libre. */
export type Orden = ReadonlyMap<Id, readonly (readonly (Id | null)[])[]>;
export interface Arista { de: Id; a: Id; peso: number }

const porId = (a: Id, b: Id): number => a < b ? -1 : a > b ? 1 : 0;
const clave = (a: Id, b: Id): string => a + '\n' + b;
const suma = (aristas: readonly Arista[]): number => aristas.reduce((s, e) => s + e.peso, 0);

/** En lectura de ejecución y con las dos versiones juntas. Cada relación une a los dos hermanos que llevan dentro sus puntas. */
export function calcularOrden(arbol: Arbol): Orden {
  const pesos = new Map<Id, Map<string, number>>();
  for (const r of arbol.relaciones) {
    const [de, a] = r.flujo === 'inverso' ? [r.a, r.de] : [r.de, r.a];
    const A = arbol.ruta(de), B = arbol.ruta(a);
    let i = 0;
    while (A[i] !== undefined && A[i] === B[i]) i++;
    if (!A[i] || !B[i]) continue;
    const carpeta = i ? A[i - 1]! : '', k = clave(A[i]!, B[i]!);
    const peso = r.flujo === 'no' ? ORDEN.soloTipo : r.clase === 'abre' ? ORDEN.abre : ORDEN.directo;
    if (!pesos.has(carpeta)) pesos.set(carpeta, new Map());
    const m = pesos.get(carpeta)!;
    m.set(k, (m.get(k) ?? 0) + peso);
  }

  const orden = new Map<Id, (Id | null)[][]>();
  const baja = (carpeta: Id): void => {
    const ids = arbol.hijos(carpeta);
    if (!ids.length) return;
    const m = pesos.get(carpeta) ?? new Map<string, number>(), aristas: Arista[] = [];
    for (const [k, peso] of m) {
      // Si se usan en los dos sentidos, manda el de más peso
      const [de, a] = k.split('\n') as [Id, Id], otro = m.get(clave(a, de)) ?? 0;
      if (peso > otro || (peso === otro && de < a)) aristas.push({ de, a, peso: peso - otro || 1 });
    }
    aristas.sort((x, y) => porId(clave(x.de, x.a), clave(y.de, y.a)));
    orden.set(carpeta, filas(capas(ids, aristas), aristas));
    ids.forEach(baja);
  };
  baja('');
  return orden;
}

/** Sugiyama: ciclos, capas, cruces y partir las largas. Es lo que se cambiaría por otro algoritmo. */
export function capas(ids: readonly Id[], entrada: readonly Arista[]): Id[][] {
  const con = ids.filter(i => entrada.some(e => e.de === i || e.a === i)), sueltos = ids.filter(i => !con.includes(i));
  const saldo = new Map(con.map(i => [i, 0]));
  for (const e of entrada) {
    saldo.set(e.de, saldo.get(e.de)! + e.peso);
    saldo.set(e.a, saldo.get(e.a)! - e.peso);
  }

  // 1. Ciclos: fila voraz de Eades; lo que vaya hacia atrás se da la vuelta
  const fila = eades(con, entrada), pos = new Map(fila.map((i, k) => [i, k]));
  const E = entrada.map(e => pos.get(e.de)! < pos.get(e.a)! ? e : { de: e.a, a: e.de, peso: e.peso });
  const entran = new Map(con.map(i => [i, E.filter(e => e.a === i)]));
  const salen = new Map(con.map(i => [i, E.filter(e => e.de === i)]));

  // 2. Capa: el camino más largo; después, dentro de su margen, al lado que menos alarga
  const L = new Map<Id, number>();
  for (const i of fila) L.set(i, Math.max(0, ...entran.get(i)!.map(e => L.get(e.de)! + 1)));
  for (let v = 0; v < 8; v++) for (const i of con) {
    const en = entran.get(i)!, sa = salen.get(i)!;
    const min = Math.max(0, ...en.map(e => L.get(e.de)! + 1));
    const max = sa.length ? Math.min(...sa.map(e => L.get(e.a)! - 1)) : L.get(i)!;
    const tira = suma(en) - suma(sa);
    if (tira < 0 && max >= min) L.set(i, max); else if (tira > 0) L.set(i, min);
  }
  const numeros = [...new Set(L.values())].sort((a, b) => a - b);
  const C = numeros.map(n => con.filter(i => L.get(i) === n));

  // 3. Cruces: barridos de baricentro; se queda el mejor
  const col = new Map<Id, number>();
  C.forEach((l, k) => l.forEach(i => col.set(i, k)));
  let mejor = C.map(l => [...l]), menos = cruces(mejor, E, col);
  for (let v = 0; v < ORDEN.barridos && menos > 0; v++) {
    const ida = v % 2 === 0, y = new Map<Id, number>();
    const sitio = (l: readonly Id[]): void => l.forEach((i, k) => y.set(i, k - (l.length - 1) / 2));
    C.forEach(sitio);
    for (const l of ida ? C : [...C].reverse()) {
      const baricentro = new Map(l.map(i => {
        let s = 0, w = 0;
        for (const e of ida ? entran.get(i)! : salen.get(i)!) { s += y.get(ida ? e.de : e.a)! * e.peso; w += e.peso; }
        return [i, w ? s / w : y.get(i)!];
      }));
      l.sort((p, q) => baricentro.get(p)! - baricentro.get(q)! || porId(p, q));
      sitio(l);
    }
    const n = cruces(C, E, col);
    if (n < menos) { menos = n; mejor = C.map(l => [...l]); }
  }

  // 4. Una capa larga se parte: lo que más tira hacia delante, a la derecha. Lo que no tiene relaciones, al final
  return [...mejor.flatMap(l => partir(l, i => saldo.get(i)!)), ...partir(sueltos, () => 0)];
}

/** Los nodos en una fila en la que pocas aristas, y de poco peso, van hacia atrás. */
function eades(ids: readonly Id[], E: readonly Arista[]): Id[] {
  const quedan = new Set(ids), izq: Id[] = [], der: Id[] = [];
  const peso = (i: Id, sale: boolean): number =>
    suma(E.filter(e => sale ? e.de === i && quedan.has(e.a) : e.a === i && quedan.has(e.de)));
  while (quedan.size) {
    let hay = true;
    while (hay) {
      hay = false;
      for (const i of [...quedan]) if (!peso(i, true)) { der.unshift(i); quedan.delete(i); hay = true; }
    }
    hay = true;
    while (hay) {
      hay = false;
      for (const i of [...quedan]) if (!peso(i, false)) { izq.push(i); quedan.delete(i); hay = true; }
    }
    let mejor: Id | undefined, max = -Infinity;
    for (const i of quedan) {
      const s = peso(i, true) - peso(i, false);
      if (s > max) { max = s; mejor = i; }
    }
    if (mejor !== undefined) { izq.push(mejor); quedan.delete(mejor); }
  }
  return [...izq, ...der];
}

function partir(l: readonly Id[], tira: (i: Id) => number): Id[][] {
  if (!l.length) return [];
  const n = Math.ceil(l.length / ORDEN.porColumna), m = Math.ceil(l.length / n);
  const q = n === 1 ? [...l] : [...l].sort((a, b) => tira(a) - tira(b) || porId(a, b));
  return Array.from({ length: n }, (_, k) => q.slice(k * m, k * m + m)).filter(c => c.length);
}

/** Cuántas parejas de aristas se cortan, con cada columna centrada. Una arista larga es una recta de columna a columna. */
function cruces(C: readonly (readonly Id[])[], E: readonly Arista[], col: ReadonlyMap<Id, number>): number {
  const y = new Map<Id, number>();
  for (const l of C) l.forEach((i, k) => y.set(i, k - (l.length - 1) / 2));
  const rectas = E.map(e => ({ x0: col.get(e.de)!, x1: col.get(e.a)!, y0: y.get(e.de)!, y1: y.get(e.a)! }));
  const altura = (r: typeof rectas[number], x: number): number => r.y0 + (r.y1 - r.y0) * (x - r.x0) / (r.x1 - r.x0);
  let n = 0;
  rectas.forEach((p, k) => {
    for (const q of rectas.slice(k + 1)) {
      // Se cortan si, en el tramo que comparten, cambia cuál va encima. Salir o llegar al mismo nodo no es cortarse
      const desde = Math.max(p.x0, q.x0), hasta = Math.min(p.x1, q.x1);
      if (desde < hasta && (altura(p, desde) - altura(q, desde)) * (altura(p, hasta) - altura(q, hasta)) < -1e-9) n++;
    }
  });
  return n;
}

/** Reparte cada columna en las filas de la carpeta (tantas como la columna más larga) para que lo relacionado quede a la par. */
export function filas(columnas: readonly (readonly Id[])[], aristas: readonly Arista[]): (Id | null)[][] {
  const alto = Math.max(...columnas.map(c => c.length));
  const vecinos = new Map<Id, [Id, number][]>(columnas.flat().map(i => [i, []]));
  for (const e of aristas) { vecinos.get(e.de)!.push([e.a, e.peso]); vecinos.get(e.a)!.push([e.de, e.peso]); }
  const y = new Map<Id, number>();
  for (const c of columnas) {
    const d = Math.floor((alto - c.length) / 2);
    c.forEach((i, k) => y.set(i, k + d));
  }
  for (let v = 0; v < 8; v++) for (const c of v % 2 ? [...columnas].reverse() : columnas) {
    let mejor = c.map(i => y.get(i)!), menos = Infinity;
    for (const r of repartos(c.length, alto)) {
      let coste = 0;
      c.forEach((i, k) => { for (const [j, w] of vecinos.get(i)!) coste += Math.abs(r[k]! - y.get(j)!) * w; });
      if (!vecinos.get(c[0]!)!.length) coste = r[0]!; // los sueltos, arriba
      if (coste < menos) { menos = coste; mejor = r; }
    }
    c.forEach((i, k) => y.set(i, mejor[k]!));
  }
  return columnas.map(c => {
    const f = Array<Id | null>(alto).fill(null);
    for (const i of c) f[y.get(i)!] = i;
    return f;
  });
}

/** Todas las formas de poner n cosas en orden en m filas. Con 4 por columna, 6 como mucho. */
function repartos(n: number, m: number, desde = 0): number[][] {
  if (!n) return [[]];
  const r: number[][] = [];
  for (let f = desde; f <= m - n; f++) for (const resto of repartos(n - 1, m, f + 1)) r.push([f, ...resto]);
  return r;
}
