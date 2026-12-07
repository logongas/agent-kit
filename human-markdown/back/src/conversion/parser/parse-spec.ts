/**
 * `parseSpec`: recorre un `spec.md` y produce el modelo intermedio. Portado de
 * `parseSpec` de `hs-core.js` del prototipo
 * (`human-spec/prototipos/src/hs-core.js`). Se ocupa de la estructura del
 * documento (front-matter, título, secciones, texto, requisitos, supuestos y
 * preguntas) y delega cada bloque ```` ```tipo ```` en el parser de su tipo.
 *
 * Diferencias con el prototipo:
 * - Los errores son `ErrorConversion` con la línea de `spec.md` (desde 1, sobre
 *   el original: cuentan el front-matter y los `\r` que se quitan). Se juntan
 *   todos en vez de parar en el primero.
 * - Un bloque de tipo desconocido, un `regla` suelto o un fence sin cerrar son
 *   errores (el prototipo ignoraba los bloques de tipo desconocido).
 * - Los parsers de bloque están en un registro inyectable (`REGISTRO_PARSERS`).
 * - No se portan `_txt`, `_bbTxt` ni `indexModel` (sirven para huellas e índices).
 *   `model.reglas` del prototipo nunca se rellenaba y no se incluye.
 */
import { parseAccion, type AccionIntermedia } from './bloques/accion.js';
import { parseActor, type ActorIntermedio } from './bloques/actor.js';
import {
  parseBreadboard,
  type PantallaBreadboardIntermedia,
} from './bloques/breadboard.js';
import { parseCasoUso, type CasoUsoIntermedio } from './bloques/caso-uso.js';
import { parseDiagrama, type DiagramaIntermedio } from './bloques/diagrama.js';
import { parseEntidad, type EntidadIntermedia } from './bloques/entidad.js';
import {
  parseEscenario,
  type EscenarioIntermedio,
} from './bloques/escenario.js';
import { parseEstados, type EstadosIntermedio } from './bloques/estados.js';
import {
  parseWireframe,
  type WireframeIntermedio,
} from './bloques/wireframe.js';
import { ErrorConversion, claveSeccion } from './helpers.js';

/**
 * Parser de un bloque ```` ```tipo ````.
 *
 * @param lineas Líneas del bloque (sin las vallas).
 * @param lineaInicial Línea de `spec.md` de `lineas[0]` (la siguiente a la valla de apertura).
 * @throws ErrorConversion si el bloque está mal; `parseSpec` lo recoge y sigue.
 */
export type ParserBloque = (lineas: string[], lineaInicial: number) => unknown;

/**
 * Parsers por tipo de bloque (`actor`, `entidad`, `accion`, `caso-uso`,
 * `escenario`, `estados`, `diagrama`, `breadboard`, `wireframe`). Se construye
 * aquí, con los parsers de `bloques/` importados, para que `parseSpec(md)` los
 * use sin que nadie tenga que registrarlos. El tipo `regla` no se registra:
 * nunca se despacha (ver `parseSpec`).
 */
export const REGISTRO_PARSERS: Map<string, ParserBloque> = new Map<
  string,
  ParserBloque
>([
  ['actor', parseActor],
  ['entidad', parseEntidad],
  ['accion', parseAccion],
  ['caso-uso', parseCasoUso],
  ['escenario', parseEscenario],
  ['estados', parseEstados],
  ['diagrama', parseDiagrama],
  ['breadboard', parseBreadboard],
  ['wireframe', parseWireframe],
]);

/** Requisito de la tabla de `## Requisitos`, tal cual está escrito. */
export interface RequisitoIntermedio {
  id: string;
  texto: string;
  prioridad: string;
  /** Línea de `spec.md` de su fila de la tabla. */
  linea: number;
}

/** Supuesto o pregunta abierta (`- S-01 · texto`). */
export interface PendienteIntermedio {
  id: string;
  texto: string;
  /** Línea de `spec.md`. */
  linea: number;
}

/** Entrada `- resource: <ruta>` de `sources` en el front-matter. */
export interface FuenteIntermedia {
  resource: string;
}

/** Quita las comillas (simples o dobles) que rodean una ruta de `sources`. */
function sinComillas(valor: string): string {
  const v = valor.trim();
  return v.length >= 2 &&
    v[0] === v[v.length - 1] &&
    (v[0] === '"' || v[0] === "'")
    ? v.slice(1, -1)
    : v;
}

