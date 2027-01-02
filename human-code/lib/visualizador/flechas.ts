/** Qué flechas hay y qué números llevan los pasos. Por dónde van lo decide trazar.ts. */
import type { Arbol, Id } from '../grafo/index.ts';
import { FLECHA } from './ajustes.ts';
import type { Cajas, EstadoMapa, Flecha, Grupo } from './tipos.ts';

/** Una relación entre dos piezas visibles, ya en el sentido en que se lee. */
export interface Enlace {
  de: Id;
  a: Id;
  http: readonly string[];
  /** No hay relación directa: se llega pasando solo por piezas que no están en `visibles`. */
  aTrazos: boolean;
}

const clave = (de: Id, a: Id): string => de + '\n' + a;

/** Los de la versión y la lectura. Los de a trazos se buscan antes de filtrar por grupos: si no, no saldrían al pedir una pieza. */
export function enlacesDe(arbol: Arbol, estado: Pick<EstadoMapa, 'version' | 'lectura' | 'visibles'>): Enlace[] {
  const ejecucion = estado.lectura === 'ejecucion';
  const todos: Enlace[] = arbol.relaciones
    .filter(r => (r.en === 'ambas' || r.en === estado.version) && !(ejecucion && r.flujo === 'no'))
    .map(r => ({
      ...(ejecucion && r.flujo === 'inverso' ? { de: r.a, a: r.de } : { de: r.de, a: r.a }),
      http: r.clase === 'http' ? r.detalle ?? [] : [],
      aTrazos: false,
    }));
  if (!estado.visibles) return todos;

  const visibles = new Set(estado.visibles);
  const directos = todos.filter(e => visibles.has(e.de) && visibles.has(e.a));
  const hay = new Set(directos.map(e => clave(e.de, e.a)));
  const salen = new Map<Id, Id[]>();
  for (const e of todos) {
    const lista = salen.get(e.de);
    if (lista) lista.push(e.a); else salen.set(e.de, [e.a]);
  }
  const aTrazos: Enlace[] = [];
  for (const de of visibles) {
    const vistos = new Set<Id>([de]), porMirar = [de];
    for (const pieza of porMirar) for (const a of salen.get(pieza) ?? []) {
      if (vistos.has(a)) continue;
      vistos.add(a);
      if (!visibles.has(a)) porMirar.push(a);
      else if (!hay.has(clave(de, a))) aTrazos.push({ de, a, http: [], aTrazos: true });
    }
  }
  return [...directos, ...aTrazos];
}

/** Las que no dependen del ratón: los pasos, las de `extra` y las de `flechas`, en ese orden. */
export function flechasFijas(
  arbol: Arbol, cajas: Cajas, estado: Pick<EstadoMapa, 'version' | 'pasos' | 'extra' | 'flechas'>, enlaces: readonly Enlace[],
): Flecha[] {
  const fijas = new Map<string, Flecha>();
  const poner = (de: Id, a: Id, papel: Flecha['papel'], vuelta: boolean, pasos: readonly number[]): void => {
    const [A, B] = [subir(arbol, cajas, de), subir(arbol, cajas, a)];
    if (A === null || B === null || A === B) return;
    const k = papel + '\n' + clave(A, B), otra = fijas.get(k);
    fijas.set(k, {
      de: A, a: B, papel, cuantas: (otra?.cuantas ?? 0) + 1, http: [], ciclo: false, aTrazos: false,
      vuelta: vuelta && (otra?.vuelta ?? true), pasos: [...otra?.pasos ?? [], ...pasos],
    });
  };
  // Un paso sale también en la versión en que aún no existía: si no, la vista se quedaría vacía.
  estado.pasos.forEach((p, k) => { if (p.de !== null) poner(p.de, p.a, 'paso', p.vuelta ?? false, [k]); });
  const existe = (id: Id): boolean => arbol.existe(id) && ['ambas', estado.version].includes(arbol.nodo(id).en);
  for (const { de, a, papel } of estado.extra) if (existe(de) && existe(a)) poner(de, a, papel, false, []);

  const puestas = [...fijas.values()];
  return [...puestas, ...flechasDeGrupos(arbol, cajas, enlaces, estado.flechas, puestas)];
}

