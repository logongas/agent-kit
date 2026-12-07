/**
 * Parser del bloque ```` ```wireframe ````, portado de `parsers.wireframe` de
 * `hs-core.js` del prototipo (`human-spec/prototipos/src/hs-core.js`).
 *
 * Diferencias con el prototipo:
 * - Los errores son `ErrorConversion` con la línea de `spec.md`: bloque vacío,
 *   cabecera que no es `P-nn Nombre`, línea de un tipo que no existe,
 *   `pestana:` sin nombre, `ui:` que no es una regla `RUI-nn · texto`, fila con
 *   una columna sin componentes o componente mal formado (el prototipo se
 *   saltaba las líneas desconocidas y fallaba con un `TypeError` en un
 *   componente sin tipo).
 * - No se porta `_txt` (huella).
 * - Acciones de pantalla (no estaban en el prototipo): `lanza=Entidad.Operación`
 *   en un componente y líneas `accion: Entidad.Operación · cuándo`, juntas en
 *   `acciones`. Son errores un componente con más de un `lanza=`, un `lanza=` o
 *   un `accion:` que no es `Entidad.Operación` y un `accion:` sin cuándo.
 * - La fusión con el breadboard de la pantalla (`affs`) no se hace aquí.
 */
import {
  ErrorConversion,
  leerEntidadOperacion,
  list,
  ruleNode,
  type ReglaIntermedia,
} from '../helpers.js';

/** Componente de una fila (`[boton "Enviar" -> P-05]`). */
export interface ComponenteIntermedio {
  /** Primera palabra de entre corchetes (`boton`, `tabla`…). */
  tipo: string;
  /** Los textos entre comillas, en orden. */
  textos: string[];
  /** `alto=N`; `0` si no hay. */
  alto: number;
  /** Pantalla a la que lleva (`-> P-nn`), o `null`. */
  destino: string | null;
  /** Línea de `spec.md` de la `fila:` del componente. */
  linea: number;
}

/** Una fila: columnas (separadas por ` | `) de componentes. */
export type FilaIntermedia = ComponenteIntermedio[][];

/** Lo que solo se ve con una pestaña elegida. */
export interface PestanaIntermedia {
  nombre: string;
  filas: FilaIntermedia[];
}

/**
 * Operación de una entidad que se hace en la pantalla, declarada con `lanza=`
 * en un componente o con una línea `accion:`.
 */
export interface AccionPantallaIntermedia {
  entidad: string;
  nombre: string;
  /** Cuándo se lanza: el de la línea `accion:` o el que sale del tipo del componente. */
  cuando: string;
  /** Línea de `spec.md` de la `fila:` o de la `accion:`. */
  linea: number;
}

/** Pantalla tal como la produce `parseWireframe` (forma intermedia, antes de fusionarla con el breadboard). */
export interface WireframeIntermedio {
  id: string;
  nombre: string;
  /** Título del diálogo (`dialogo:`), o `null` si es una pantalla. */
  dialogo: string | null;
  /** Actor de la cola de peticiones (`sistema:`), o `null`. */
  sistema: string | null;
  datos: string[];
  /** Con pestañas: lo común más las filas de la primera pestaña. Sin ellas, todas las filas. */
  filas: FilaIntermedia[];
  /** Reglas `RUI-nn` (`ui:`), con `pantalla` en su contexto. */
  ui: ReglaIntermedia[];
  pestanas: PestanaIntermedia[];
  /**
   * Operaciones que se hacen en la pantalla, en el orden en que aparecen (de
   * arriba abajo y de izquierda a derecha; componentes y líneas `accion:`
   * mezclados). Son de la pantalla entera, aunque estén en una pestaña.
   */
  acciones: AccionPantallaIntermedia[];
  /** Solo si hay pestañas: las filas anteriores a la primera. */
  filasComunes?: FilaIntermedia[];
  /** Línea de `spec.md` de la cabecera `P-nn Nombre`. */
  linea: number;
  /** Línea de `sistema:`, si lo tiene. */
  lineaSistema?: number;
  /** Línea de `datos:`, si lo tiene. */
  lineaDatos?: number;
}

const RE_CABECERA = /^(P-\d{2})\s+(\S.*)$/;
const RE_RUI = /^RUI-\d{2} · \S/;
const RE_COMPONENTE = /\[([^\]]+)\]/g;
/**
 * `lanza=` y lo que le sigue hasta el primer espacio: la operación de `lanza=`
 * no lleva espacios, porque detrás pueden ir otros atributos (`-> P-07`, `alto=3`).
 */
