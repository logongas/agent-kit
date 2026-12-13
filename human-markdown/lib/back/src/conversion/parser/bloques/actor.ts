/**
 * Parser del bloque ```` ```actor ````, portado de `parsers.actor` de
 * `hs-core.js` del prototipo (`human-spec/prototipos/src/hs-core.js`).
 */
import { kvBlock, list } from '../helpers.js';

/** Actor tal como lo produce `parseActor` (forma intermedia, antes de armar el `spec.json`). */
export interface ActorIntermedio {
  /** Título del bloque. */
  nombre: string;
  /** `persona` si no se indica. */
  icono: string;
  identifica?: string;
  /** Casos de uso que hace (`CU-nn`). */
  puede: string[];
  /** `true` solo con `externo: sí`. */
  externo: boolean;
  nota?: string;
  /** Línea de `spec.md` del título. */
  linea: number;
  /** Línea del `icono`, si lo tiene. */
  lineaIcono?: number;
  /** Línea de `puede`, si lo tiene. */
  lineaPuede?: number;
}

/**
 * ```` ```actor ````: el título es el nombre y las claves `icono`, `identifica`,
 * `puede` (lista), `externo` (`sí`) y `nota`; otras claves se ignoran.
 *
 * @param lineas Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lineas[0]`.
 * @throws ErrorConversion si el bloque está vacío.
 */
export function parseActor(
  lineas: string[],
  lineaInicial: number,
): ActorIntermedio {
  const b = kvBlock(lineas, lineaInicial);
  return {
    nombre: b.title,
    icono: b.get('icono')?.value || 'persona',
    identifica: b.get('identifica')?.value,
    puede: list(b.get('puede')?.value),
    externo: b.get('externo')?.value === 'sí',
    nota: b.get('nota')?.value,
    linea: b.linea,
    lineaIcono: b.get('icono')?.linea,
    lineaPuede: b.get('puede')?.linea,
  };
}
