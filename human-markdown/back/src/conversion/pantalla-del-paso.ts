/**
 * En qué pantalla ocurre un paso de un caso de uso, de una alternativa o de un
 * escenario, sobre el modelo intermedio, y si un paso es algo que hace la
 * persona. Solo lo calcula el back (`ocurreEn` en `spec.json` y la
 * comprobación de `build`) y el front solo lo lee.
 *
 * No confundir con `screen` del paso (`-> P-nn`), que es la pantalla a la que
 * lleva el paso.
 */
import type { PasoLeido } from './parser/helpers.js';

/** Verbos de un paso que es algo que hace la persona en la pantalla en la que está. */
const ACCION_DE_PERSONA =
  /\b(pulsa|toca|selecciona|elige|escribe|rellena|marca|introduce|pestaña)\b/i;

/** El paso es algo que hace la persona (y no lo que ve o lo que pasa). */
export function esAccionDePersona(texto: string): boolean {
  return ACCION_DE_PERSONA.test(texto);
}

/** Lo que usa la regla de un paso. */
export type PasoConPantalla = Pick<PasoLeido, 'text' | 'screen'>;

/** Lo que usa la regla de un caso de uso. */
export interface CasoConPantallas {
  /** `pantallas:` del caso de uso (`P-nn`); la primera es donde empieza. */
  pantallas: string[];
  /** Rama principal (con el sufijo `a` de `letraPrincipal`, si lo tiene). */
  pasos: (PasoConPantalla & Pick<PasoLeido, 'n'>)[];
}

/**
 * Pantalla en la que ocurre el paso `i` de `pasos`, empezando por `inicial`:
 * la última pantalla a la que han llevado los pasos anteriores (o `inicial`),
 * salvo que el paso lleve a una pantalla (`-> P-nn`) y no sea algo que hace la
 * persona (`esAccionDePersona`), que entonces ocurre en esa.
 * Un `i` negativo cuenta como 0 y uno fuera de `pasos` da la pantalla vigente
 * tras el último paso.
 */
function regla(inicial: string, pasos: PasoConPantalla[], i: number): string {
  let s = inicial;
  i = Math.max(0, i);
  for (let k = 0; k < Math.min(i, pasos.length); k++)
    if (pasos[k].screen) s = pasos[k].screen!;
  const p = pasos[i];
  return p?.screen && !esAccionDePersona(p.text) ? p.screen : s;
}

/**
 * Pantalla en la que ocurre el paso `i` (índice en `caso.pasos`) del caso de
 * uso, o `null` si el caso de uso no tiene pantallas.
 */
export function pantallaDelPaso(
  caso: CasoConPantallas,
  i: number,
): string | null {
  const inicial = caso.pantallas[0];
  return inicial ? regla(inicial, caso.pasos, i) : null;
}

/**
 * Pantalla en la que ocurre una alternativa: la del paso del que sale (`2b` →
 * el paso `2`, que en el modelo intermedio es `2a`), buscado por su número sin
 * la letra. Si no hay paso con ese número, el de la posición `número - 1`, como
 * el front. `null` si el caso de uso no tiene pantallas.
 */
export function pantallaDeAlternativa(
  caso: CasoConPantallas,
  alternativa: Pick<PasoLeido, 'n'>,
): string | null {
  const num = parseInt(alternativa.n, 10);
  const k = caso.pasos.findIndex((p) => parseInt(p.n, 10) === num);
  return pantallaDelPaso(caso, k >= 0 ? k : Math.max(0, num - 1 || 0));
}

/** Pantalla en la que ocurre cada paso del caso de uso, en orden (`null` sin pantallas). */
export function pantallasDePasos(caso: CasoConPantallas): (string | null)[] {
  return caso.pasos.map((_, i) => pantallaDelPaso(caso, i));
}

/** Pantalla en la que ocurre cada alternativa del caso de uso, en orden (`null` sin pantallas). */
export function pantallasDeAlternativas(
  caso: CasoConPantallas & { alternativas: Pick<PasoLeido, 'n'>[] },
): (string | null)[] {
  return caso.alternativas.map((a) => pantallaDeAlternativa(caso, a));
}

/**
 * Pantalla en la que ocurre cada paso de un escenario, en orden: la misma
 * regla sobre sus pasos, empezando por la primera pantalla de su caso de uso
 * (`caso:`). Todo `null` si el caso de uso no tiene pantallas o no se da.
 */
export function pantallasDeEscenario(
  caso: Pick<CasoConPantallas, 'pantallas'> | undefined,
  escenario: { pasos: PasoConPantalla[] },
): (string | null)[] {
  const inicial = caso?.pantallas[0];
  return escenario.pasos.map((_, i) =>
    inicial ? regla(inicial, escenario.pasos, i) : null,
  );
}
