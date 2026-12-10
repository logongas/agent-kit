import {
  SpecActor,
  SpecAffordance,
  SpecCampo,
  SpecComponente,
  SpecFilas,
  SpecJson,
  SpecPaso,
  SpecRegla,
  SpecVista,
} from '../../api/spec/spec.model';
import { cuantos, huella, REGLA_TIPOS, TipoRegla, tipoRef } from './referencias';

/* ------------------------------------------------------------------ */
/* Modelo derivado de spec.json: lo que la vista necesita, con las     */
/* referencias cruzadas ya resueltas.                                  */
/* ------------------------------------------------------------------ */

export interface Regla {
  id: string;
  tipo: TipoRegla;
  texto: string;
  ejemplos: string[];
  requisitos: string[];
  campo?: string;
  mensaje?: string;
  cuando?: string;
  calculo?: string;
  /** Entidad que la contiene (RES, CC, VAL, RN). */
  entidad?: string;
  /** Operación que la contiene (VAL, RN). */
  accion?: string;
  /** Pantalla que la contiene (RUI). */
  pantalla?: string;
  raw: SpecRegla;
}

export interface Campo {
  /** Entidad que lo tiene. */
  entidad: string;
  nombre: string;
  /** «texto(24)», «enum(ABIERTA, CERRADA)» */
  tipo: string;
  mods: string[];
  nota: string;
  calculado: boolean;
  raw: SpecCampo;
}

export interface Relacion {
  verbo: string;
  card: string;
  destino: string;
}

export interface Entidad {
  nombre: string;
  descripcion: string;
  campos: Campo[];
  relaciones: Relacion[];
  /** Las `RES` de entidad (sin `campo:`). */
  restricciones: Regla[];
  /** Las `RES` de campo (con `campo:`): se ven junto a su campo, no en las listas de reglas de la entidad. */
  restriccionesCampo: Regla[];
  calculados: Regla[];
}

export interface Operacion {
  key: string;
  entidad: string;
  nombre: string;
  actor: string;
  /** Los actores declarados a los que corresponde `actor` (los calcula el back); `[]` si no se permite. */
  actores: string[];
  requisitos: string[];
  alcance: string;
  /** Motivo por el que no se permite (operación declarada con «no»). */
  no?: string;
  /** Operación básica sin declarar: no se permite. */
  implicita: boolean;
  valida: Regla[];
  hace: Regla[];
  raw: unknown;
}

export interface Paso {
  n: string;
  text: string;
  /** Pantalla a la que lleva el paso (`-> P-nn`); no confundir con `ocurreEn`. */
  llevaA: string | null;
  rules: string[];
  accion: { entidad: string; nombre: string } | null;
  /** Pantalla en la que ocurre (la calcula el back); `null` si no se sabe. */
  ocurreEn: string | null;
  /** El paso es algo que hace la persona (lo calcula el back); `false` si no lo es o no se sabe. */
  esAccion: boolean;
}

export interface Escenario {
  id: string;
  tipo: 'ESC';
  nombre: string;
  caso: string;
  tipoEsc: string;
  prueba: string[];
  partida: string;
  pasos: Paso[];
  espera: Paso[];
  raw: unknown;
}

export interface CasoUso {
  id: string;
  tipo: 'CU';
  nombre: string;
  actor: string;
  /** Los actores declarados a los que corresponde `actor` (los calcula el back). */
  actores: string[];
  requisitos: string[];
  pantallas: string[];
  pasos: Paso[];
  alternativas: Paso[];
  raw: unknown;
}

export interface Componente extends SpecComponente {
  textos: string[];
  /** Pestaña marcada, en componentes `pestanas`. */
  activa?: number;
}
export type Filas = Componente[][][];

export interface Affordance {
  nombre: string;
  campo: boolean;
  extra: string;
  destino: string | null;
}

/** Una línea de las acciones que declara el wireframe: qué operación se lanza y cuándo (puede repetirse la operación). */
export interface DeclaracionAccion {
  entidad: string;
  nombre: string;
  cuando: string;
}

