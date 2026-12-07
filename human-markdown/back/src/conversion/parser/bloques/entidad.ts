/**
 * Parser del bloque ```` ```entidad ````, portado de `parsers.entidad` de
 * `hs-core.js` del prototipo (`human-spec/prototipos/src/hs-core.js`).
 *
 * Diferencias con el prototipo:
 * - Los errores son `ErrorConversion` con la línea de `spec.md`: bloque vacío,
 *   campo sin tipo y relación mal formada (el prototipo dejaba el tipo
 *   `undefined` y se saltaba la relación).
 * - No se porta `_txt` (huella).
 */
import {
  ErrorConversion,
  kv,
  ruleNode,
  splitTop,
  tree,
  type ReglaIntermedia,
} from '../helpers.js';

/** Campo de una entidad (`nombre: tipo, modificadores — nota`). */
export interface CampoIntermedio {
  nombre: string;
  /** Primer elemento de la definición, tal cual (`texto(24)`, `enum(A, B)`…). */
  tipo: string;
  /** El resto de la definición (`obligatorio`, `único`, `> 0`…). */
  mods: string[];
  /** Lo que sigue a ` — `; `''` si no hay. */
  nota: string;
  obligatorio: boolean;
  calculado: boolean;
  /** Línea de `spec.md` del campo. */
  linea: number;
}

/** `tiene 0..N Cuenta`. */
export interface RelacionIntermedia {
  verbo: string;
  card: string;
  destino: string;
  /** Línea de `spec.md` de la relación. */
  linea: number;
}

/** Campo calculado (`CC-nn · campo`): regla con el nombre del campo en `campo`. */
export interface CalculadoIntermedio extends ReglaIntermedia {
  /** Igual que `texto` (el nombre del campo). */
  campo: string;
}

/** Entidad tal como la produce `parseEntidad` (forma intermedia, antes de armar el `spec.json`). */
export interface EntidadIntermedia {
  nombre: string;
  descripcion: string;
  campos: CampoIntermedio[];
  relaciones: RelacionIntermedia[];
  /** Reglas `RES-nn`, con `entidad` en su contexto. */
  restricciones: ReglaIntermedia[];
  /** Reglas `CC-nn`, con `entidad` en su contexto. */
  calculados: CalculadoIntermedio[];
  /** Línea de `spec.md` del nombre. */
  linea: number;
}

const RE_RELACION = /^(.+?)\s+([\d.N]+)\s+(\S+)$/;

/**
 * ```` ```entidad ````: la primera línea es el nombre. Cada `clave: valor`
 * (sangrado bajo el nombre o no) es `descripcion`, `relaciones:` (lista de
 * `verbo cardinalidad Destino`), `restricciones:` (reglas `RES`),
 * `calculados:` (reglas `CC`) o, si es otra clave, un campo
 * `nombre: tipo, modificadores — nota`.
 *
 * @param lineas Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lineas[0]`.
 * @throws ErrorConversion si el bloque está vacío, un campo no tiene tipo, una
 *   relación está mal formada o una regla tiene un atributo que no admite.
 */
export function parseEntidad(
  lineas: string[],
  lineaInicial: number,
): EntidadIntermedia {
  const [head, ...body] = tree(lineas, lineaInicial);
  if (!head) throw new ErrorConversion(lineaInicial, 'El bloque está vacío');
  const nombre = head.text;
  const e: EntidadIntermedia = {
    nombre,
    descripcion: '',
    campos: [],
    relaciones: [],
    restricciones: [],
    calculados: [],
    linea: head.linea,
  };
  for (const n of [...head.kids, ...body]) {
    const a = kv(n.text);
    if (!a) continue;
    if (a.k === 'descripcion') e.descripcion = a.v;
    else if (a.k === 'relaciones')
      for (const r of n.kids) {
        const m = r.text.match(RE_RELACION);
        if (!m)
          throw new ErrorConversion(
            r.linea,
            `Relación mal formada «${r.text}»: se espera «verbo cardinalidad Entidad» (p. ej. «tiene 0..N Cuenta»)`,
          );
        e.relaciones.push({
          verbo: m[1],
          card: m[2],
          destino: m[3],
          linea: r.linea,
        });
      }
    else if (a.k === 'restricciones')
      e.restricciones = n.kids.map((k) => ruleNode(k, { entidad: nombre }));
    else if (a.k === 'calculados')
      e.calculados = n.kids.map((k) => {
        const r = ruleNode(k, { entidad: nombre });
        return { ...r, campo: r.texto };
      });
    else {
      const [def, nota] = a.v.split(' — ');
      const [tipo, ...mods] = splitTop(def);
      if (!tipo)
        throw new ErrorConversion(
          n.linea,
          `El campo «${a.k}» no tiene tipo (se espera «${a.k}: tipo, modificadores»)`,
        );
      e.campos.push({
        nombre: a.k,
        tipo,
        mods,
        nota: nota || '',
        obligatorio: mods.includes('obligatorio'),
        calculado: mods.includes('calculado'),
        linea: n.linea,
      });
    }
  }
  return e;
}
