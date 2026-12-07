/**
 * Parser del bloque ```` ```caso-uso ````, portado de `parsers['caso-uso']` de
 * `hs-core.js` del prototipo (`human-spec/prototipos/src/hs-core.js`).
 *
 * Diferencias con el prototipo:
 * - Los errores son `ErrorConversion` con la línea de `spec.md`: bloque vacío,
 *   título que no es `CU-nn · Nombre` (el prototipo dejaba `id` a `null`) y paso
 *   que no empieza por su número (el prototipo lo dejaba con `n` vacío).
 * - No se porta `_txt` (huella).
 * - Los escenarios no se anidan aquí: los junta `mdToJson` por su `caso`.
 */
import {
  ErrorConversion,
  kvBlock,
  letraPrincipal,
  list,
  parseStep,
  type KvItem,
  type PasoIntermedio,
} from '../helpers.js';

/** Caso de uso tal como lo produce `parseCasoUso` (forma intermedia). */
export interface CasoUsoIntermedio {
  /** `CU-01`. */
  id: string;
  nombre: string;
  actor?: string;
  /** `R-nn`. */
  requisitos: string[];
  /** `P-nn`. */
  pantallas: string[];
  /** Rama principal; el paso con alternativas lleva letra (`2` → `2a`). */
  pasos: PasoIntermedio[];
  /** `2b`, `2c`… */
  alternativas: PasoIntermedio[];
  /** Línea de `spec.md` del título. */
  linea: number;
  /** Línea de `actor`, si lo tiene. */
  lineaActor?: number;
  /** Línea de `requisitos`, si lo tiene. */
  lineaRequisitos?: number;
  /** Línea de `pantallas`, si lo tiene. */
  lineaPantallas?: number;
}

const RE_ID = /^CU-\d{2}$/;

/**
 * Pasos de una clave `pasos:` o `alternativas:`: cada línea sangrada es un
 * paso (`parseStep`), que tiene que empezar por su número.
 */
function pasosDe(item: KvItem | undefined, id: string): PasoIntermedio[] {
  return (item?.list ?? []).map((l, i) => {
    const paso = parseStep(l);
    const linea = item!.listLineas[i];
    if (!paso.n)
      throw new ErrorConversion(
        linea,
        `El paso «${l}» del caso de uso ${id} no empieza por su número («1. », «2b. »…)`,
      );
    return { ...paso, linea };
  });
}

/**
 * ```` ```caso-uso ````: el título es `CU-nn · Nombre` y las claves `actor`,
 * `requisitos` y `pantallas` (listas), `pasos:` y `alternativas:` (una línea por
 * paso, ver `parseStep`); otras claves se ignoran. Un paso con alternativas es
 * una bifurcación: su número pasa de `2` a `2a` (`letraPrincipal`).
 *
 * @param lineas Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lineas[0]`.
 * @throws ErrorConversion si el bloque está vacío, el título no es
 *   `CU-nn · Nombre` o un paso no empieza por su número.
 */
export function parseCasoUso(
  lineas: string[],
  lineaInicial: number,
): CasoUsoIntermedio {
  const b = kvBlock(lineas, lineaInicial);
  if (b.id === null || !RE_ID.test(b.id) || !b.name)
    throw new ErrorConversion(
      b.linea,
      `Título de caso de uso «${b.title}»: se espera «CU-nn · Nombre»`,
    );
  const alternativas = pasosDe(b.get('alternativas'), b.id);
  return {
    id: b.id,
    nombre: b.name,
    actor: b.get('actor')?.value,
    requisitos: list(b.get('requisitos')?.value),
    pantallas: list(b.get('pantallas')?.value),
    pasos: letraPrincipal(pasosDe(b.get('pasos'), b.id), alternativas),
    alternativas,
    linea: b.linea,
    lineaActor: b.get('actor')?.linea,
    lineaRequisitos: b.get('requisitos')?.linea,
    lineaPantallas: b.get('pantallas')?.linea,
  };
}
