import { CasoUso, Especificacion, Filas, Paso } from '../../../../core/spec/modelo';
import { normalizar } from '../../../../core/spec/referencias';

/** Una nota junto a una pantalla del árbol: un paso (o una alternativa) y a qué señala. */
export interface NotaArbol {
  paso: Paso;
  alternativa: boolean;
  /** Señala el marco entero (el paso no es una acción de la persona). */
  entera: boolean;
  destino: string | null;
}

/** Una flecha gris del árbol: lleva de un nodo a otro, con el paso que la provoca (si lo hay). */
export interface RamaArbol {
  paso: Paso | null;
  alternativa: boolean;
  nodo: NodoArbol;
}

/** Un nodo del árbol: una pantalla y la pestaña elegida en ella (`null` = la primera, la que se ve al entrar). */
export interface NodoArbol {
  pantalla: string;
  pestana: string | null;
  notas: NotaArbol[];
  ramas: RamaArbol[];
}

// Un paso es algo que hace la persona (y lleva a una pantalla, aunque sea la misma) si tiene uno de estos verbos;
// si no («Ve…», «La transferencia se ejecuta…») es lo que ve o lo que pasa, y se apunta debajo de la pantalla.
const USER_ACT = /\b(pulsa|toca|selecciona|elige|escribe|rellena|marca|introduce|pestaña)\b/i;

export const esAccionDeUsuario = (texto: string): boolean => USER_ACT.test(texto);

const escapar = (w: string): string => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `w` aparece como palabra en `texto` (ambos ya normalizados). */
const tienePalabra = (texto: string, w: string): boolean =>
  w.length > 1 && new RegExp(`(^|[^a-z0-9])${escapar(w)}([^a-z0-9]|$)`).test(texto);

/** La pestaña de la pantalla que nombra un paso del usuario («…, pestaña Retenciones»), si nombra exactamente una. */
export function pestanaDelPaso(m: Especificacion, pantalla: string, paso: Paso): string | null {
  const pestanas = m.pantalla(pantalla)?.pestanas ?? [];
  const texto = normalizar(paso.text);
  const aciertos = pestanas.filter((t) => tienePalabra(texto, normalizar(t.nombre)));
  return aciertos.length === 1 ? aciertos[0].nombre : null;
}

const nodo = (pantalla: string, pestana: string | null = null): NodoArbol => ({ pantalla, pestana, notas: [], ramas: [] });

/** El caso de uso como árbol de pantallas (y pestañas) con las notas de cada una; las alternativas van primero en las ramas. */
export function construirArbol(m: Especificacion, caso: CasoUso): NodoArbol {
  const primeraPestana = (pantalla: string): string | null => m.pantalla(pantalla)?.pestanas[0]?.nombre ?? null;
  // En qué pantalla ocurre cada paso lo calcula el back (`ocurreEn`); si no lo sabe, la vigente
  const raiz = nodo(caso.pasos[0]?.ocurreEn ?? caso.pantallas[0]);
  const pasoEn: Record<number, NodoArbol> = {};
  let cur = raiz;

  caso.pasos.forEach((p, i) => {
    const en = p.ocurreEn ?? cur.pantalla;
    if (en !== cur.pantalla) {
      const nx = nodo(en);
      cur.ramas.push({ paso: null, alternativa: false, nodo: nx });
      cur = nx;
    }
    pasoEn[parseInt(p.n, 10)] = cur;

    if (!esAccionDeUsuario(p.text)) {
      cur.notas.push({ paso: p, alternativa: false, entera: true, destino: null });
      return;
    }

    const despues = i + 1 < caso.pasos.length ? (caso.pasos[i + 1].ocurreEn ?? p.llevaA ?? en) : (p.llevaA ?? en);
    cur.notas.push({ paso: p, alternativa: false, entera: false, destino: despues });
    if (despues !== cur.pantalla) {
      const nx = nodo(despues);
      cur.ramas.push({ paso: p, alternativa: false, nodo: nx });
      cur = nx;
      return;
    }

    const pestana = pestanaDelPaso(m, cur.pantalla, p);
    const primera = primeraPestana(cur.pantalla);
    if (pestana && pestana !== (cur.pestana ?? primera)) {
      const nx = nodo(cur.pantalla, pestana === primera ? null : pestana);
      cur.ramas.push({ paso: p, alternativa: false, nodo: nx });
      cur = nx;
    }
  });

  caso.alternativas.forEach((a) => {
    const desde = pasoEn[parseInt(a.n, 10)] ?? raiz;
    const hacia = a.llevaA ?? desde.pantalla;
    desde.notas.push({ paso: a, alternativa: true, entera: false, destino: hacia });
    if (hacia !== desde.pantalla) desde.ramas.unshift({ paso: a, alternativa: true, nodo: nodo(hacia) });
  });

  return raiz;
}

