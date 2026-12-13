/**
 * Parser del bloque ```` ```escenario ````, portado de `parsers.escenario` de
 * `hs-core.js` del prototipo (`human-spec/prototipos/src/hs-core.js`).
 *
 * Diferencias con el prototipo:
 * - Los errores son `ErrorConversion` con la línea de `spec.md`: bloque vacío,
 *   título que no es `ESC-nn · Nombre`, `caso` que falta o no es `CU-nn` (el
 *   prototipo dejaba el escenario sin caso y no salía en ninguno) y paso que no
 *   empieza por su número.
 * - No se porta `_txt` (huella).
 * - El escenario no se anida en su caso de uso: lo hace `mdToJson` por `caso`.
 */
import {
  ErrorConversion,
  kvBlock,
  list,
  parseStep,
  type PasoIntermedio,
} from '../helpers.js';

/** Escenario tal como lo produce `parseEscenario` (forma intermedia). */
export interface EscenarioIntermedio {
  /** `ESC-01`. */
  id: string;
  nombre: string;
  /** Caso de uso al que pertenece (`CU-nn`). */
  caso: string;
  /** `feliz` si no se indica; el parser no comprueba que sea un valor válido. */
  tipo: string;
  /** Reglas que demuestra (`VAL-09`, `RUI-06`…). */
  prueba: string[];
  partida: string;
  pasos: PasoIntermedio[];
  /** Lo que se espera ver: una línea `- texto` por elemento (`n` vacío). */
  espera: PasoIntermedio[];
  /** Línea de `spec.md` del título. */
  linea: number;
  /** Línea de `caso`. */
  lineaCaso: number;
  /** Línea de `tipo`, si lo tiene. */
  lineaTipo?: number;
  /** Línea de `prueba`, si lo tiene. */
  lineaPrueba?: number;
}

const RE_ID = /^ESC-\d{2}$/;
const RE_CASO = /^CU-\d{2}$/;

/**
 * ```` ```escenario ````: el título es `ESC-nn · Nombre` y las claves `caso`
 * (`CU-nn`), `tipo`, `prueba` (lista), `partida`, `pasos:` (una línea por paso)
 * y `espera:` (una línea `- texto` por cosa que se espera, con `parseStep`);
 * otras claves se ignoran.
 *
 * @param lineas Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lineas[0]`.
 * @throws ErrorConversion si el bloque está vacío, el título no es
 *   `ESC-nn · Nombre`, falta `caso` o no es `CU-nn`, o un paso no empieza por
 *   su número.
 */
export function parseEscenario(
  lineas: string[],
  lineaInicial: number,
): EscenarioIntermedio {
  const b = kvBlock(lineas, lineaInicial);
  if (b.id === null || !RE_ID.test(b.id) || !b.name)
    throw new ErrorConversion(
      b.linea,
      `Título de escenario «${b.title}»: se espera «ESC-nn · Nombre»`,
    );
  const caso = b.get('caso');
  if (!caso)
    throw new ErrorConversion(
      b.linea,
      `El escenario ${b.id} no dice su caso de uso («caso: CU-nn»)`,
    );
  if (!RE_CASO.test(caso.value))
    throw new ErrorConversion(
      caso.linea,
      `El caso «${caso.value}» del escenario ${b.id}: se espera «CU-nn»`,
    );
  const pasos = b.get('pasos');
  return {
    id: b.id,
    nombre: b.name,
    caso: caso.value,
    tipo: b.get('tipo')?.value || 'feliz',
    prueba: list(b.get('prueba')?.value),
    partida: b.get('partida')?.value || '',
    pasos: (pasos?.list ?? []).map((l, i) => {
      const paso = parseStep(l);
      if (!paso.n)
        throw new ErrorConversion(
          pasos!.listLineas[i],
          `El paso «${l}» del escenario ${b.id} no empieza por su número («1. », «2. »…)`,
        );
      return { ...paso, linea: pasos!.listLineas[i] };
    }),
    espera: (b.get('espera')?.list ?? []).map((l, i) => ({
      ...parseStep(l.replace(/^-\s*/, '')),
      linea: b.get('espera')!.listLineas[i],
    })),
    linea: b.linea,
    lineaCaso: caso.linea,
    lineaTipo: b.get('tipo')?.linea,
    lineaPrueba: b.get('prueba')?.linea,
  };
}
