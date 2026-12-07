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
 * - La fusión con el breadboard de la pantalla (`affs`) no se hace aquí.
 */
import {
  ErrorConversion,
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

/** Componente de lo que va entre corchetes de una fila. */
function componente(
  inner: string,
  linea: number,
  fila: string,
): ComponenteIntermedio {
  const tipo = inner.match(/^\s*(\w+)/)?.[1];
  if (!tipo)
    throw new ErrorConversion(
      linea,
      `Componente «[${inner}]» en «${fila}»: tiene que empezar por su tipo (p. ej. «[boton "Enviar"]»)`,
    );
  return {
    tipo,
    textos: [...inner.matchAll(/"([^"]*)"/g)].map((y) => y[1]),
    alto: +(inner.match(/alto=(\d+)/)?.[1] || 0),
    destino: inner.match(/->\s*(P-\d{2})/)?.[1] || null,
    linea,
  };
}

/** Columnas de una línea `fila:` (lo que va después de los dos puntos). */
function fila(resto: string, linea: number): FilaIntermedia {
  return resto.split(/\s\|\s/).map((col) => {
    const comps = [...col.matchAll(RE_COMPONENTE)].map((x) =>
      componente(x[1], linea, `fila:${resto}`),
    );
    if (!comps.length)
      throw new ErrorConversion(
        linea,
        `Fila sin componentes en «${col.trim()}»: cada columna lleva uno o más «[tipo "texto"]»`,
      );
    return comps;
  });
}

/**
 * ```` ```wireframe ````: la primera línea es `P-nn Nombre` y cada línea
 * siguiente empieza por:
 * - `datos:` entidades que usa, separadas por comas;
 * - `dialogo:` título, si la pantalla es un diálogo;
 * - `sistema:` actor, si no es una pantalla sino su cola de peticiones;
 * - `fila:` columnas separadas por ` | `, cada una con componentes
 *   `[tipo "texto" alto=N -> P-nn]`;
 * - `pestana:` nombre; las filas siguientes solo se ven con esa pestaña;
 * - `ui:` una regla `RUI-nn · texto`.
 *
 * Con pestañas, `filasComunes` son las filas anteriores a la primera y `filas`
 * esas más las de la primera pestaña (el boceto principal).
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
    } else if (t.startsWith('fila:')) dest.push(fila(t.slice(5), linea));
    else
      throw new ErrorConversion(
        linea,
        `Línea «${t}» no reconocida en el wireframe: debe empezar por datos:, dialogo:, sistema:, fila:, pestana: o ui:`,
      );
  }
  if (scr.pestanas.length) {
    const comunes = scr.filas;
    scr.filasComunes = comunes;
    scr.filas = [...comunes, ...scr.pestanas[0].filas];
  }
  return scr;
}
