/** Del orden a las posiciones. Dependen solo de lo abierto y lo visible, y nada cambia de lado: solo se quitan huecos. */
import type { Arbol, Id } from '../grafo/index.ts';
import { FIGURA, HUECO } from './ajustes.ts';
import type { Orden } from './orden.ts';
import type { Caja, Cajas } from './tipos.ts';

/** Una caja con lo que lleva dentro. Su x e y son respecto a su carpeta. */
interface Medido extends Caja { id: Id; dentro: Medido[] }

export function colocar(arbol: Arbol, orden: Orden, abiertas: ReadonlySet<Id>, visibles: ReadonlySet<Id> | null): Cajas {
  const ocupa = (id: Id): boolean => arbol.piezas(id).some(p => !visibles || visibles.has(p));
  const columnasDe = (id: Id) => orden.get(id) ?? (arbol.hijos(id).length ? error(id) : []);

  const medir = (id: Id, prof: number): Medido => {
    if (!arbol.esCarpeta(id)) return { id, x: 0, y: 0, w: FIGURA.lado, h: FIGURA.lado, figura: 'edificio', dentro: [] };
    if (!abiertas.has(id)) return { id, x: 0, y: 0, w: FIGURA.cerrada, h: FIGURA.cerrada, figura: 'cerrada', dentro: [] };
    return { id, x: 0, y: 0, figura: 'abierta', ...carpeta(id, prof) };
  };

  const carpeta = (id: Id, prof: number): Pick<Medido, 'dentro' | 'w' | 'h'> => {
    const cols = columnasDe(id)
      .map(c => c.map(i => i !== null && ocupa(i) ? medir(i, prof + 1) : null))
      .filter(c => c.some(Boolean));
    const gx = HUECO.x[Math.min(prof, 5)]!, gy = HUECO.y[Math.min(prof, 5)]!, n = Math.max(...cols.map(c => c.length));

    // Las columnas, una tras otra
    let x = HUECO.borde;
    for (const c of cols) {
      const w = Math.max(...c.map(m => m?.w ?? 0));
      for (const m of c) if (m) m.x = x + (w - m.w) / 2;
      x += w + gx;
    }
    // Las filas, con un centro común. Como `centro` nunca baja, nada cambia de lado de arriba abajo
    const fin = cols.map(() => HUECO.arriba);
    let centro = 0;
    for (let f = 0; f < n; f++) {
      cols.forEach((c, k) => { const m = c[f]; if (m) centro = Math.max(centro, fin[k]! + m.h / 2); });
      cols.forEach((c, k) => { const m = c[f]; if (m) { m.y = centro - m.h / 2; fin[k] = m.y + m.h + gy; } });
    }

    const dentro = cols.flat().filter(m => m !== null);
    const paraElNombre = Math.min(6, arbol.nodo(id).nombre.length * 0.3 + 0.6);
    return {
      dentro,
      w: Math.max(x - gx + HUECO.borde, paraElNombre),
      h: Math.max(...dentro.map(m => m.y + m.h)) + HUECO.nombre,
    };
  };

  const cajas = new Map<Id, Caja>();
  const pon = (m: Medido, x: number, y: number, ancho: number, espejo: boolean): void => {
    const px = espejo ? x + ancho - m.x - m.w : x + m.x, py = y + m.y;
    cajas.set(m.id, { x: px, y: py, w: m.w, h: m.h, figura: m.figura });
    for (const d of m.dentro) pon(d, px, py, m.w, espejo);
  };

  // Las raíces, en U: una debajo de otra, pegadas por la derecha; las impares DEL ORDEN, en espejo.
  // Si contara solo lo visible, esconder la primera daría la vuelta a la segunda.
  let y = 0;
  columnasDe('').flat().filter(i => i !== null).forEach((id, k) => {
    if (!ocupa(id)) return;
    const m = medir(id, 1);
    pon(m, -m.w, y, m.w, k % 2 === 1);
    y += m.h + HUECO.y[0]!;
  });
  return cajas;
}

const error = (id: Id): never => { throw new Error(`La carpeta «${id || 'raíz'}» no tiene orden`); };