/** El nodo bifurca si tiene más de una rama (entonces se dibujan las flechas grises). */
export const bifurca = (n: NodoArbol): boolean => n.ramas.length > 1;

/* ------------------------------------------------------------------ */
/* A qué señala cada nota                                              */
/* ------------------------------------------------------------------ */

/** Un componente del boceto con su id `"<fila>.<columna>.<índice>"`. */
export interface ComponenteWf {
  id: string;
  tipo: string;
  textos: string[];
  destino?: string;
}

/** Los componentes de un boceto con el mismo id que pone `mlt-wireframe` en `data-wf`. */
export function componentesDeBoceto(filas: Filas): ComponenteWf[] {
  const out: ComponenteWf[] = [];
  filas.forEach((fila, f) =>
    fila.forEach((col, c) =>
      col.forEach((comp, k) => out.push({ id: `${f}.${c}.${k}`, tipo: comp.tipo, textos: comp.textos, destino: comp.destino })),
    ),
  );
  return out;
}

/** Lo que señala una nota: el componente y, en `pestanas` y `menu`, cuál de sus elementos (`data-wf-item`). */
export interface Objetivo {
  id: string;
  item?: number;
}

const TIPOS_CALIENTES = ['boton', 'enlace', 'campo', 'area', 'selector', 'check', 'tabla', 'lista', 'tarjeta', 'pestanas', 'menu'];
const TIPOS_POR_PRIMERA_PALABRA = ['campo', 'area', 'selector', 'check'];

/** Lo que el paso nombra en el boceto; si no nombra nada, lo que lleva a su pantalla destino. */
export function objetivosDelPaso(texto: string, componentes: ComponenteWf[], destino: string | null): Objetivo[] {
  const norm = normalizar(texto);
  const found: Objetivo[] = [];
  for (const c of componentes) {
    if (!TIPOS_CALIENTES.includes(c.tipo)) continue;
    if (c.tipo === 'pestanas' || c.tipo === 'menu') {
      c.textos.forEach((t, i) => {
        if (tienePalabra(norm, normalizar(t))) found.push({ id: c.id, item: i });
      });
      continue;
    }
    const etiqueta = normalizar(c.textos[0]);
    if (!etiqueta) continue;
    // los campos se reconocen por su primera palabra: «Nombre del destinatario» ← «escribe … nombre …»
    const palabra = TIPOS_POR_PRIMERA_PALABRA.includes(c.tipo) ? etiqueta.split(/\s+/)[0] : etiqueta;
    if (palabra.length >= 3 && tienePalabra(norm, palabra)) found.push({ id: c.id });
  }
  if (!found.length && destino) {
    const ir = componentes.find((c) => c.destino === destino);
    if (ir) found.push({ id: ir.id });
  }
  return found;
}

/* ------------------------------------------------------------------ */
/* Geometría de las flechas                                            */
/* ------------------------------------------------------------------ */

export interface Rect {
  l: number;
  r: number;
  t: number;
  b: number;
}

export interface Flecha {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** El rectángulo más pequeño que contiene a todos. */
export const unirRects = (rs: Rect[]): Rect => ({
  l: Math.min(...rs.map((r) => r.l)),
  r: Math.max(...rs.map((r) => r.r)),
  t: Math.min(...rs.map((r) => r.t)),
  b: Math.max(...rs.map((r) => r.b)),
});

/** La flecha recta de una nota hasta lo que señala; `null` si no señala nada. */
export function calcularFlecha(nota: Rect, objetivos: Rect[], lado: 'izquierda' | 'derecha'): Flecha | null {
  if (!objetivos.length) return null;
  const u = unirRects(objetivos);
  const cy = (u.t + u.b) / 2;
  const y0 = Math.min(Math.max(cy, nota.t + 12), nota.b - 12);
  const izquierda = lado === 'izquierda';
  return { x0: izquierda ? nota.r : nota.l, y0, x1: izquierda ? u.l - 3 : u.r + 3, y1: cy };
}
