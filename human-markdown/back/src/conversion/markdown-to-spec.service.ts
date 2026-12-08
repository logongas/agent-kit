/**
 * `MarkdownToSpecService`: de `spec.md` a `spec.json`. Portado de `mdToJson` de
 * `md2json.mjs` del prototipo (`human-spec/prototipos/md2json.mjs`): arma el
 * `spec.json` a partir del modelo intermedio de `parseSpec`.
 *
 * Diferencias con el prototipo:
 * - Recibe el texto y la `vista` anterior y devuelve el objeto; no lee ni
 *   escribe ficheros (eso es del comando `build`).
 * - `clean` no quita las claves que el schema exige: `actores`, `requisitos`,
 *   `estados`, `supuestos` y `preguntas` salen como `[]`, y `resumen` y
 *   `problema` como `''`. Por la misma razón tampoco quita `casosUso`,
 *   `datos.entidades` ni `pantallas.lista`.
 * - No emite `$schema`; `formato` es `human-spec/spec@1`.
 * - Cada operación permitida y cada caso de uso llevan, además de `actor` como
 *   está escrito, `actores`: los declarados a los que corresponde
 *   (`resolverActores`).
 * - Los errores de `parseSpec` se devuelven sin generar JSON. Si no hay, se
 *   validan ids, referencias y valores (`SpecSemanticaService`) y sus errores
 *   también impiden generar el JSON.
 * - `accionesDe` y `escenariosDe` (de `indexModel`) son filtros locales, y el
 *   modelo no se muta (el prototipo ponía `affs` en cada pantalla).
 * - Un tipo de campo que no encaja con `tipo(arg)` no rompe: se emite tal cual
 *   para que lo señale la validación.
 */
import { Injectable } from '@nestjs/common';
import { resolverActores } from './actores.js';
import { migrarVista } from './migrar-vista.js';
import type { AccionIntermedia } from './parser/bloques/accion.js';
import type { CampoIntermedio } from './parser/bloques/entidad.js';
import type { FilaIntermedia } from './parser/bloques/wireframe.js';
import type {
  ErrorConversion,
  PasoIntermedio,
  ReglaIntermedia,
} from './parser/helpers.js';
import {
  esAccionDePersona,
  pantallasDeAlternativas,
  pantallasDeEscenario,
  pantallasDePasos,
} from './pantalla-del-paso.js';
import { parseSpec } from './parser/parse-spec.js';
import { SpecSemanticaService } from './spec-semantica.service.js';
import type { SpecJson, SpecVista } from './spec.model.js';

/** Resultado de `MarkdownToSpecService.convertir`. */
export interface ResultadoConversion {
  /** El `spec.json`; `undefined` si hay errores (entonces no se genera nada). */
  json: SpecJson | undefined;
  /** Errores de `spec.md` con su línea; `[]` si todo ha ido bien. */
  errores: ErrorConversion[];
}

type Objeto = Record<string, unknown>;

/**
 * Rutas que `limpiar` conserva aunque estén vacías: lo que el schema exige
 * siempre (decisión 7 de `fases.md`, más `casosUso`, `datos.entidades` y
 * `pantallas.lista`).
 */
const VACIAS_SIEMPRE = new Set([
  'resumen',
  'problema',
  'actores',
  'requisitos',
  'estados',
  'casosUso',
  'supuestos',
  'preguntas',
  'datos.entidades',
  'pantallas.lista',
]);

/** Listas que se conservan vacías en cualquier sitio (las del prototipo). */
const LISTAS_VACIAS = new Set(['campos', 'filas', 'pasos', 'transiciones']);

const sobra = (ruta: string, k: string, v: unknown): boolean =>
  !VACIAS_SIEMPRE.has(ruta) &&
  (v == null ||
    v === '' ||
    v === false ||
    (Array.isArray(v) && !v.length && !LISTAS_VACIAS.has(k)));

/**
 * `clean` del prototipo: quita `null`/`undefined`, `''`, `false` y las listas
 * vacías (salvo `campos`, `filas`, `pasos` y `transiciones`), y conserva
 * `VACIAS_SIEMPRE`. Mantiene el orden de las claves.
 */
function limpiar(o: unknown, ruta = ''): unknown {
  if (Array.isArray(o)) return o.map((x) => limpiar(x, `${ruta}[]`));
  if (o && typeof o === 'object') {
    const r: Objeto = {};
    for (const [k, v] of Object.entries(o)) {
      const rutaHija = ruta ? `${ruta}.${k}` : k;
      if (sobra(rutaHija, k, v)) continue;
      r[k] = limpiar(v, rutaHija);
    }
    return r;
  }
  return o;
}

/**
 * Texto libre de una sección (`## titulo`): `[lo de antes del primer bloque,
 * lo de después]`. Un párrafo por línea en blanco; las líneas cortadas de un
 * mismo párrafo se unen. La sección que no existe da `[]`.
 */
