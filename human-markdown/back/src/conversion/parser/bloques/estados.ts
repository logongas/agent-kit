/**
 * Parser del bloque ```` ```estados ````, portado de `parsers.estados` de
 * `hs-core.js` del prototipo (`human-spec/prototipos/src/hs-core.js`).
 *
 * Diferencias con el prototipo:
 * - Los errores son `ErrorConversion` con la línea de `spec.md`: bloque vacío
 *   (el prototipo fallaba con un `TypeError`) y transición mal formada (el
 *   prototipo la descartaba sin avisar).
 * - No se porta `_txt` (huella).
 */
import { ErrorConversion } from '../helpers.js';

/** Transición de un diagrama de estados (`Abierta -> Cerrada : cerrar [guarda]`). */
export interface TransicionIntermedia {
  /** Estado de origen (`[*]` es el inicio). */
  from: string;
  /** Estado de destino (`[*]` es el final). */
  to: string;
  /** Lo que la provoca; `''` si no hay. */
  label: string;
  /** Condición entre corchetes al final de la etiqueta; `''` si no hay. */
  guard: string;
  /** Línea de `spec.md` de la transición. */
  linea: number;
}

/** Diagrama de estados de una entidad tal como lo produce `parseEstados` (forma intermedia). */
export interface EstadosIntermedio {
  entidad: string;
  trans: TransicionIntermedia[];
  /** Línea de `spec.md` de la entidad (la primera del bloque). */
  linea: number;
}

const RE_TRANSICION = /^(\S+)\s*->\s*(\S+)\s*(?::\s*(.*))?$/;

/**
 * ```` ```estados ````: la primera línea es la entidad y cada línea siguiente
 * una transición `Origen -> Destino : etiqueta [guarda]` (la etiqueta y la
 * guarda son opcionales; la guarda es lo que va entre corchetes al final).
 *
 * @param lineas Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lineas[0]`.
 * @throws ErrorConversion si el bloque está vacío o una línea no es una
 *   transición `Origen -> Destino`.
 */
export function parseEstados(
  lineas: string[],
  lineaInicial: number,
): EstadosIntermedio {
  const cuerpo = lineas
    .map((raw, i) => ({ texto: raw.trim(), linea: lineaInicial + i }))
    .filter((l) => l.texto);
  const cabecera = cuerpo.shift();
  if (!cabecera)
    throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
  const trans = cuerpo.map(({ texto, linea }) => {
    const m = texto.match(RE_TRANSICION);
    if (!m)
      throw new ErrorConversion(
        linea,
        `Transición «${texto}»: se espera «Origen -> Destino : etiqueta [guarda]»`,
      );
    let label = m[3] || '';
    let guard = '';
    const g = label.match(/\[(.+)\]\s*$/);
    if (g) {
      guard = g[1];
      label = label.slice(0, g.index).trim();
    }
    return { from: m[1], to: m[2], label, guard, linea };
  });
  return { entidad: cabecera.texto, trans, linea: cabecera.linea };
}
