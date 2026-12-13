/**
 * Helpers del parser de `spec.md`, portados de `hs-core.js` del prototipo
 * (`human-spec/prototipos/src/hs-core.js`). Son funciones puras que usan los
 * parsers de bloque.
 *
 * Diferencias con el prototipo:
 * - Los errores son `ErrorConversion` con la línea de `spec.md`. Las funciones
 *   que leen varias líneas (`kvBlock`, `tree`) reciben la línea de `spec.md`
 *   donde empieza su primera línea y la conservan en cada item o nodo.
 * - `ruleNode` solo admite los atributos que el schema permite a cada tipo de
 *   regla; otro atributo es un error.
 * - No se portan `esc`, `el`, `linkify` (DOM) ni `serial`/`_txt` (huellas).
 */

/** Error de conversión de `spec.md` a `spec.json`, con la línea de `spec.md` (desde 1). */
export class ErrorConversion extends Error {
  constructor(
    readonly linea: number,
    readonly mensaje: string,
  ) {
    super(`línea ${linea}: ${mensaje}`);
    this.name = 'ErrorConversion';
  }
}

/** Tipos de identificador (`VAL-04`, `P-01`…), separados por `|` para usarlos en una regex. */
export const REF_TYPES = 'RUI|RES|VAL|RN|CC|CU|ESC|R|P|S|Q';

/** Tipo de un identificador: `refType('VAL-04')` → `'VAL'`. */
export const refType = (id: string): string => id.split('-')[0];

/**
 * Parte `s` por `sep` (la coma por defecto) solo fuera de paréntesis, recorta
 * cada trozo y descarta el último si queda vacío:
 * `"enum(A, B), obligatorio"` → `["enum(A, B)", "obligatorio"]`.
 */
export function splitTop(s: string, sep = ','): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === sep && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Lista separada por comas (respetando paréntesis), sin vacíos; `undefined` o `''` → `[]`. */
export const list = (s?: string): string[] =>
  s
    ? splitTop(s)
        .map((x) => x.trim())
        .filter(Boolean)
    : [];

/** Un `clave: valor` con las líneas sangradas que cuelgan de él. */
export interface KvItem {
  key: string;
  value: string;
  /** Líneas sangradas debajo (recortadas, sin vacías). */
  list: string[];
  /** Línea de `spec.md` de cada elemento de `list` (misma posición). */
  listLineas: number[];
  /** Línea de `spec.md` del `clave: valor`. */
  linea: number;
}

/** Resultado de `kvBlock`. */
export interface KvBlock {
  /** Primera línea no vacía, recortada. */
  title: string;
  /** Línea de `spec.md` del título. */
  linea: number;
  /** `CU-01` de `CU-01 · Abrir cuenta`; `null` si el título no tiene ` · `. */
  id: string | null;
  /** `Abrir cuenta` de `CU-01 · Abrir cuenta`; el título entero si no tiene ` · `. */
  name: string;
  items: KvItem[];
  /** Primer item con esa clave. */
  get(k: string): KvItem | undefined;
  /** Todos los items con esa clave. */
  all(k: string): KvItem[];
}

const RE_CLAVE_VALOR = /^([^:\s][^:]*?):\s*(.*)$/;

/**
 * Bloque `clave: valor` con listas sangradas debajo. La primera línea no vacía
 * es el título. Las líneas con sangría de 0 a 2 espacios y forma `clave: valor`
 * abren un item; cualquier otra línea cuelga del item anterior (o se ignora si
 * aún no hay ninguno). Las líneas vacías se descartan, pero cada item y cada
 * elemento de lista conservan su línea real en `spec.md`.
 *
 * @param lines Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lines[0]`.
 * @throws ErrorConversion si el bloque no tiene ninguna línea con texto.
 */
