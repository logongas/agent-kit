import { createJavaScriptRegexEngine } from '@shikijs/engine-javascript';
import angularHtml from '@shikijs/langs/angular-html';
import angularTs from '@shikijs/langs/angular-ts';
import java from '@shikijs/langs/java';
import properties from '@shikijs/langs/properties';
import scss from '@shikijs/langs/scss';
import sql from '@shikijs/langs/sql';
import nightOwl from '@shikijs/themes/night-owl';
import { createHighlighterCoreSync, type HighlighterCore, type ThemedToken } from 'shiki/core';

/** Un trozo de una línea que va todo igual. */
export interface Trozo {
  readonly texto: string;
  /** Sin decirlo, el del texto normal. */
  readonly color?: string;
  readonly cursiva?: boolean;
}

/** Los trozos de una línea, en orden: juntando sus textos sale la línea, sin su final. En una vacía no hay ninguno. */
export type Linea = readonly Trozo[];

/** Un fichero listo para pintarse. */
export interface CodigoColoreado {
  /** La línea n está en la posición n - 1. */
  readonly lineas: readonly Linea[];
  /** Por qué ha salido sin color, para decirlo. `null` si lo lleva. */
  readonly sinColor: string | null;
}

/** Los lenguajes que se colorean, con el nombre que les da el grafo, que es el de Shiki. Otro más se añade aquí. */
const LENGUAJES = {
  'angular-ts': angularTs,
  'angular-html': angularHtml,
  scss,
  java,
  sql,
  properties,
};

/** Más allá, colorear deja la página parada. */
const BYTES_MAXIMOS = 2 * 1024 * 1024,
  LETRAS_MAXIMAS_POR_LINEA = 5_000;

/** Los comentarios de night-owl no se leen bien sobre el fondo del código. */
const COLORES_CAMBIADOS = { '#637777': '#8ea4b3' };

let resaltador: HighlighterCore | undefined;

/** Parte un texto en líneas y las colorea. Tarda: el resultado lo guarda quien lo pide. */
export function colorear(texto: string, lenguaje: string): CodigoColoreado {
  const lineas = partirEnLineas(texto);
  const sinColor = porQueSinColor(texto, lineas, lenguaje);
  if (sinColor) {
    return { lineas: lineas.map((linea) => (linea ? [{ texto: linea }] : [])), sinColor };
  }
  resaltador ??= createHighlighterCoreSync({
    themes: [nightOwl],
    langs: Object.values(LENGUAJES),
    engine: createJavaScriptRegexEngine(),
  });
  const tokens = resaltador.codeToTokensBase(lineas.join('\n'), {
    lang: lenguaje,
    theme: 'night-owl',
    colorReplacements: COLORES_CAMBIADOS,
  });
  return { lineas: tokens.map(juntarIguales), sinColor: null };
}

/** Las líneas de un texto, sin sus finales. El último salto no abre otra línea. */
export function partirEnLineas(texto: string): string[] {
  return texto.replace(/\r?\n$/, '').split(/\r?\n/);
}

function porQueSinColor(texto: string, lineas: readonly string[], lenguaje: string): string | null {
  if (!Object.hasOwn(LENGUAJES, lenguaje)) {
    return `Sin color: no se sabe colorear el lenguaje «${lenguaje}»`;
  }
  if (new Blob([texto]).size > BYTES_MAXIMOS) return 'Sin color: el fichero pasa de 2 MB';
  if (lineas.some((linea) => linea.length > LETRAS_MAXIMAS_POR_LINEA)) {
    return 'Sin color: el fichero tiene una línea de más de 5.000 letras';
  }
  return null;
}

/** Un trozo por cada cambio de aspecto, para pintar los menos posibles. Los espacios no se ven: van con lo de delante. */
function juntarIguales(tokens: readonly ThemedToken[]): Linea {
  const trozos: { texto: string; color?: string; cursiva: boolean }[] = [];
  for (const { content: texto, color, fontStyle = 0 } of tokens) {
    // La cursiva es el primer bit. El tema no usa la negrita ni el subrayado en estos lenguajes
    const cursiva = fontStyle > 0 && (fontStyle & 1) === 1;
    const ultimo = trozos.at(-1);
    if (ultimo && ((ultimo.color === color && ultimo.cursiva === cursiva) || !texto.trim())) {
      ultimo.texto += texto;
    } else {
      trozos.push({ texto, color, cursiva });
    }
  }
  return trozos.filter(({ texto }) => texto);
}
