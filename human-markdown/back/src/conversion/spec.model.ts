/**
 * Tipos del `spec.json` (formato `human-spec/spec@1`), sacados de
 * `schema/spec.schema.json`. Es lo que produce el conversor (`spec.md` →
 * `spec.json`) y lo que valida `SpecValidatorService`.
 *
 * El schema es estricto: las claves obligatorias están siempre (`estados`,
 * `supuestos`, `preguntas`, `actores`, `requisitos`, `resumen`, `problema`), aunque vacías.
 */

export interface SpecMeta {
  proyecto: string;
  modulo: string;
  version?: string;
  estado?: string;
  /** Fichero de intención del que sale (`intent.md`). */
  origen?: string;
  /** Una frase que resume la especificación (cabecera de los planes de `/do-plan`). */
  description?: string;
  /** Planes o ficheros de los que parte (cabecera de los planes de `/do-plan`). */
  sources?: { resource: string }[];
}

export interface SpecActor {
  nombre: string;
  icono: 'persona' | 'empresa' | 'sistema';
  /** Con qué se identifica (DNI, CIF…). */
  identifica?: string;
  externo?: boolean;
  /** Casos de uso que hace (`CU-nn`). */
  puede?: string[];
  nota?: string;
}

export interface SpecRequisito {
  id: string;
  texto: string;
  prioridad: 'imprescindible' | 'deseable' | 'fuera de alcance';
}

export type TipoCampo =
  'entero' | 'decimal' | 'texto' | 'fecha' | 'fecha-hora' | 'booleano' | 'enum';

export interface SpecCampo {
  nombre: string;
  tipo: TipoCampo;
  /** `texto(24)` → 24; `decimal(2)` → 2 decimales. */
  tamano?: number;
  /** Solo (y siempre) para tipo `enum`. */
  valores?: string[];
  obligatorio?: boolean;
  calculado?: boolean;
  autogenerado?: boolean;
  unico?: boolean;
  /** Otras condiciones del tipo, p. ej. `> 0`. */
  condiciones?: string[];
  nota?: string;
}

export interface SpecRelacion {
  verbo: string;
  /** `1`, `0..1`, `0..N`, `1..2`… */
  cardinalidad: string;
  destino: string;
}

interface SpecReglaBase {
  texto: string;
  ejemplos?: string[];
  /** Requisitos que cubre (`R-nn`). */
  requisitos?: string[];
}

/** Restricción: se cumple siempre, en todas las operaciones de la entidad. */
export interface SpecRES extends SpecReglaBase {
  id: string;
  campo?: string;
  mensaje?: string;
}

/** Campo calculado: lo pone el sistema; su `texto` es el nombre del campo. */
export interface SpecCC extends SpecReglaBase {
  id: string;
  cuando?: string;
  calculo?: string;
}

/** Validación: se comprueba antes de la operación; si falla se muestra `mensaje`. */
export interface SpecVAL extends SpecReglaBase {
  id: string;
  campo?: string;
  mensaje: string;
}

/** Regla de negocio: lo que el sistema hace tras una operación aceptada. */
export interface SpecRN extends SpecReglaBase {
  id: string;
}

/** Regla de pantalla: solo cambia lo que se ve. */
export interface SpecRUI extends SpecReglaBase {
  id: string;
}

export type SpecRegla = SpecRES | SpecCC | SpecVAL | SpecRN | SpecRUI;

/** Una operación; con `noSePermite` no lleva nada más que `nombre`. */
export interface SpecOperacion {
  nombre: string;
  noSePermite?: string;
  actor?: string;
  /** Actores declarados a los que corresponde `actor` (lo calcula `build`). */
  actores?: string[];
  requisitos?: string[];
  /** Lista cerrada de campos que puede mandar la pantalla. */
  envia?: { campos: string[]; nota?: string };
  alcance?: string;
  valida?: SpecVAL[];
  hace?: SpecRN[];
}

export interface SpecEntidad {
  nombre: string;
  descripcion?: string;
  campos: SpecCampo[];
  relaciones?: SpecRelacion[];
  restricciones?: SpecRES[];
  calculados?: SpecCC[];
  operaciones?: SpecOperacion[];
}

export interface SpecDiagramaDatos {
  nombre: string;
  entidades: string[];
}

export interface SpecDiagramaPantallas {
  nombre: string;
  /** `P-nn`. */
  pantallas: string[];
}

export interface SpecTransicion {
  /** Nombre del estado o `[*]` (inicio). */
  desde: string;
  /** Nombre del estado o `[*]` (fin). */
  hasta: string;
  etiqueta?: string;
  guarda?: string;
}

export interface SpecEstados {
  entidad: string;
  transiciones: SpecTransicion[];
}