/** Las relaciones que cumplen algún grupo. No repite las de `ya`, salvo pasos y `comparar`, que dicen otra cosa. */
export function flechasDeGrupos(
  arbol: Arbol, cajas: Cajas, enlaces: readonly Enlace[], grupos: readonly Grupo[], ya: readonly Flecha[] = [],
): Flecha[] {
  if (!grupos.length) return [];
  const pedidos = grupos.map(g => ({ de: g.de && new Set(g.de), a: g.a && new Set(g.a) }));
  const nombradas = new Set(grupos.flatMap(g => [...g.de ?? [], ...g.a ?? []]));
  const dentro = (id: Id, ids: ReadonlySet<Id> | null): boolean => !ids || arbol.ruta(id).some(i => ids.has(i));

  const subidos = enlaces.flatMap(e => {
    const de = subir(arbol, cajas, e.de, nombradas), a = subir(arbol, cajas, e.a, nombradas);
    return de === null || a === null || de === a ? [] : [{ ...e, de, a, pedido: pedidos.some(g => dentro(e.de, g.de) && dentro(e.a, g.a)) }];
  });
  // El ciclo se mira en todos, no solo en los pedidos: así una flecha no cambia al pasar el ratón.
  const sentidos = new Set(subidos.map(e => clave(e.de, e.a)));

  const juntas = new Map<string, Flecha>();
  for (const e of subidos) {
    if (!e.pedido) continue;
    const ciclo = sentidos.has(clave(e.a, e.de));
    const [de, a] = ciclo && e.a < e.de ? [e.a, e.de] : [e.de, e.a];
    const k = clave(de, a), otra = juntas.get(k);
    juntas.set(k, {
      de, a, papel: 'relacion', cuantas: (otra?.cuantas ?? 0) + 1, http: [...otra?.http ?? [], ...e.http], ciclo,
      aTrazos: e.aTrazos && (otra?.aTrazos ?? true), vuelta: false, pasos: [],
    });
  }
  const repetida = (f: Flecha): boolean =>
    ya.some(y => (y.papel === 'relacion' || y.papel === 'acompaña') && y.de === f.de && y.a === f.a && y.ciclo === f.ciclo);
  return [...juntas.values()].filter(f => !repetida(f));
}

/** En píxeles, sin contar los pasos: engorda con lo que junta. */
export const grosorDe = (f: Flecha): number => Math.min(FLECHA.gruesa, FLECHA.fina + FLECHA.porDoble * Math.log2(f.cuantas));
/** Con el que se pinta a esa escala. La punta va en grosores, así que encoge con él. */
export const grosorEn = (grosor: number, escala: number): number =>
  Math.min(grosor, Math.max(FLECHA.fina, grosor * escala / FLECHA.escala));

/** Los pasos que llegan a cada nodo que se ve. Salen de los pasos, no de las flechas: uno sin flecha no pierde su número. */
export function numerosDe(arbol: Arbol, cajas: Cajas, pasos: EstadoMapa['pasos']): Map<Id, number[]> {
  const numeros = new Map<Id, number[]>();
  pasos.forEach((p, k) => {
    const id = subir(arbol, cajas, p.a);
    if (id !== null) numeros.set(id, [...numeros.get(id) ?? [], k]);
  });
  return numeros;
}

/** Como se leen, desde 1: [0, 3] es «1 · 4» y [2, 3, 4], «3–5». Dos seguidos no se abrevian. */
export function textoNumeros(numeros: readonly number[]): string {
  const tramos: number[][] = [];
  for (const n of numeros) {
    const ultimo = tramos.at(-1);
    if (ultimo?.at(-1) === n - 1) ultimo.push(n); else tramos.push([n]);
  }
  return tramos.map(t => t.length > 2 ? `${t[0]! + 1}–${t.at(-1)! + 1}` : t.map(n => n + 1).join(' · ')).join(' · ');
}

/** Lo que se ve de una pieza: ella o la primera carpeta de su ruta que esté cerrada o nombrada. `null`, si no se ve. */
export function subir(arbol: Arbol, cajas: Cajas, id: Id, nombradas?: ReadonlySet<Id>): Id | null {
  if (!arbol.existe(id)) return null;
  return arbol.ruta(id).find(i => cajas.has(i) && (i === id || cajas.get(i)!.figura === 'cerrada' || nombradas?.has(i))) ?? null;
}

/** Dice si un nodo está apagado. Una carpeta lo está si lo está todo lo que se ve de ella. */
export function apagados(arbol: Arbol, estado: Pick<EstadoMapa, 'apagados' | 'visibles'>): (id: Id) => boolean {
  const ids = new Set(estado.apagados), visibles = estado.visibles && new Set(estado.visibles);
  const apagada = (pieza: Id): boolean => arbol.ruta(pieza).some(i => ids.has(i));
  return id => ids.size > 0 && arbol.piezas(id).filter(p => !visibles || visibles.has(p)).every(apagada);
}