const RE_LANZA = /lanza=(\S*)/g;

/** Tipos cuyo «cuándo» es «al cambiar «X»». */
const AL_CAMBIAR = ['campo', 'area', 'editor', 'selector', 'check'];

/**
 * Cuándo se lanza la operación de un componente, según su tipo. `tabla`,
 * `lista`, `tarjeta`, `pestanas` y `cola` nunca nombran un texto (sus textos son
 * columnas, líneas, pestañas o peticiones); los demás nombran el primero, si
 * lo tienen. `boton`, `enlace`, `menu`, `titulo`, `texto`, `nota`, `dato`,
 * `imagen` y cualquier tipo desconocido (lo rechaza la semántica) son «al pulsar».
 */
export function cuandoDelComponente(tipo: string, textos: string[]): string {
  const x = textos[0] ? ` «${textos[0]}»` : '';
  if (['tabla', 'lista', 'tarjeta'].includes(tipo))
    return 'al pulsar un elemento';
  if (tipo === 'pestanas') return 'al cambiar de pestaña';
  if (tipo === 'cola') return 'al llegar una petición';
  if (tipo === 'dialogo') return `al abrir${x}`;
  if (AL_CAMBIAR.includes(tipo)) return `al cambiar${x}`;
  return `al pulsar${x}`;
}

/**
 * Componente de lo que va entre corchetes de una fila. Si lleva `lanza=`, añade
 * su acción a `acciones`.
 */
function componente(
  inner: string,
  linea: number,
  fila: string,
  acciones: AccionPantallaIntermedia[],
): ComponenteIntermedio {
  const tipo = inner.match(/^\s*(\w+)/)?.[1];
  if (!tipo)
    throw new ErrorConversion(
      linea,
      `Componente «[${inner}]» en «${fila}»: tiene que empezar por su tipo (p. ej. «[boton "Enviar"]»)`,
    );
  const textos = [...inner.matchAll(/"([^"]*)"/g)].map((y) => y[1]);
  const lanza = [...inner.matchAll(RE_LANZA)];
  if (lanza.length > 1)
    throw new ErrorConversion(
      linea,
      `Componente «[${inner}]» en «${fila}»: lleva más de un «lanza=»; un componente lanza una operación como mucho`,
    );
  if (lanza.length) {
    const op = leerEntidadOperacion(lanza[0][1]);
    if (!op)
      throw new ErrorConversion(
        linea,
        `Componente «[${inner}]» en «${fila}»: «lanza=${lanza[0][1]}» tiene que ser «lanza=Entidad.Operación», sin espacios (p. ej. «lanza=Cuenta.Crear»)`,
      );
    acciones.push({ ...op, cuando: cuandoDelComponente(tipo, textos), linea });
  }
  return {
    tipo,
    textos,
    alto: +(inner.match(/alto=(\d+)/)?.[1] || 0),
    destino: inner.match(/->\s*(P-\d{2})/)?.[1] || null,
    linea,
  };
}

/**
 * Columnas de una línea `fila:` (lo que va después de los dos puntos). Las
 * acciones de sus componentes (`lanza=`) se añaden a `acciones`, de izquierda a derecha.
 */
function fila(
  resto: string,
  linea: number,
  acciones: AccionPantallaIntermedia[],
): FilaIntermedia {
  return resto.split(/\s\|\s/).map((col) => {
    const comps = [...col.matchAll(RE_COMPONENTE)].map((x) =>
      componente(x[1], linea, `fila:${resto}`, acciones),
    );
    if (!comps.length)
      throw new ErrorConversion(
        linea,
        `Fila sin componentes en «${col.trim()}»: cada columna lleva uno o más «[tipo "texto"]»`,
      );
    return comps;
  });
}

/** Acción de una línea `accion: Entidad.Operación · cuándo` (lo que va después de los dos puntos). */
function accion(resto: string, linea: number): AccionPantallaIntermedia {
  const i = resto.indexOf('·');
  const cuando = i < 0 ? '' : resto.slice(i + 1).trim();
  if (!cuando)
    throw new ErrorConversion(
      linea,
      `Acción «${resto.trim()}»: falta cuándo se lanza; se escribe «accion: Entidad.Operación · cuándo» (p. ej. «accion: Cuenta.Leer · al cargar»)`,
    );
  const op = leerEntidadOperacion(resto.slice(0, i));
  if (!op)
    throw new ErrorConversion(
      linea,
      `Acción «${resto.trim()}»: «${resto.slice(0, i).trim()}» tiene que ser «Entidad.Operación»; se escribe «accion: Entidad.Operación · cuándo» (p. ej. «accion: Cuenta.Leer · al cargar»)`,
    );
  return { ...op, cuando, linea };
}

