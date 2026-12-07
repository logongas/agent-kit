/**
 * Parser del bloque ```` ```diagrama ````, portado de `parsers.diagrama` de
 * `hs-core.js` del prototipo (`human-spec/prototipos/src/hs-core.js`).
 *
 * El bloque declara un diagrama parcial: la primera línea es su nombre y las
 * siguientes lo que entra, separado por comas (entidades o pantallas `P-nn`).
 * Si el destino son entidades o pantallas lo decide la sección donde está el
 * bloque (`parseSpec`), no este parser.
 *
 * Diferencias con el prototipo:
 * - Los errores son `ErrorConversion` con la línea de `spec.md`: bloque vacío
 *   (el prototipo fallaba con un `TypeError`) y diagrama sin nada dentro (el
 *   prototipo devolvía `items` vacío).
 * - No se porta `_txt` (huella).
 */
import { ErrorConversion } from '../helpers.js';

/** Diagrama parcial tal como lo produce `parseDiagrama` (forma intermedia). */
export interface DiagramaIntermedio {
  nombre: string;
  /** Entidades tal cual están escritas, o pantallas normalizadas a `P-nn`. */
  items: string[];
  /** Línea de `spec.md` de cada elemento de `items` (misma posición). */
  lineasItems: number[];
  /** Línea de `spec.md` del nombre. */
  linea: number;
}

/**
 * ```` ```diagrama ````: nombre en la primera línea y, debajo, los elementos
 * separados por comas (pueden repartirse en varias líneas). Un elemento que
 * empieza por `P-nn` se queda en ese `P-nn` (se descarta el nombre de la
 * pantalla que lo acompañe).
 *
 * @param lineas Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lineas[0]`.
 * @throws ErrorConversion si el bloque está vacío o el diagrama no tiene
 *   ningún elemento.
 */
export function parseDiagrama(
  lineas: string[],
  lineaInicial: number,
): DiagramaIntermedio {
  const cuerpo = lineas
    .map((raw, i) => ({ texto: raw.trim(), linea: lineaInicial + i }))
    .filter((l) => l.texto);
  const cabecera = cuerpo.shift();
  if (!cabecera)
    throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
  const elementos = cuerpo
    .flatMap((l) =>
      l.texto
        .split(',')
        .map((x) => ({ texto: x.trim(), linea: l.linea }))
        .filter((x) => x.texto),
    )
    .map((x) => ({
      texto: x.texto.match(/^(P-\d{2})\b/)?.[1] || x.texto,
      linea: x.linea,
    }));
  const items = elementos.map((x) => x.texto);
  if (!items.length)
    throw new ErrorConversion(
      cabecera.linea,
      `El diagrama «${cabecera.texto}» no tiene nada dentro: debajo del nombre se esperan las entidades o las pantallas separadas por comas`,
    );
  return {
    nombre: cabecera.texto,
    items,
    lineasItems: elementos.map((x) => x.linea),
    linea: cabecera.linea,
  };
}