export function kvBlock(lines: string[], lineaInicial: number): KvBlock {
  const body = lines
    .map((raw, i) => ({ raw, linea: lineaInicial + i }))
    .filter((l) => l.raw.trim());
  const cabecera = body.shift();
  if (!cabecera)
    throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
  const title = cabecera.raw.trim();
  const items: KvItem[] = [];
  for (const { raw, linea } of body) {
    const indent = raw.match(/^ */)![0].length;
    const line = raw.trim();
    const m = line.match(RE_CLAVE_VALOR);
    if (indent <= 2 && m) {
      items.push({
        key: m[1].trim(),
        value: m[2].trim(),
        list: [],
        listLineas: [],
        linea,
      });
    } else if (items.length) {
      const ultimo = items[items.length - 1];
      ultimo.list.push(line);
      ultimo.listLineas.push(linea);
    }
  }
  const [id, ...rest] = title.split(' · ');
  return {
    title,
    linea: cabecera.linea,
    id: rest.length ? id.trim() : null,
    name: rest.length ? rest.join(' · ').trim() : title,
    items,
    get: (k) => items.find((i) => i.key === k),
    all: (k) => items.filter((i) => i.key === k),
  };
}

/** Nodo del árbol de `tree`. */
export interface NodoArbol {
  /** Línea recortada. */
  text: string;
  kids: NodoArbol[];
  /** Sangría (nº de espacios) de la línea. */
  ind: number;
  /** Línea de `spec.md`. */
  linea: number;
}

/**
 * Líneas sangradas → árbol (la sangría decide quién es hijo de quién). Las
 * líneas vacías se saltan, pero cada nodo conserva su línea real.
 *
 * @param lines Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lines[0]`.
 * @returns Los nodos de primer nivel.
 */
export function tree(lines: string[], lineaInicial: number): NodoArbol[] {
  const root: NodoArbol = { text: '', kids: [], ind: -1, linea: lineaInicial };
  const stack: NodoArbol[] = [root];
  lines.forEach((raw, i) => {
    if (!raw.trim()) return;
    const ind = raw.match(/^ */)![0].length;
    const node: NodoArbol = {
      text: raw.trim(),
      kids: [],
      ind,
      linea: lineaInicial + i,
    };
    while (stack[stack.length - 1].ind >= ind) stack.pop();
    stack[stack.length - 1].kids.push(node);
    stack.push(node);
  });
  return root.kids;
}

/** `"clave: valor"` → `{ k, v }`; `null` si el texto no tiene esa forma. */
export const kv = (t: string): { k: string; v: string } | null => {
  const m = t.match(RE_CLAVE_VALOR);
  return m ? { k: m[1].trim(), v: m[2].trim() } : null;
};

/** Quita las comillas dobles que rodean al valor (`"hola"` → `hola`); `undefined` → `''`. */
export const unquote = (v?: string): string =>
  (v || '').replace(/^"(.*)"$/, '$1');

/** Tipos de regla que se escriben como `TIPO-nn · texto`. */
export type TipoRegla = 'RES' | 'CC' | 'VAL' | 'RN' | 'RUI';

/**
 * Atributos propios de cada tipo de regla, según `schema/spec.schema.json`
 * (`$defs` RES, CC, VAL, RN, RUI). Además, todas admiten `ejemplo` y `requisitos`.
 * `cálculo` se acepta como alias de `calculo`.
 */
export const ATRIBUTOS_REGLA: Readonly<Record<TipoRegla, readonly string[]>> = {
  RES: ['campo', 'mensaje'],
  CC: ['cuando', 'calculo'],
  VAL: ['campo', 'mensaje'],
  RN: [],
  RUI: [],
};

const ATRIBUTOS_COMUNES: readonly string[] = ['ejemplo', 'requisitos'];

/** Datos que el parser de bloque añade a la regla (el `extra` del prototipo). */
export interface ExtraRegla {
  entidad?: string;
  accion?: string;
  pantalla?: string;
  campo?: string;
}