/**
 * ```` ```wireframe ````: la primera línea es `P-nn Nombre` y cada línea
 * siguiente empieza por:
 * - `datos:` entidades que usa, separadas por comas;
 * - `dialogo:` título, si la pantalla es un diálogo;
 * - `sistema:` actor, si no es una pantalla sino su cola de peticiones;
 * - `fila:` columnas separadas por ` | `, cada una con componentes
 *   `[tipo "texto" alto=N -> P-nn lanza=Entidad.Operación]` (atributos en
 *   cualquier orden después del tipo; `lanza=` uno como mucho y sin espacios);
 * - `accion:` una operación que se hace en la pantalla y no lanza un
 *   componente: `accion: Entidad.Operación · cuándo` (cuándo obligatorio);
 * - `pestana:` nombre; las filas siguientes solo se ven con esa pestaña;
 * - `ui:` una regla `RUI-nn · texto`.
 *
 * Con pestañas, `filasComunes` son las filas anteriores a la primera y `filas`
 * esas más las de la primera pestaña (el boceto principal).
 *
 * `acciones` junta, en orden, las de `lanza=` (con el «cuándo» que sale del
 * tipo del componente, ver `cuandoDelComponente`) y las de `accion:`. Son de
 * la pantalla entera, aunque estén después de un `pestana:`.
 *
 * @param lineas Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lineas[0]`.
 * @throws ErrorConversion si el bloque está vacío o una línea no encaja.
 */
export function parseWireframe(
  lineas: string[],
  lineaInicial: number,
): WireframeIntermedio {
  const cuerpo = lineas
    .map((raw, i) => ({ t: raw.trim(), linea: lineaInicial + i }))
    .filter((l) => l.t);
  const cabecera = cuerpo.shift();
  if (!cabecera)
    throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
  const m = cabecera.t.match(RE_CABECERA);
  if (!m)
    throw new ErrorConversion(
      cabecera.linea,
      `Pantalla «${cabecera.t}»: la primera línea tiene que ser «P-nn Nombre» (p. ej. «P-01 Mis cuentas»)`,
    );
  const scr: WireframeIntermedio = {
    id: m[1],
    nombre: m[2],
    dialogo: null,
    sistema: null,
    datos: [],
    filas: [],
    ui: [],
    pestanas: [],
    acciones: [],
    linea: cabecera.linea,
  };
  let dest = scr.filas;
  for (const { t, linea } of cuerpo) {
    if (t.startsWith('pestana:')) {
      const nombre = t.slice(8).trim();
      if (!nombre)
        throw new ErrorConversion(
          linea,
          'La pestaña no tiene nombre: se espera «pestana: Nombre»',
        );
      scr.pestanas.push({ nombre, filas: (dest = []) });
    } else if (t.startsWith('dialogo:')) scr.dialogo = t.slice(8).trim();
    else if (t.startsWith('sistema:')) {
      scr.sistema = t.slice(8).trim();
      scr.lineaSistema = linea;
    } else if (t.startsWith('datos:')) {
      scr.datos = list(t.slice(6));
      scr.lineaDatos = linea;
    } else if (t.startsWith('ui:')) {
      const regla = t.slice(3).trim();
      if (!RE_RUI.test(regla))
        throw new ErrorConversion(
          linea,
          `Regla «${regla}»: «ui:» se escribe «ui: RUI-nn · texto»`,
        );
      scr.ui.push(
        ruleNode(
          { text: regla, kids: [], ind: 0, linea },
          { pantalla: scr.id },
        ),
      );
    } else if (t.startsWith('fila:'))
      dest.push(fila(t.slice(5), linea, scr.acciones));
    else if (t.startsWith('accion:'))
      scr.acciones.push(accion(t.slice(7), linea));
    else
      throw new ErrorConversion(
        linea,
        `Línea «${t}» no reconocida en el wireframe: debe empezar por datos:, dialogo:, sistema:, fila:, pestana:, accion: o ui:`,
      );
  }
  if (scr.pestanas.length) {
    const comunes = scr.filas;
    scr.filasComunes = comunes;
    scr.filas = [...comunes, ...scr.pestanas[0].filas];
  }
  return scr;
}