/** Acción de pantalla (glosario): una operación que se lanza desde la pantalla, con todos los «cuándo» que declara. */
export interface AccionDePantalla {
  operacion: Operacion;
  cuando: string[];
}

export interface Pantalla {
  id: string;
  tipo: 'P';
  nombre: string;
  dialogo: string | null;
  sistema: string | null;
  datos: string[];
  filas: Filas;
  filasComunes: Filas;
  pestanas: { nombre: string; filas: Filas }[];
  /** Pestaña que enseña este boceto (en las vistas por pestaña). */
  pestana?: string;
  ui: Regla[];
  /** Operaciones que declara el wireframe, en su orden, con cuándo se lanzan (puede repetirse una operación). */
  acciones: DeclaracionAccion[];
  affs: Affordance[];
  /** Tiene boceto (si no, solo sale en el breadboard). */
  conBoceto: boolean;
  raw: unknown;
}

export interface Requisito {
  id: string;
  tipo: 'R';
  texto: string;
  prioridad: string;
}

export interface Pendiente {
  id: string;
  tipo: 'S' | 'Q';
  texto: string;
}

export interface Transicion {
  from: string;
  to: string;
  label: string;
  guard: string;
}
export interface Estados {
  entidad: string;
  trans: Transicion[];
  raw: unknown;
}

export interface Diagrama {
  nombre: string;
  items: string[];
}

/** Lo que cubre un requisito: casos de uso, operaciones y reglas. */
export interface Cobertura {
  casos: CasoUso[];
  operaciones: Operacion[];
  reglas: Regla[];
}

/** Un diagrama listo para enseñar: uno declarado (lo que existe y lo que falta) o, si no hay ninguno, el que lo tiene todo. */
export interface DiagramaVista {
  /** En el completo, «Todas las entidades» / «Todas las pantallas». */
  nombre: string;
  /** Solo los que existen en la spec. */
  items: string[];
  /** Los declarados que no existen. */
  faltan: string[];
  completo: boolean;
}

/** Dónde vive una regla: «Transferencia › Enviar», «Cuenta» o «P-04». */
export function propietarioDeRegla(r: Regla): string {
  return r.pantalla ? r.pantalla : r.accion ? `${r.entidad} › ${r.accion}` : (r.entidad ?? '');
}

/** Cualquier cosa que tenga identificador y se pueda señalar con una referencia. */
export type Referenciable = Requisito | Regla | CasoUso | Escenario | Pantalla | Pendiente;
type Indexado = Referenciable & { tipo: string; nombre?: string };

/** Un actor de la spec, con `puede` siempre como lista. */
export type Actor = SpecActor & { puede: string[] };

export interface Revisable {
  key: string;
  que: string;
  huella: string;
  hijos: string[];
}

export const CRUD = ['Crear', 'Leer', 'Modificar', 'Borrar'];

const lista = <T>(x: T[] | undefined | null): T[] => x ?? [];

export class Especificacion {
  readonly meta;
  readonly titulo: string;
  readonly texto: { resumen: string[]; problema: string[] };
  readonly actores: Actor[];
  readonly requisitos: Requisito[];
  readonly entidades: Entidad[] = [];
  readonly acciones: Operacion[] = [];
  readonly reglas: Regla[] = [];
  readonly estados: Estados[];
  readonly diagramas: { entidades: Diagrama[]; pantallas: Diagrama[] };
  readonly casos: CasoUso[];
  readonly escenarios: Escenario[] = [];
  readonly pantallas: Pantalla[];
  readonly supuestos: Pendiente[];
  readonly preguntas: Pendiente[];
  readonly vista: SpecVista;
  readonly byId: Record<string, Indexado> = {};
  readonly revisables = new Map<string, Revisable>();