/** Regla tal como la produce `ruleNode` (forma intermedia, antes de armar el `spec.json`). */
export interface ReglaIntermedia extends ExtraRegla {
  /** `VAL-04`. */
  id: string;
  /** `VAL`. */
  tipo: string;
  texto: string;
  /** Un elemento por cada atributo `ejemplo`. */
  ejemplos: string[];
  requisitos: string[];
  /** Igual que `texto` (como en el prototipo). */
  nombre: string;
  /** Línea de `spec.md` de la regla (la del `ID · texto`). */
  linea: number;
  /** Línea de `spec.md` del atributo `requisitos`, si lo tiene. */
  lineaRequisitos?: number;
  /** Sin las comillas. */
  mensaje?: string;
  cuando?: string;
  /** Viene de `calculo` o de `cálculo`. */
  calculo?: string;
}

const esTipoRegla = (t: string): t is TipoRegla =>
  Object.hasOwn(ATRIBUTOS_REGLA, t);

/**
 * `"VAL-04 · texto"` con sus atributos sangrados (`mensaje`, `campo`,
 * `ejemplo`, `cuando`, `calculo`/`cálculo`, `requisitos`).
 *
 * Los atributos que admite dependen del tipo (ver `ATRIBUTOS_REGLA`); `ejemplo`
 * se acumula en `ejemplos`, `requisitos` se parte como lista, `mensaje` pierde
 * las comillas. Las líneas hijas que no son `clave: valor` se ignoran. `extra`
 * se mezcla en la regla antes que los atributos (un atributo pisa al `extra`).
 *
 * @param node Nodo de `tree` (para una regla de pantalla, `{ text, kids: [], ind: 0, linea }`).
 * @param extra Datos del contexto (entidad, acción, pantalla, campo).
 * @throws ErrorConversion, con la línea del atributo, si el atributo no lo admite el tipo de regla.
 */
export function ruleNode(node: NodoArbol, extra?: ExtraRegla): ReglaIntermedia {
  const [id, ...rest] = node.text.split(' · ');
  const tipo = refType(id.trim());
  const r: ReglaIntermedia = {
    id: id.trim(),
    tipo,
    texto: rest.join(' · ').trim(),
    ejemplos: [],
    requisitos: [],
    ...extra,
    nombre: '',
    linea: node.linea,
  };
  const propios = esTipoRegla(tipo) ? ATRIBUTOS_REGLA[tipo] : [];
  for (const k of node.kids) {
    const a = kv(k.text);
    if (!a) continue;
    const clave = a.k === 'cálculo' ? 'calculo' : a.k;
    if (!ATRIBUTOS_COMUNES.includes(clave) && !propios.includes(clave)) {
      const admitidos = [...propios, ...ATRIBUTOS_COMUNES].join(', ');
      throw new ErrorConversion(
        k.linea,
        `El atributo «${a.k}» no existe en la regla ${r.id} (admite: ${admitidos})`,
      );
    }
    if (clave === 'ejemplo') r.ejemplos.push(a.v);
    else if (clave === 'requisitos') {
      r.requisitos = list(a.v);
      r.lineaRequisitos = k.linea;
    } else if (clave === 'mensaje') r.mensaje = unquote(a.v);
    else if (clave === 'calculo') r.calculo = a.v;
    else if (clave === 'campo') r.campo = a.v;
    else if (clave === 'cuando') r.cuando = a.v;
  }
  r.nombre = r.texto;
  return r;
}

/**
 * Un paso con alternativas es una bifurcación: el camino principal es la rama
 * «a» (`2` → `2a`) y las alternativas siguen con «b», «c»… (se escriben así en
 * `spec.md`). Cambia `pasos` en el sitio y lo devuelve.
 */
export function letraPrincipal<T extends { n: string }>(
  pasos: T[],
  alts: { n: string }[],
): T[] {
  pasos.forEach((p) => {
    if (
      /^\d+$/.test(p.n) &&
      alts.some((a) => parseInt(a.n, 10) === parseInt(p.n, 10))
    )
      p.n += 'a';
  });
  return pasos;
}

/** Acción de una entidad que dispara un paso (`[Transferencia.Enviar]`). */
export interface AccionPaso {
  entidad: string;
  nombre: string;
}

