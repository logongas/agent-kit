/**
 * Parser del bloque ```` ```breadboard ````, portado de `parsers.breadboard`
 * de `hs-core.js` del prototipo (`human-spec/prototipos/src/hs-core.js`).
 *
 * Diferencias con el prototipo:
 * - Los errores son `ErrorConversion` con la línea de `spec.md`: bloque vacío,
 *   cabecera de pantalla que no es `P-nn Nombre`, affordance antes de la
 *   primera pantalla (el prototipo fallaba con un `TypeError`), affordance que
 *   no es `- [Nombre] …` y destino `->` que no es un `P-nn` (el prototipo los
 *   ignoraba sin avisar).
 * - No se porta `_txt`/`_bbTxt` (huellas).
 * - La fusión con el wireframe de cada pantalla no se hace aquí.
 */
import { ErrorConversion } from '../helpers.js';

/** Lo que el usuario puede hacer en una pantalla (`- [Enviar] -> P-05`). */
export interface AffordanceIntermedia {
  /** Lo de entre corchetes. */
  nombre: string;
  /** El texto que sigue era exactamente `campo`: es un campo de entrada. */
  campo: boolean;
  /** El texto libre que sigue a los corchetes (sin el destino) si no era `campo`; `''` si no hay. */
  extra: string;
  /** Pantalla a la que lleva (`P-nn`), o `null`. */
  destino: string | null;
  /** Línea de `spec.md` de la affordance. */
  linea: number;
}

/** Pantalla del breadboard con sus affordances. */
export interface PantallaBreadboardIntermedia {
  /** `P-01`. */
  id: string;
  /** `Mis cuentas`. */
  nombre: string;
  affs: AffordanceIntermedia[];
  /** Línea de `spec.md` de la cabecera `P-nn Nombre`. */
  linea: number;
}

const RE_PANTALLA = /^(P-\d{2})\s+(\S.*)$/;
const RE_AFFORDANCE = /^-\s*\[([^\]]+)\]\s*(.*)$/;
const RE_DESTINO = /->\s*(P-\d{2})\b/;

/**
 * ```` ```breadboard ````: una línea sin sangría por pantalla (`P-nn Nombre`)
 * y, sangradas debajo, sus affordances `- [Nombre] campo` o
 * `- [Nombre] texto libre -> P-nn`. Devuelve una entrada por pantalla, en el
 * orden en que están escritas.
 *
 * @param lineas Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lineas[0]`.
 * @throws ErrorConversion si el bloque está vacío o una línea no encaja.
 */
export function parseBreadboard(
  lineas: string[],
  lineaInicial: number,
): PantallaBreadboardIntermedia[] {
  const pantallas: PantallaBreadboardIntermedia[] = [];
  lineas.forEach((raw, i) => {
    if (!raw.trim()) return;
    const linea = lineaInicial + i;
    const texto = raw.trim();
    if (!/^\s/.test(raw)) {
      const m = texto.match(RE_PANTALLA);
      if (!m)
        throw new ErrorConversion(
          linea,
          `Pantalla «${texto}»: se espera «P-nn Nombre» (p. ej. «P-01 Mis cuentas»)`,
        );
      pantallas.push({ id: m[1], nombre: m[2], affs: [], linea });
      return;
    }
    const actual = pantallas[pantallas.length - 1];
    if (!actual)
      throw new ErrorConversion(
        linea,
        `«${texto}» va antes de la primera pantalla: cada pantalla empieza con «P-nn Nombre»`,
      );
    const m = texto.match(RE_AFFORDANCE);
    if (!m)
      throw new ErrorConversion(
        linea,
        `Affordance «${texto}»: se espera «- [Nombre] campo» o «- [Nombre] -> P-nn»`,
      );
    let resto = m[2];
    let destino: string | null = null;
    const go = resto.match(RE_DESTINO);
    if (go) {
      destino = go[1];
      resto = resto.slice(0, go.index).trim();
    } else if (resto.includes('->'))
      throw new ErrorConversion(
        linea,
        `Affordance «${texto}»: tras «->» se espera una pantalla «P-nn»`,
      );
    actual.affs.push({
      nombre: m[1],
      campo: resto === 'campo',
      extra: resto !== 'campo' ? resto : '',
      destino,
      linea,
    });
  });
  if (!pantallas.length)
    throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
  return pantallas;
}