  constructor(readonly json: SpecJson) {
    this.meta = json.meta;
    this.titulo = json.titulo;
    const parrafos = (t: string) => (t ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    this.texto = { resumen: parrafos(json.resumen), problema: parrafos(json.problema) };
    this.actores = json.actores.map((a) => ({ ...a, puede: lista(a.puede) }));
    this.requisitos = json.requisitos.map((r) => ({ ...r, tipo: 'R' as const }));
    this.vista = json.vista ?? {};

    for (const e of json.datos.entidades) {
      const entidad: Entidad = {
        nombre: e.nombre,
        descripcion: e.descripcion ?? '',
        campos: e.campos.map((c) => campoDe(c, e.nombre)),
        relaciones: lista(e.relaciones).map((r) => ({ verbo: r.verbo, card: r.cardinalidad, destino: r.destino })),
        restricciones: lista(e.restricciones).filter((r) => !r.campo).map((r) => reglaDe(r, { entidad: e.nombre })),
        restriccionesCampo: lista(e.restricciones).filter((r) => !!r.campo).map((r) => reglaDe(r, { entidad: e.nombre })),
        calculados: lista(e.calculados).map((r) => ({ ...reglaDe(r, { entidad: e.nombre }), campo: r.texto })),
      };
      this.entidades.push(entidad);
      for (const o of lista(e.operaciones)) {
        this.acciones.push({
          key: `${e.nombre}.${o.nombre}`,
          entidad: e.nombre,
          nombre: o.nombre,
          actor: o.actor ?? '',
          actores: o.noSePermite === undefined ? o.actores! : [],
          requisitos: lista(o.requisitos),
          alcance: o.alcance ?? '',
          no: o.noSePermite,
          implicita: false,
          valida: lista(o.valida).map((r) => reglaDe(r, { entidad: e.nombre, accion: o.nombre })),
          hace: lista(o.hace).map((r) => reglaDe(r, { entidad: e.nombre, accion: o.nombre })),
          raw: o,
        });
      }
    }

    this.estados = lista(json.estados).map((s) => ({
      entidad: s.entidad,
      trans: s.transiciones.map((t) => ({ from: t.desde, to: t.hasta, label: t.etiqueta ?? '', guard: t.guarda ?? '' })),
      raw: s,
    }));

    this.diagramas = {
      entidades: lista(json.datos.diagramas).map((d) => ({ nombre: d.nombre, items: d.entidades })),
      pantallas: lista(json.pantallas.diagramas).map((d) => ({ nombre: d.nombre, items: d.pantallas })),
    };

    this.casos = json.casosUso.map((c) => {
      const alternativas = lista(c.alternativas).map(pasoDe);
      const pasos = lista(c.pasos).map(pasoDe);
      // Un paso con alternativas es una bifurcación: el camino principal es la rama «a» (2 → 2a)
      pasos.forEach((p) => {
        if (/^\d+$/.test(p.n) && alternativas.some((a) => parseInt(a.n, 10) === parseInt(p.n, 10))) p.n += 'a';
      });
      for (const x of lista(c.escenarios)) {
        this.escenarios.push({
          id: x.id,
          tipo: 'ESC',
          nombre: x.nombre,
          caso: c.id,
          tipoEsc: x.tipo,
          prueba: lista(x.prueba),
          partida: x.partida ?? '',
          pasos: lista(x.pasos).map(pasoDe),
          espera: lista(x.espera).map((e) => ({ n: '', text: e.texto, llevaA: e.pantalla ?? null, rules: [], accion: null, ocurreEn: null, esAccion: false })),
          raw: x,
        });
      }
      return {
        id: c.id,
        tipo: 'CU' as const,
        nombre: c.nombre,
        actor: c.actor,
        actores: c.actores,
        requisitos: lista(c.requisitos),
        pantallas: lista(c.pantallas),
        pasos,
        alternativas,
        raw: { ...c, escenarios: undefined },
      };
    });

    this.pantallas = json.pantallas.lista.map((p) => {
      const comunes = filasDe(p.filas);
      const pestanas = lista(p.pestanas).map((t) => ({ nombre: t.nombre, filas: filasDe(t.filas) }));
      return {
        id: p.id,
        tipo: 'P' as const,
        nombre: p.nombre,
        dialogo: p.dialogo ?? null,
        sistema: p.sistema ?? null,
        datos: lista(p.datos),
        filas: pestanas.length ? [...comunes, ...pestanas[0].filas] : comunes,
        filasComunes: comunes,
        pestanas,
        ui: lista(p.ui).map((r) => reglaDe(r, { pantalla: p.id })),
        acciones: lista(p.acciones).map((a) => ({ entidad: a.entidad, nombre: a.nombre, cuando: a.cuando })),
        affs: lista(p.affordances).map(
          (a: SpecAffordance): Affordance => ({ nombre: a.nombre, campo: !!a.campo, extra: a.detalle ?? '', destino: a.destino ?? null }),
        ),
        conBoceto: !!(p.filas || p.pestanas),
        raw: { ...p, ui: undefined },
      };
    });

    this.supuestos = lista(json.supuestos).map((x) => ({ ...x, tipo: 'S' as const }));
    this.preguntas = lista(json.preguntas).map((x) => ({ ...x, tipo: 'Q' as const }));
    this.indexar();
  }

  /* ---------------------------- índices ---------------------------- */

  private indexar() {
    this.requisitos.forEach((x) => (this.byId[x.id] = x));
    this.reglas.push(
      ...this.entidades.flatMap((e) => [...e.restricciones, ...e.restriccionesCampo, ...e.calculados]),
      ...this.acciones.flatMap((a) => [...a.valida, ...a.hace]),
      ...this.pantallas.flatMap((p) => p.ui),
    );
    this.reglas.forEach((x) => (this.byId[x.id] = x));
    this.casos.forEach((x) => (this.byId[x.id] = x));
    this.escenarios.forEach((x) => (this.byId[x.id] = x));
    this.supuestos.forEach((x) => (this.byId[x.id] = x));
    this.preguntas.forEach((x) => (this.byId[x.id] = x));
    this.pantallas.forEach((p) => (this.byId[p.id] = p));
    this.construirRevisables();
  }

  get CRUD() {
    return CRUD;
  }

  entidad = (nombre: string) => this.entidades.find((e) => e.nombre === nombre);
  pantalla = (id: string): Pantalla | undefined => (this.byId[id]?.tipo === 'P' ? (this.byId[id] as Pantalla) : undefined);
  caso = (id: string): CasoUso | undefined => (this.byId[id]?.tipo === 'CU' ? (this.byId[id] as CasoUso) : undefined);
  escenario = (id: string): Escenario | undefined => (this.byId[id]?.tipo === 'ESC' ? (this.byId[id] as Escenario) : undefined);
  regla = (id: string): Regla | undefined => {
    const x = this.byId[id];
    return x && (REGLA_TIPOS as readonly string[]).includes(x.tipo) ? (x as Regla) : undefined;
  };
  requisito = (id: string): Requisito | undefined => (this.byId[id]?.tipo === 'R' ? (this.byId[id] as Requisito) : undefined);

  accion = (entidad: string, nombre: string) => this.acciones.find((a) => a.entidad === entidad && a.nombre === nombre);
  accionesDe = (entidad: string) => this.acciones.filter((a) => a.entidad === entidad);

  /** Las cuatro operaciones básicas de toda entidad (la que no se declara no se permite) y las propias. */
  operacionesDe(entidad: string): Operacion[] {
    return [
      ...CRUD.map(
        (n) =>
          this.accion(entidad, n) ??
          ({ entidad, nombre: n, key: `${entidad}.${n}`, implicita: true, valida: [], hace: [], requisitos: [], actor: '', actores: [], alcance: '', raw: null } as Operacion),
      ),
      ...this.accionesDe(entidad).filter((a) => !CRUD.includes(a.nombre)),
    ];
  }
  accionDeRegla = (r: Regla) => (r.accion && r.entidad ? this.accion(r.entidad, r.accion) : undefined);

  escenariosDe = (cuId: string) => this.escenarios.filter((x) => x.caso === cuId);
  escenariosDeRegla = (id: string) => this.escenarios.filter((x) => x.prueba.includes(id));

  /**
   * El campo que se nombra en algún sitio (lo que se calcula, el estado de un diagrama). Si no es un campo de la entidad
   * (puede nombrar una relación), uno solo con `entidad` y `nombre`: es otro objeto en cada llamada.
   */
  campoMencionado(entidad: string, nombre: string): Campo {
    return (
      this.entidad(entidad)?.campos.find((c) => c.nombre === nombre) ??
      { entidad, nombre, tipo: '', mods: [], nota: '', calculado: false, raw: { nombre } as SpecCampo }
    );
  }

  reglasDe = (entidad: string, campo?: string) => this.reglas.filter((r) => r.entidad === entidad && (!campo || r.campo === campo));
  /** Las `RES` de campo de un campo (las que llevan su nombre en `campo:`), en el orden de la spec. */
  restriccionesDeCampo = (entidad: string, campo: string): Regla[] =>
    this.entidad(entidad)?.restriccionesCampo.filter((r) => r.campo === campo) ?? [];

  /** Campo de la entidad que guarda su estado: el enum cuyos valores son los estados del diagrama. */
  campoDeEstado(entidad: string): string | null {
    const st = this.estados.find((x) => x.entidad === entidad);
    const e = this.entidad(entidad);
    if (!st || !e) return null;
    const norm = (x: string) => x.trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    const estados = [...new Set(st.trans.flatMap((t) => [t.from, t.to]).filter((x) => x !== '[*]').map(norm))].sort().join();
    return (
      e.campos.find((c) => c.raw.tipo === 'enum' && [...new Set(lista(c.raw.valores).map(norm))].sort().join() === estados)?.nombre ?? null
    );
  }

  casosDeReq = (rid: string) => this.casos.filter((c) => c.requisitos.includes(rid));
  accionesDeReq = (rid: string) => this.acciones.filter((a) => a.requisitos.includes(rid));
  reglasDeReq = (rid: string) => this.reglas.filter((r) => r.requisitos.includes(rid));
  casosDePantalla = (pid: string) => this.casos.filter((c) => c.pantallas.includes(pid));

  /* pantallas */

  breadboard(): Pantalla[] {
    return this.pantallas;
  }

  /** Acciones de una pantalla, en orden de primera aparición, una por operación con todos sus «cuándo». */
  accionesDePantalla(pid: string): AccionDePantalla[] {
    const porKey = new Map<string, AccionDePantalla>();
    for (const a of this.pantalla(pid)?.acciones ?? []) {
      const operacion = this.accion(a.entidad, a.nombre);
      if (!operacion) continue;
      const x = porKey.get(operacion.key) ?? porKey.set(operacion.key, { operacion, cuando: [] }).get(operacion.key)!;
      if (!x.cuando.includes(a.cuando)) x.cuando.push(a.cuando);
    }
    return [...porKey.values()];
  }

  /** Entidades que usa una pantalla: la línea «datos» del boceto o, si no está, las de las operaciones de sus acciones. */
  datosDePantalla(pid: string): Entidad[] {
    const explicit = this.pantalla(pid)?.datos ?? [];
    const nombres = explicit.length
      ? explicit
      : this.accionesDePantalla(pid).map(({ operacion }) => operacion.entidad);
    return [...new Set(nombres)].map((n) => this.entidad(n)).filter((e): e is Entidad => !!e);
  }

  pendienteDePantalla(pid: string): Pendiente[] {
    const nombre = this.pantalla(pid)?.nombre;
    return [...this.supuestos, ...this.preguntas].filter((x) => x.texto.includes(pid) || (nombre && x.texto.includes(nombre)));
  }

  /** Dónde vive una regla: «Transferencia › Enviar», «Cuenta» o «P-04». */
  ruleOwner = (r: Regla): string => propietarioDeRegla(r);

  /* actores */

  /** Los actores declarados con esos nombres (los `actores` de una operación o un caso de uso); el que no esté se salta. */
  actoresDe(nombres: readonly string[]): Actor[] {
    return nombres.flatMap((nombre) => this.actores.find((a) => a.nombre === nombre) ?? []);
  }

  /** Casos de uso de un actor: los que nombra en `puede` y los suyos (`actores`), en el orden del modelo. */
  casosDeActor(nombre: string): CasoUso[] {
    const ids = new Set(lista(this.actores.find((a) => a.nombre === nombre)?.puede).filter((p) => this.byId[p]?.tipo === 'CU'));
    return this.casos.filter((c) => c.actores.includes(nombre) || ids.has(c.id));
  }

  /** Lo que el actor `puede` y no es ningún id conocido (texto libre). */
  puedeLibreDeActor(nombre: string): string[] {
    return lista(this.actores.find((a) => a.nombre === nombre)?.puede).filter((p) => !this.byId[p]);
  }

  /** Operaciones del actor que no lanza ningún paso de sus casos de uso. */
  operacionesSueltasDeActor(nombre: string): Operacion[] {
    const lanzadas = new Set(
      this.casosDeActor(nombre).flatMap((c) => c.pasos.filter((p) => p.accion).map((p) => `${p.accion!.entidad}.${p.accion!.nombre}`)),
    );
    return this.acciones.filter((a) => a.actores.includes(nombre) && !lanzadas.has(a.key));
  }

  /* requisitos */

  coberturaDeReq(rid: string): Cobertura {
    return { casos: this.casosDeReq(rid), operaciones: this.accionesDeReq(rid), reglas: this.reglasDeReq(rid) };
  }

  /** Requisitos imprescindibles que no cubre ningún caso de uso, regla ni operación. */
  requisitosSinCubrir(): Requisito[] {
    return this.requisitos.filter((r) => {
      if (r.prioridad !== 'imprescindible') return false;
      const c = this.coberturaDeReq(r.id);
      return !c.casos.length && !c.operaciones.length && !c.reglas.length;
    });
  }

  /* reglas y entidades */

  /** Las reglas de un tipo; del tipo `RES` solo las de entidad: las de campo se ven en su campo (`restriccionesDeCampo`). */
  reglasDeTipo(tipo: TipoRegla): Regla[] {
    return this.reglas.filter((r) => r.tipo === tipo && !(tipo === 'RES' && r.campo));
  }

  /** Operaciones de una entidad que se permiten (sin las declaradas con «no» ni las implícitas). */
  operacionesPermitidasDe(entidad: string): Operacion[] {
    return this.operacionesDe(entidad).filter((o) => !o.no && !o.implicita);
  }

  /* diagramas */

  /** Los diagramas declarados (con lo que existe y lo que falta); sin ninguno declarado, solo el que lo tiene todo. */
  diagramasDe(tipo: 'entidades' | 'pantallas'): DiagramaVista[] {
    const uno = tipo === 'entidades' ? 'entidad' : 'pantalla';
    const varios = tipo === 'entidades' ? 'entidades' : 'pantallas';
    const todos = tipo === 'entidades' ? this.entidades.map((e) => e.nombre) : this.breadboard().map((p) => p.id);
    const declarados = this.diagramas[tipo];
    if (!declarados.length) {
      return [{ nombre: `Todas las ${varios}`, items: todos, faltan: [], completo: true }];
    }
    const conocidos = new Set(todos);
    return declarados.map((d) => {
      const items = d.items.filter((x) => conocidos.has(x));
      return { nombre: d.nombre, items, faltan: d.items.filter((x) => !conocidos.has(x)), completo: false };
    });
  }

  /* ---------------------------- revisado ---------------------------- */

  /**
   * Cada check cubre solo lo que está escrito en su artefacto; lo que tiene su propio check va en «hijos».
   * La huella sale del JSON del artefacto. Un diagrama mete en su huella las huellas de lo que sale en él.
   */
  private construirRevisables() {
    const R = this.revisables;
    const add = (key: string, que: string, contenido: unknown, hijos: (string | undefined)[] = []) =>
      R.set(key, { key, que, huella: huella(JSON.stringify(contenido)), hijos: hijos.filter((h): h is string => !!h) });
    const h = (k: string) => R.get(k)?.huella ?? k;
    if (this.texto.resumen.length) add('seccion:Resumen', 'el texto de «Qué es»', this.texto.resumen);
    if (this.texto.problema.length) add('seccion:Problema', 'el texto de «Qué duele hoy»', this.texto.problema);
    this.actores.forEach((a) => add(`actor:${a.nombre}`, `el actor ${a.nombre}: nombre, descripción y rol (no sus casos de uso)`, { ...a, puede: undefined }));
    this.requisitos.forEach((r) => add(r.id, `el requisito ${r.id}: texto y prioridad (no lo que lo cubre)`, [r.texto, r.prioridad]));
    const que: Record<string, string> = {
      VAL: 'condición, campo, mensaje y ejemplo',
      RES: 'condición, mensaje, ejemplo y campo',
      CC: 'cuándo, cálculo y ejemplo',
      RN: 'lo que hace el sistema y su ejemplo',
      RUI: 'lo que cambia en la vista',
    };
    // Las RES de campo no tienen clave propia: se revisan con su entidad (entran en su huella).
    const deCampo = new Set(this.entidades.flatMap((e) => e.restriccionesCampo.map((r) => r.id)));
    this.reglas.filter((r) => !deCampo.has(r.id)).forEach((r) => add(r.id, `${r.id}: ${que[r.tipo] ?? 'su texto'}`, r.raw));
    const jsonEntidades = new Map(this.json.datos.entidades.map((e) => [e.nombre, e]));
    this.entidades.forEach((e) => {
      const ops = this.operacionesDe(e.nombre);
      ops.forEach((a) =>
        add(
          `accion:${a.key}`,
          a.implicita || a.no
            ? `que ${a.entidad} · ${a.nombre} no se permite${a.no ? ' (y su motivo)' : ''}`
            : `la operación ${a.entidad} · ${a.nombre}: actor, alcance y requisitos (no sus validaciones ni reglas)`,
          a.implicita ? 'no se permite' : { ...(a.raw as object), actores: undefined, valida: undefined, hace: undefined },
          [...a.valida, ...a.hace].map((r) => r.id),
        ),
      );
      const j = jsonEntidades.get(e.nombre);
      add(
        `entidad:${e.nombre}`,
        `la entidad ${e.nombre}: descripción, campos, restricciones de campo y relaciones (no sus reglas de entidad ni operaciones)`,
        { nombre: j?.nombre, descripcion: j?.descripcion, campos: j?.campos, relaciones: j?.relaciones, restriccionesCampo: e.restriccionesCampo.map((r) => r.raw) },
        [...e.restricciones.map((r) => r.id), ...e.calculados.map((r) => r.id), ...ops.map((a) => `accion:${a.key}`)],
      );
    });
    this.estados.forEach((st) => add(`estados:${st.entidad}`, `los estados de ${st.entidad} y sus transiciones`, st.raw));
    this.pantallas.forEach((p) =>
      add(p.id, `la pantalla ${p.id}: qué hay, dónde, pestañas, datos y adónde lleva cada botón y qué acciones declara y cuándo (no sus RUI ni las validaciones y reglas de esas operaciones)`, p.raw, p.ui.map((r) => r.id)),
    );
    this.escenarios.forEach((x) => add(x.id, `el escenario ${x.id}: partida, pasos, lo que se espera y lo que prueba`, sinCalculadoPorElBack(x.raw)));
    this.casos.forEach((c) => {
      const scrs = [...new Set([...c.pantallas, ...c.pasos.map((p) => p.llevaA), ...c.alternativas.map((p) => p.llevaA)].filter((x): x is string => !!x))];
      add(`flujo:${c.id}`, `el dibujo del flujo de ${c.id}`, [{ ...(c.raw as object), actores: undefined }, ...scrs.map(h)]);
      add(c.id, `el caso de uso ${c.id}: actor, pantallas, pasos, alternativas y operaciones que dispara (no sus reglas ni escenarios)`, sinCalculadoPorElBack(c.raw), [
        `flujo:${c.id}`,
        ...this.escenariosDe(c.id).map((x) => x.id),
      ]);
    });
    if (!this.diagramas.entidades.length) add('diagrama:entidades', 'el diagrama completo de entidades: que no falte ni sobre nada y que las relaciones tengan sentido', this.entidades.map((e) => h(`entidad:${e.nombre}`)));
    this.diagramas.entidades.forEach((d) =>
      add(`diagrama:entidades/${d.nombre}`, `el diagrama «${d.nombre}»: qué entra en él y cómo se ve`, [d.nombre, ...d.items, ...d.items.map((x) => h(`entidad:${x}`))]),
    );
    const bb = this.pantallas.map((p) => [p.id, p.affs]);
    if (!this.diagramas.pantallas.length) add('diagrama:pantallas', 'el diagrama completo de pantallas: que no falte ni sobre nada', [bb, ...this.pantallas.map((p) => h(p.id))]);
    this.diagramas.pantallas.forEach((d) =>
      add(`diagrama:pantallas/${d.nombre}`, `el diagrama «${d.nombre}»: qué entra en él y cómo se ve`, [d.nombre, ...d.items, bb, ...d.items.map(h)]),
    );
  }
}

/* ---------------------------- conversiones ---------------------------- */

function reglaDe(r: SpecRegla, owner: { entidad?: string; accion?: string; pantalla?: string }): Regla {
  return {
    id: r.id,
    tipo: tipoRef(r.id) as TipoRegla,
    texto: r.texto,
    ejemplos: lista(r.ejemplos),
    requisitos: lista(r.requisitos),
    campo: r.campo,
    mensaje: r.mensaje,
    cuando: r.cuando,
    calculo: r.calculo,
    ...owner,
    raw: r,
  };
}

function campoDe(c: SpecCampo, entidad: string): Campo {
  const tipo = c.tipo === 'enum' ? `enum(${lista(c.valores).join(', ')})` : c.tipo + (c.tamano != null ? `(${c.tamano})` : '');
  const mods = [c.calculado && 'calculado', ...lista(c.condiciones)].filter((x): x is string => !!x);
  return { entidad, nombre: c.nombre, tipo, mods, nota: c.nota ?? '', calculado: !!c.calculado, raw: c };
}

/**
 * El JSON de un caso de uso o escenario sin sus `actores` ni el `ocurreEn` ni el `esAccion` de sus pasos, para su
 * huella: los calcula el back, no los escribe la persona, y si cambia la regla no debe invalidar lo revisado (el
 * dibujo del flujo sí usa `ocurreEn` y `esAccion`).
 */
function sinCalculadoPorElBack(raw: unknown): unknown {
  const sin = (pasos: SpecPaso[] | undefined) => pasos?.map(({ ocurreEn: _o, esAccion: _a, ...p }) => p);
  const r = raw as { pasos?: SpecPaso[]; alternativas?: SpecPaso[] };
  return { ...r, actores: undefined, pasos: sin(r.pasos), alternativas: sin(r.alternativas) };
}

function pasoDe(p: SpecPaso): Paso {
  return {
    n: p.n,
    text: p.texto,
    llevaA: p.pantalla ?? null,
    rules: lista(p.reglas),
    accion: p.operacion ? { entidad: p.operacion.entidad, nombre: p.operacion.operacion } : null,
    ocurreEn: p.ocurreEn ?? null,
    esAccion: !!p.esAccion,
  };
}

function filasDe(f: SpecFilas | undefined): Filas {
  return lista(f).map((fila) =>
    fila.map((col) => col.map((c): Componente => ({ ...c, textos: lista(c.textos), alto: c.alto ?? 0, destino: c.destino ?? undefined }))),
  );
}

/** Los trozos de un boceto en un solo array (para buscar referencias dentro). */
export const componentesDe = (filas: Filas): Componente[] => filas.flat(2);

/** Un boceto por pestaña: lo común (con esa pestaña marcada) + lo de la pestaña. Sin pestañas, el boceto tal cual. */
export function vistasDePestanas(scr: Pantalla): Pantalla[] {
  if (!scr.pestanas.length) return [scr];
  return scr.pestanas.map((p) => ({
    ...scr,
    pestana: p.nombre,
    filas: [
      ...scr.filasComunes.map((fila) =>
        fila.map((col) => col.map((c) => (c.tipo === 'pestanas' ? { ...c, activa: Math.max(0, c.textos.indexOf(p.nombre)) } : c))),
      ),
      ...p.filas,
    ],
  }));
}