/** Modelo intermedio de un `spec.md`; cada lista es lo que devuelve el parser de su bloque. */
export interface ModeloIntermedio {
  /**
   * Front-matter: todos los valores son texto, tal cual (`version: 0.4` →
   * `'0.4'`), salvo `sources` (la cabecera de los planes de `/do-plan`), que es
   * la lista de sus entradas `- resource: <ruta>`, sin las comillas que rodeen
   * la ruta.
   */
  meta: Record<string, string | FuenteIntermedia[]>;
  /** `# Título`. */
  titulo: string;
  /** Texto de cada sección (clave de `claveSeccion`) en párrafos; `''` es lo anterior al primer `##`. */
  texto: Record<string, string[]>;
  actores: ActorIntermedio[];
  requisitos: RequisitoIntermedio[];
  entidades: EntidadIntermedia[];
  acciones: AccionIntermedia[];
  estados: EstadosIntermedio[];
  diagramas: {
    entidades: DiagramaIntermedio[];
    pantallas: DiagramaIntermedio[];
  };
  casos: CasoUsoIntermedio[];
  escenarios: EscenarioIntermedio[];
  breadboard: PantallaBreadboardIntermedia[];
  pantallas: WireframeIntermedio[];
  supuestos: PendienteIntermedio[];
  preguntas: PendienteIntermedio[];
}

/** Resultado de `parseSpec`. */
export interface ResultadoParseSpec {
  modelo: ModeloIntermedio;
  errores: ErrorConversion[];
}

const RE_PENDIENTE = /^-\s+(\w-\d{2})\s+·\s+(.*)$/;

/**
 * Convierte el texto de un `spec.md` en el modelo intermedio.
 *
 * Cada bloque se despacha a su parser y su resultado va a:
 * `actor`→`actores`, `entidad`→`entidades`, `accion`→`acciones`,
 * `caso-uso`→`casos`, `escenario`→`escenarios`, `estados`→`estados`,
 * `diagrama`→`diagramas.entidades` (en la sección `entidades`) o
 * `diagramas.pantallas` (en cualquier otra), `breadboard`→`breadboard` (el
 * parser devuelve un array que se esparce) y `wireframe`→`pantallas`.
 *
 * Errores (se juntan todos): front-matter sin cerrar (línea 1; el documento se
 * trata entonces como sin front-matter); bloque de tipo desconocido o sin tipo,
 * y bloque `regla` suelto (las reglas van dentro de entidad, acción o
 * wireframe; se comprueba antes que el registro), con la línea de su valla de
 * apertura; fence sin cerrar (línea de apertura; se descarta su contenido); y
 * los `ErrorConversion` que lance un parser de bloque. Con un error de bloque
 * su contenido se salta.
 *
 * @param md Contenido de `spec.md`.
 * @param parsers Parsers por tipo de bloque (por defecto `REGISTRO_PARSERS`).
 */