function textoDeSeccion(md: string, titulo: string): string[] {
  const lines = md.replace(/\r/g, '').split('\n');
  const i = lines.findIndex((l) => l === `## ${titulo}`);
  if (i < 0) return [];
  const trozos: string[][] = [[]]; // 0: antes de los bloques; 1: después
  let fence = false;
  for (const l of lines.slice(i + 1)) {
    if (l.startsWith('## ')) break;
    if (l.startsWith('```')) {
      if (trozos.length === 1) trozos.push([]);
      fence = !fence;
      continue;
    }
    if (!fence) trozos[trozos.length - 1].push(l);
  }
  return trozos.map((t) =>
    t
      .join('\n')
      .split(/\n\s*\n/)
      .map((x) => x.replace(/\s*\n\s*/g, ' ').trim())
      .filter(Boolean)
      .join('\n\n'),
  );
}

/** Regla del `spec.json`: `id`, `texto`, los `extra` que tenga, `ejemplos` y `requisitos`. */
function regla(r: ReglaIntermedia, extra: (keyof ReglaIntermedia)[] = []) {
  const o: Objeto = { id: r.id, texto: r.texto };
  for (const k of extra) if (r[k] != null) o[k] = r[k];
  o.ejemplos = r.ejemplos;
  o.requisitos = r.requisitos;
  return o;
}

/** Campo de `nombre: tipo(arg), modificadores — nota`. */
function campo(c: CampoIntermedio) {
  const o: Objeto = { nombre: c.nombre };
  const t = c.tipo.match(/^([\w-]+)(?:\((.*)\))?$/);
  o.tipo = t ? t[1] : c.tipo;
  if (t) {
    if (t[1] === 'enum') {
      if (t[2] !== undefined) o.valores = t[2].split(',').map((x) => x.trim());
    } else if (t[2]) o.tamano = +t[2];
  }
  const otras: string[] = [];
  for (const m of c.mods) {
    const k = m.normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (['obligatorio', 'calculado', 'autogenerado', 'unico'].includes(k))
      o[k] = true;
    else if (k !== 'opcional') otras.push(m);
  }
  o.condiciones = otras;
  o.nota = c.nota;
  return o;
}

/** @param declarados Nombres de los actores de la especificación. */
function operacion(a: AccionIntermedia, declarados: string[]) {
  if (a.no) return { nombre: a.nombre, noSePermite: a.no };
  const o: Objeto = {
    nombre: a.nombre,
    actor: a.actor,
    actores: resolverActores(a.actor, declarados).actores,
    requisitos: a.requisitos,
  };
  if (a.envia) {
    const [lista, nota] = a.envia.split(' — ');
    o.envia = {
      campos:
        lista.trim() === 'nada' ? [] : lista.split(',').map((x) => x.trim()),
      nota,
    };
  }
  o.alcance = a.alcance;
  o.valida = a.valida.map((r) => regla(r, ['campo', 'mensaje']));
  o.hace = a.hace.map((r) => regla(r));
  return o;
}

/**
 * Paso del JSON. `ocurreEn` es la pantalla en la que ocurre (de
 * `pantalla-del-paso.ts`); `null` si no se puede calcular, y `limpiar` la quita.
 * `esAccion` es `true` si el paso es algo que hace la persona
 * (`esAccionDePersona`); si no, `undefined`, y `limpiar` lo quita.
 */
const paso = (p: PasoIntermedio, ocurreEn: string | null) => ({
  n: p.n.replace(/a$/, ''),
  texto: p.text,
  pantalla: p.screen,
  ocurreEn,
  esAccion: esAccionDePersona(p.text) || undefined,
  operacion: p.accion && {
    entidad: p.accion.entidad,
    operacion: p.accion.nombre,
  },
  reglas: p.rules,
});

/** Pasos del JSON con la pantalla en la que ocurre cada uno (mismo orden). */
const zip = (pasos: PasoIntermedio[], ocurren: (string | null)[]) =>
  pasos.map((p, i) => paso(p, ocurren[i]));

const fila = (cols: FilaIntermedia) =>
  cols.map((col) =>
    col.map((c) => ({
      tipo: c.tipo,
      textos: c.textos,
      alto: c.alto || null,
      destino: c.destino,
    })),
  );

/**
 * Convierte el texto de un `spec.md` en el objeto del `spec.json`
 * (`human-spec/spec@1`): `parseSpec` y, si no hay errores, el armado del JSON.
 * No valida el resultado contra el schema (de eso se ocupan
 * `SpecValidatorService` y las validaciones del comando `build`).
 */
@Injectable()
export class MarkdownToSpecService {
  constructor(private readonly semantica: SpecSemanticaService) {}

