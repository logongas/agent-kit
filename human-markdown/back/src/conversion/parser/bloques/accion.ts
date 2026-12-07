/**
 * Parser del bloque ```` ```accion ````, portado de `parsers.accion` de
 * `hs-core.js` del prototipo (`human-spec/prototipos/src/hs-core.js`).
 *
 * Diferencias con el prototipo:
 * - Los errores son `ErrorConversion` con la línea de `spec.md`: bloque vacío y
 *   cabecera sin ` · ` (el prototipo dejaba el nombre vacío y la clave `Entidad.`).
 * - No se porta `_txt` (huella).
 */
import {
  ErrorConversion,
  kv,
  list,
  ruleNode,
  tree,
  type ReglaIntermedia,
} from '../helpers.js';

/** Acción (operación de una entidad) tal como la produce `parseAccion` (forma intermedia). */
export interface AccionIntermedia {
  entidad: string;
  nombre: string;
  /** `Entidad.Nombre`, la clave con la que los pasos la referencian. */
  key: string;
  actor: string;
  /** `R-nn`. */
  requisitos: string[];
  envia: string;
  /** Reglas `VAL-nn`, con `entidad` y `accion` en su contexto. */
  valida: ReglaIntermedia[];
  /** Reglas `RN-nn`, con `entidad` y `accion` en su contexto. */
  hace: ReglaIntermedia[];
  alcance?: string;
  /** Motivo por el que la operación no se permite (`no: …`). */
  no?: string;
  /** Línea de `spec.md` de la cabecera `Entidad · Operación`. */
  linea: number;
  /** Línea de `actor`, si lo tiene. */
  lineaActor?: number;
  /** Línea de `requisitos`, si lo tiene. */
  lineaRequisitos?: number;
}

/**
 * ```` ```accion ````: la primera línea es `Entidad · Operación`. Las claves
 * `actor`, `requisitos` (lista), `envia`, `alcance`, `no`, `valida:` (reglas
 * `VAL`) y `hace:` (reglas `RN`); otras claves se ignoran.
 *
 * @param lineas Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lineas[0]`.
 * @throws ErrorConversion si el bloque está vacío, la cabecera no es
 *   `Entidad · Operación` o una regla tiene un atributo que no admite.
 */
export function parseAccion(
  lineas: string[],
  lineaInicial: number,
): AccionIntermedia {
  const [head, ...body] = tree(lineas, lineaInicial);
  if (!head) throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
  const [entidad, ...rest] = head.text.split(' · ');
  const nombre = rest.join(' · ').trim();
  if (!entidad.trim() || !nombre)
    throw new ErrorConversion(
      head.linea,
      `Cabecera de acción «${head.text}»: se espera «Entidad · Operación»`,
    );
  const acc: AccionIntermedia = {
    entidad: entidad.trim(),
    nombre,
    key: `${entidad.trim()}.${nombre}`,
    actor: '',
    requisitos: [],
    envia: '',
    valida: [],
    hace: [],
    linea: head.linea,
  };
  for (const n of [...head.kids, ...body]) {
    const a = kv(n.text);
    if (!a) continue;
    if (a.k === 'actor') {
      acc.actor = a.v;
      acc.lineaActor = n.linea;
    } else if (a.k === 'requisitos') {
      acc.requisitos = list(a.v);
      acc.lineaRequisitos = n.linea;
    } else if (a.k === 'envia') acc.envia = a.v;
    else if (a.k === 'alcance') acc.alcance = a.v;
    else if (a.k === 'no') acc.no = a.v;
    else if (a.k === 'valida' || a.k === 'hace')
      acc[a.k] = n.kids.map((k) =>
        ruleNode(k, { entidad: acc.entidad, accion: acc.nombre }),
      );
  }
  return acc;
}