export function parseSpec(
  md: string,
  parsers: ReadonlyMap<string, ParserBloque> = REGISTRO_PARSERS,
): ResultadoParseSpec {
  const modelo: ModeloIntermedio = {
    meta: {},
    titulo: '',
    texto: {},
    actores: [],
    requisitos: [],
    entidades: [],
    acciones: [],
    estados: [],
    diagramas: { entidades: [], pantallas: [] },
    casos: [],
    escenarios: [],
    breadboard: [],
    pantallas: [],
    supuestos: [],
    preguntas: [],
  };
  const errores: ErrorConversion[] = [];
  const lineas = md.replace(/\r/g, '').split('\n');

  // Front-matter: índice (desde 0) de la primera línea que ya es contenido
  let inicio = 0;
  if (lineas[0] === '---') {
    const fin = lineas.indexOf('---', 1);
    if (fin < 0) {
      errores.push(new ErrorConversion(1, 'Front-matter sin cerrar'));
    } else {
      // `sources:` vacío abre una lista: sus líneas `- resource: <ruta>` (sangradas) son sus entradas
      let fuentes: FuenteIntermedia[] | null = null;
      for (const l of lineas.slice(1, fin)) {
        const m = l.match(/^(\w+):\s*(.*)$/);
        if (m) {
          fuentes = null;
          if (m[1] === 'sources' && m[2].trim() === '') {
            fuentes = [];
            modelo.meta.sources = fuentes;
          } else {
            modelo.meta[m[1]] = m[2];
          }
          continue;
        }
        const r = fuentes && l.match(/^\s+(?:-\s*)?resource:\s*(.*)$/);
        if (fuentes && r && sinComillas(r[1]))
          fuentes.push({ resource: sinComillas(r[1]) });
      }
      inicio = fin + 1;
    }
  }

  // Mapa y no objeto: una sección `constructor` o `__proto__` no debe chocar con Object.prototype
  const textoPorSeccion = new Map<string, string[]>();
  const anadirTexto = (seccion: string, l: string) => {
    const t = textoPorSeccion.get(seccion);
    if (t) t.push(l);
    else textoPorSeccion.set(seccion, [l]);
  };

  /** Despacha un bloque cerrado a su parser y coloca su resultado en el modelo. */
  const despachar = (
    tipo: string,
    buf: string[],
    lineaApertura: number,
    seccion: string,
  ) => {
    if (tipo === 'regla') {
      errores.push(
        new ErrorConversion(
          lineaApertura,
          'Bloque «regla» suelto: las reglas van dentro de una entidad, una acción o un wireframe',
        ),
      );
      return;
    }
    const parser = parsers.get(tipo);
    if (!parser) {
      errores.push(
        new ErrorConversion(
          lineaApertura,
          tipo
            ? `Tipo de bloque desconocido: «${tipo}»`
            : 'Tipo de bloque desconocido: el bloque no indica su tipo',
        ),
      );
      return;
    }
    let r: unknown;
    try {
      r = parser(buf, lineaApertura + 1);
    } catch (e) {
      if (e instanceof ErrorConversion) {
        errores.push(e);
        return;
      }
      throw e;
    }
    switch (tipo) {
      case 'actor':
        modelo.actores.push(r as ActorIntermedio);
        break;
      case 'entidad':
        modelo.entidades.push(r as EntidadIntermedia);
        break;
      case 'accion':
        modelo.acciones.push(r as AccionIntermedia);
        break;
      case 'caso-uso':
        modelo.casos.push(r as CasoUsoIntermedio);
        break;
      case 'escenario':
        modelo.escenarios.push(r as EscenarioIntermedio);
        break;
      case 'estados':
        modelo.estados.push(r as EstadosIntermedio);
        break;
      case 'diagrama':
        modelo.diagramas[
          seccion === 'entidades' ? 'entidades' : 'pantallas'
        ].push(r as DiagramaIntermedio);
        break;
      case 'breadboard':
        if (Array.isArray(r))
          modelo.breadboard.push(...(r as PantallaBreadboardIntermedia[]));
        else modelo.breadboard.push(r as PantallaBreadboardIntermedia);
        break;
      case 'wireframe':
        modelo.pantallas.push(r as WireframeIntermedio);
        break;
      default:
        errores.push(
          new ErrorConversion(
            lineaApertura,
            `El tipo de bloque «${tipo}» no tiene destino en el modelo`,
          ),
        );
    }
  };

  let seccion = '';
  let fence: { tipo: string; linea: number } | null = null;
  let buf: string[] = [];
  for (let i = inicio; i < lineas.length; i++) {
    const line = lineas[i];
    if (fence) {
      if (line.startsWith('```')) {
        despachar(fence.tipo, buf, fence.linea, seccion);
        fence = null;
        buf = [];
      } else buf.push(line);
      continue;
    }
    if (line.startsWith('```')) {
      fence = { tipo: line.slice(3).trim(), linea: i + 1 };
      continue;
    }
    if (line.startsWith('# ')) {
      modelo.titulo = line.slice(2).trim();
      continue;
    }
    if (line.startsWith('## ')) {
      seccion = claveSeccion(line.slice(3).trim());
      continue;
    }
    if (!line.trim()) {
      anadirTexto(seccion, '');
      continue;
    }
    if (seccion === 'requisitos' && line.startsWith('|')) {
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      if (/^R-\d+/.test(cells[0]))
        modelo.requisitos.push({
          id: cells[0],
          texto: cells[1] ?? '',
          prioridad: cells[2] ?? '',
          linea: i + 1,
        });
      continue;
    }
    const pendiente = line.match(RE_PENDIENTE);
    if (pendiente && seccion === 'supuestos') {
      modelo.supuestos.push({
        id: pendiente[1],
        texto: pendiente[2],
        linea: i + 1,
      });
      continue;
    }
    if (pendiente && seccion === 'preguntas-abiertas') {
      modelo.preguntas.push({
        id: pendiente[1],
        texto: pendiente[2],
        linea: i + 1,
      });
      continue;
    }
    anadirTexto(seccion, line);
  }
  if (fence)
    errores.push(
      new ErrorConversion(
        fence.linea,
        `Bloque «${fence.tipo}» sin cerrar: falta la valla de cierre`,
      ),
    );

  // Texto libre → párrafos
  modelo.texto = Object.fromEntries(
    [...textoPorSeccion].map(([k, ls]) => [
      k,
      ls
        .join('\n')
        .split(/\n\s*\n/)
        .map((p) => p.replace(/\n/g, ' ').trim())
        .filter(Boolean),
    ]),
  );
  return { modelo, errores };
}