export interface SpecPaso {
  /** `1`, `2`…; en las alternativas, el paso del que salen y una letra (`2b`). */
  n: string;
  texto: string;
  /** `P-nn`. */
  pantalla?: string;
  /**
   * `P-nn` en la que ocurre el paso, calculada por el back
   * (`pantalla-del-paso.ts`). Falta si el caso de uso no tiene pantallas.
   */
  ocurreEn?: string;
  /**
   * El paso es algo que hace la persona, calculado por el back
   * (`esAccionDePersona` de `pantalla-del-paso.ts`). Falta si no lo es.
   */
  esAccion?: true;
  operacion?: { entidad: string; operacion: string };
  /** `[VAL-nn]` explícitas en el paso. */
  reglas?: string[];
}

export interface SpecEspera {
  texto: string;
  pantalla?: string;
}

export interface SpecEscenario {
  id: string;
  nombre: string;
  tipo: 'feliz' | 'error' | 'alternativa' | 'pantalla';
  /** Reglas que demuestra. */
  prueba?: string[];
  partida: string;
  pasos: SpecPaso[];
  espera: SpecEspera[];
}

export interface SpecCasoUso {
  id: string;
  nombre: string;
  actor: string;
  /** Actores declarados a los que corresponde `actor` (lo calcula `build`). */
  actores: string[];
  requisitos?: string[];
  pantallas: string[];
  pasos: SpecPaso[];
  alternativas?: SpecPaso[];
  escenarios?: SpecEscenario[];
}

export type TipoComponente =
  | 'titulo'
  | 'texto'
  | 'nota'
  | 'boton'
  | 'enlace'
  | 'campo'
  | 'area'
  | 'editor'
  | 'selector'
  | 'check'
  | 'dato'
  | 'tabla'
  | 'lista'
  | 'tarjeta'
  | 'imagen'
  | 'menu'
  | 'pestanas'
  | 'dialogo'
  | 'cola';

export interface SpecComponente {
  tipo: TipoComponente;
  textos?: string[];
  /** Altura relativa. */
  alto?: number;
  destino?: string;
}

/** Una fila del boceto: columnas (el `|` de `spec.md`), cada una con sus componentes. */
export type SpecFila = SpecComponente[][];

export interface SpecAffordance {
  nombre: string;
  /** Es un campo de entrada. */
  campo?: boolean;
  detalle?: string;
  destino?: string;
}

/** Operación de entidad que se lanza desde una pantalla y cuándo. */
export interface SpecAccionPantalla {
  entidad: string;
  /** Nombre de la operación. */
  nombre: string;
  /** «al cargar», «al pulsar «Buscar»»… */
  cuando: string;
}

export interface SpecPantalla {
  id: string;
  nombre: string;
  /** Si está, no es una pantalla sino la cola de peticiones de ese actor. */
  sistema?: string;
  /** Si está, la pantalla es un diálogo con este título. */
  dialogo?: string;
  datos?: string[];
  /** Operaciones que declara el wireframe (`lanza=` o `accion:`), en orden. */
  acciones?: SpecAccionPantalla[];
  affordances?: SpecAffordance[];
  filas?: SpecFila[];
  pestanas?: { nombre: string; filas: SpecFila[] }[];
  ui?: SpecRUI[];
}

/** Supuesto (`S-nn`) o pregunta abierta (`Q-nn`). */
export interface SpecPendiente {
  id: string;
  texto: string;
}

export interface SpecPunto {
  x: number;
  y: number;
}

export interface SpecMarca {
  /** FNV-1a de 32 bits en hexadecimal (8 caracteres). */
  huella: string;
  /** `AAAA-MM-DD`. */
  fecha: string;
}

export interface SpecPendienteDecidido {
  huella: string;
  decision: 'confirmado' | 'corregido' | 'respondido';
  texto?: string;
}

/** Lo que hace la persona en la vista; Claude no lo toca y `build` lo conserva. */
export interface SpecVista {
  /** Por diagrama, por nodo: esquina superior izquierda en px. */
  posiciones?: Record<string, Record<string, SpecPunto>>;
  revisado?: Record<string, SpecMarca>;
  pendiente?: Record<string, SpecPendienteDecidido>;
}

export interface SpecJson {
  formato: 'human-spec/spec@1';
  meta: SpecMeta;
  titulo: string;
  resumen: string;
  problema: string;
  actores: SpecActor[];
  requisitos: SpecRequisito[];
  datos: {
    texto?: string;
    entidades: SpecEntidad[];
    textoDiagramas?: string;
    diagramas?: SpecDiagramaDatos[];
  };
  estados: SpecEstados[];
  casosUso: SpecCasoUso[];
  pantallas: {
    texto?: string;
    lista: SpecPantalla[];
    textoDiagramas?: string;
    diagramas?: SpecDiagramaPantallas[];
  };
  supuestos: SpecPendiente[];
  preguntas: SpecPendiente[];
  vista?: SpecVista;
}
