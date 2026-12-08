/** El spec.json tal cual lo devuelve el API (formato `human-spec/spec@1`). */

export interface SpecMeta {
  proyecto: string;
  modulo: string;
  version?: string;
  estado?: string;
  origen?: string;
  description?: string;
  sources?: { resource: string }[];
}

export interface SpecActor {
  nombre: string;
  icono: 'persona' | 'empresa' | 'sistema';
  identifica?: string;
  externo?: boolean;
  puede?: string[];
  nota?: string;
}

export interface SpecRequisito {
  id: string;
  texto: string;
  prioridad: 'imprescindible' | 'deseable' | 'fuera de alcance';
}

export interface SpecCampo {
  nombre: string;
  tipo: 'entero' | 'decimal' | 'texto' | 'fecha' | 'fecha-hora' | 'booleano' | 'enum';
  valores?: string[];
  tamano?: number;
  obligatorio?: boolean;
  calculado?: boolean;
  autogenerado?: boolean;
  unico?: boolean;
  condiciones?: string[];
  nota?: string;
}

export interface SpecRelacion {
  verbo: string;
  cardinalidad: string;
  destino: string;
}

export interface SpecRegla {
  id: string;
  texto: string;
  campo?: string;
  mensaje?: string;
  cuando?: string;
  calculo?: string;
  ejemplos?: string[];
  requisitos?: string[];
}

export interface SpecOperacion {
  nombre: string;
  noSePermite?: string;
  actor?: string;
  /** Los actores declarados a los que corresponde `actor` (los calcula el back); no sale si `noSePermite`. */
  actores?: string[];
  requisitos?: string[];
  envia?: { campos: string[]; nota?: string };
  alcance?: string;
  valida?: SpecRegla[];
  hace?: SpecRegla[];
}

export interface SpecEntidad {
  nombre: string;
  descripcion?: string;
  campos: SpecCampo[];
  relaciones?: SpecRelacion[];
  restricciones?: SpecRegla[];
  calculados?: SpecRegla[];
  operaciones?: SpecOperacion[];
}

export interface SpecDiagramaEntidades {
  nombre: string;
  entidades: string[];
}

export interface SpecDiagramaPantallas {
  nombre: string;
  pantallas: string[];
}

export interface SpecTransicion {
  desde: string;
  hasta: string;
  etiqueta?: string;
  guarda?: string;
}

export interface SpecEstados {
  entidad: string;
  transiciones: SpecTransicion[];
}

export interface SpecPaso {
  n: string;
  texto: string;
  pantalla?: string;
  operacion?: { entidad: string; operacion: string };
  reglas?: string[];
  /** Pantalla en la que ocurre el paso (la calcula el back); no sale si no se puede calcular. */
  ocurreEn?: string;
  /** El paso es algo que hace la persona (lo calcula el back); no sale si no lo es. */
  esAccion?: true;
}

export interface SpecEspera {
  texto: string;
  pantalla?: string;
}

export interface SpecEscenario {
  id: string;
  nombre: string;
  tipo: 'feliz' | 'error' | 'alternativa' | 'pantalla';
  prueba?: string[];
  partida?: string;
  pasos: SpecPaso[];
  espera: SpecEspera[];
}

export interface SpecCasoUso {
  id: string;
  nombre: string;
  actor: string;
  /** Los actores declarados a los que corresponde `actor` (los calcula el back). */
  actores: string[];
  requisitos?: string[];
  pantallas: string[];
  pasos: SpecPaso[];
  alternativas?: SpecPaso[];
  escenarios?: SpecEscenario[];
}

export interface SpecComponente {
  tipo: string;
  textos?: string[];
  alto?: number;
  destino?: string;
}

/** Filas de un boceto: fila → columna → componentes. */
export type SpecFilas = SpecComponente[][][];

export interface SpecAffordance {
  nombre: string;
  campo?: boolean;
  detalle?: string;
  destino?: string;
}

/** Operación de entidad que declara una pantalla, con cuándo se lanza. */
export interface SpecAccionPantalla {
  entidad: string;
  nombre: string;
  cuando: string;
}

export interface SpecPantalla {
  id: string;
  nombre: string;
  sistema?: string;
  dialogo?: string;
  datos?: string[];
  affordances?: SpecAffordance[];
  filas?: SpecFilas;
  pestanas?: { nombre: string; filas: SpecFilas }[];
  ui?: SpecRegla[];
  /** Operaciones que declara el wireframe, en su orden; no sale si no hay. */
  acciones?: SpecAccionPantalla[];
}

export interface SpecPendiente {
  id: string;
  texto: string;
}

export interface SpecMarca {
  huella: string;
  fecha?: string;
}

export interface SpecPosicion {
  x: number;
  y: number;
}

/** Lo que ha hecho la persona: posiciones de los diagramas, revisado y pendientes decididos. */
export interface SpecVista {
  posiciones?: Record<string, Record<string, SpecPosicion>>;
  revisado?: Record<string, SpecMarca>;
  pendiente?: Record<string, { huella: string; decision: string; texto?: string }>;
}

export interface SpecJson {
  formato: string;
  meta: SpecMeta;
  titulo: string;
  resumen: string;
  problema: string;
  actores: SpecActor[];
  requisitos: SpecRequisito[];
  datos: { texto?: string; entidades: SpecEntidad[]; textoDiagramas?: string; diagramas?: SpecDiagramaEntidades[] };
  estados?: SpecEstados[];
  casosUso: SpecCasoUso[];
  pantallas: { texto?: string; lista: SpecPantalla[]; textoDiagramas?: string; diagramas?: SpecDiagramaPantallas[] };
  supuestos?: SpecPendiente[];
  preguntas?: SpecPendiente[];
  vista?: SpecVista;
}

/** Respuesta de `GET /api/spec/version`: texto opaco que cambia cada vez que cambia el spec.json. */
export interface SpecVersion {
  version: string;
}