/**
 * Patrón (fuente de una regex) de `Entidad.Operación`, con dos grupos: la
 * entidad y la operación. La operación puede llevar espacios (al final también:
 * quien la use la recorta). Lo comparten los pasos (`[Entidad.Operación]`) y
 * las acciones de pantalla del wireframe (`lanza=` y `accion:`), para que
 * acepten los mismos nombres.
 */
export const PATRON_ENTIDAD_OPERACION =
  '([A-ZÁÉÍÓÚÑ]\\w*)\\.([A-ZÁÉÍÓÚÑ][\\wáéíóúñ ]*)';

const RE_ENTIDAD_OPERACION_ENTERA = new RegExp(`^${PATRON_ENTIDAD_OPERACION}$`);

/**
 * `texto` entero (sin los espacios de los lados) como `Entidad.Operación`, o
 * `null` si no lo es (`"Cuenta.Crear"` → `{ entidad: 'Cuenta', nombre: 'Crear' }`).
 */
export function leerEntidadOperacion(texto: string): AccionPaso | null {
  const m = texto.trim().match(RE_ENTIDAD_OPERACION_ENTERA);
  return m ? { entidad: m[1], nombre: m[2].trim() } : null;
}

/** Paso tal como lo produce `parseStep` (forma intermedia), sin la línea: la pone quien lo llama. */
export interface PasoLeido {
  /** `1`, `2`, `2b`…; `''` si la línea no empieza por `n. `. */
  n: string;
  /** Texto sin `-> P-nn`, sin `[VAL-nn]` y sin `[Entidad.Operación]`. */
  text: string;
  /** Pantalla a la que lleva (`P-nn`), o `null`. */
  screen: string | null;
  /** Referencias `[VAL-nn]` (sin corchetes). */
  rules: string[];
  accion: AccionPaso | null;
}

/** Paso con la línea de `spec.md` de la que sale. */
export interface PasoIntermedio extends PasoLeido {
  linea: number;
}

/**
 * Un paso de un caso de uso o de un escenario: `"2. Texto [VAL-04] -> P-02"`.
 * - `-> P-nn` al final es la pantalla del paso (se quita del texto); en medio
 *   del texto también cuenta, pero se deja en el texto.
 * - `[VAL-nn]` (cualquier tipo de `REF_TYPES`) pasa a `rules` y se quita del texto.
 * - `[Entidad.Operación]` es la acción de la entidad que dispara el paso.
 * No lanza errores: lo que no encaja se queda en el texto.
 */
export function parseStep(line: string): PasoLeido {
  const m = line.match(/^(\w+)\.\s+(.*)$/);
  const n = m ? m[1] : '';
  let text = m ? m[2] : line;
  let screen: string | null = null;
  const go = text.match(/\s*->\s*(P-\d{2})\s*$/);
  if (go) {
    screen = go[1];
    text = text.slice(0, go.index);
  } else {
    const inline = text.match(/->\s*(P-\d{2})/);
    if (inline) screen = inline[1];
  }
  const rules = [
    ...text.matchAll(new RegExp(`\\[((?:${REF_TYPES})-\\d{2})\\]`, 'g')),
  ].map((x) => x[1]);
  text = text
    .replace(new RegExp(`\\s*\\[((?:${REF_TYPES})-\\d{2})\\]`, 'g'), '')
    .trim();
  // "[Transferencia.Enviar]": el paso dispara esa acción de la entidad
  // (con sus validaciones y reglas)
  const acc = text.match(new RegExp(`\\s*\\[${PATRON_ENTIDAD_OPERACION}\\]`));
  let accion: AccionPaso | null = null;
  if (acc) {
    accion = { entidad: acc[1], nombre: acc[2].trim() };
    text = (
      text.slice(0, acc.index) + text.slice(acc.index! + acc[0].length)
    ).trim();
  }
  return { n, text, screen, rules, accion };
}

/**
 * Clave de una cabecera `## Sección`: minúsculas, sin tildes y con guiones en
 * lugar de espacios (`"Preguntas abiertas"` → `"preguntas-abiertas"`).
 */
export const claveSeccion = (h: string): string =>
  h
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-');