  /**
   * @param textoMd Contenido de `spec.md`.
   * @param vistaAnterior `vista` del `spec.json` anterior, si lo había; es de
   *   la persona y se conserva (pasada por `migrarVista`). Sin ella, `{}`.
   * @returns El JSON, con las claves en el orden de `human-spec/spec@1` y la
   *   `vista` la última; o, si `spec.md` tiene errores, `json: undefined` y
   *   los errores de `parseSpec` o, si no hay, todos los de
   *   `SpecSemanticaService`, ordenados por línea.
   */
  convertir(textoMd: string, vistaAnterior?: SpecVista): ResultadoConversion {
    const { modelo: M, errores } = parseSpec(textoMd);
    if (errores.length) return { json: undefined, errores };
    // Solo con un modelo completo: sobre uno parcial darían falsos positivos
    const erroresSemanticos = this.semantica.validar(M);
    if (erroresSemanticos.length)
      return { json: undefined, errores: erroresSemanticos };

    const parrafos = (k: string) => (M.texto[k] ?? []).join('\n\n');
    const accionesDe = (entidad: string) =>
      M.acciones.filter((a) => a.entidad === entidad);
    const escenariosDe = (cuId: string) =>
      M.escenarios.filter((x) => x.caso === cuId);

    const [txtDatos, txtDiagDatos] = textoDeSeccion(textoMd, 'Entidades');
    const [txtPant, txtDiagPant] = textoDeSeccion(textoMd, 'Breadboards');
    const wfById = new Map(M.pantallas.map((p) => [p.id, p]));
    const nombresDeActores = M.actores.map((a) => a.nombre);

    const out = {
      formato: 'human-spec/spec@1',
      meta: M.meta,
      titulo: M.titulo,
      resumen: parrafos('resumen'),
      problema: parrafos('problema'),
      actores: M.actores.map((a) => ({
        nombre: a.nombre,
        icono: a.icono,
        identifica: a.identifica,
        externo: a.externo,
        puede: a.puede,
        nota: a.nota,
      })),
      requisitos: M.requisitos.map((r) => ({
        id: r.id,
        texto: r.texto,
        prioridad: r.prioridad,
      })),
      datos: {
        texto: txtDatos,
        entidades: M.entidades.map((e) => ({
          nombre: e.nombre,
          descripcion: e.descripcion,
          campos: e.campos.map(campo),
          relaciones: e.relaciones.map((r) => ({
            verbo: r.verbo,
            cardinalidad: r.card,
            destino: r.destino,
          })),
          restricciones: e.restricciones.map((r) =>
            regla(r, ['campo', 'mensaje']),
          ),
          calculados: e.calculados.map((r) => regla(r, ['cuando', 'calculo'])),
          operaciones: accionesDe(e.nombre).map((a) =>
            operacion(a, nombresDeActores),
          ),
        })),
        textoDiagramas: txtDiagDatos,
        diagramas: M.diagramas.entidades.map((d) => ({
          nombre: d.nombre,
          entidades: d.items,
        })),
      },
      estados: M.estados.map((s) => ({
        entidad: s.entidad,
        transiciones: s.trans.map((t) => ({
          desde: t.from,
          hasta: t.to,
          etiqueta: t.label,
          guarda: t.guard,
        })),
      })),
      casosUso: M.casos.map((c) => ({
        id: c.id,
        nombre: c.nombre,
        actor: c.actor,
        actores: resolverActores(c.actor ?? '', nombresDeActores).actores,
        requisitos: c.requisitos,
        pantallas: c.pantallas,
        pasos: zip(c.pasos, pantallasDePasos(c)),
        alternativas: zip(c.alternativas, pantallasDeAlternativas(c)),
        escenarios: escenariosDe(c.id).map((x) => ({
          id: x.id,
          nombre: x.nombre,
          tipo: x.tipo,
          prueba: x.prueba,
          partida: x.partida,
          pasos: zip(x.pasos, pantallasDeEscenario(c, x)),
          espera: x.espera.map((p) => ({ texto: p.text, pantalla: p.screen })),
        })),
      })),
      pantallas: {
        texto: txtPant,
        // orden: el de los bocetos; luego los lugares del breadboard sin boceto
        lista: [
          ...M.pantallas.map((p) => p.id),
          ...M.breadboard.map((b) => b.id).filter((id) => !wfById.has(id)),
        ].map((id) => {
          const wf = wfById.get(id);
          const bb = M.breadboard.find((b) => b.id === id);
          return {
            id,
            nombre: wf?.nombre || bb?.nombre,
            sistema: wf?.sistema,
            dialogo: wf?.dialogo,
            datos: wf?.datos,
            acciones: wf?.acciones.map((a) => ({
              entidad: a.entidad,
              nombre: a.nombre,
              cuando: a.cuando,
            })),
            affordances: (bb?.affs ?? []).map((a) => ({
              nombre: a.nombre,
              campo: a.campo,
              detalle: a.extra,
              destino: a.destino,
            })),
            filas: wf ? (wf.filasComunes || wf.filas).map(fila) : undefined,
            pestanas: wf?.pestanas.map((t) => ({
              nombre: t.nombre,
              filas: t.filas.map(fila),
            })),
            ui: wf?.ui.map((r) => regla(r)),
          };
        }),
        textoDiagramas: txtDiagPant,
        diagramas: M.diagramas.pantallas.map((d) => ({
          nombre: d.nombre,
          pantallas: d.items,
        })),
      },
      supuestos: M.supuestos.map((x) => ({ id: x.id, texto: x.texto })),
      preguntas: M.preguntas.map((x) => ({ id: x.id, texto: x.texto })),
    };

    const json = {
      ...(limpiar(out) as Objeto),
      vista: migrarVista(vistaAnterior) || {},
    } as unknown as SpecJson;
    return { json, errores };
  }
}
