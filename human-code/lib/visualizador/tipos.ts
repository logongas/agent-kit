/** La API del visualizador y las formas que cruzan sus módulos. Los tipos del JSON están en grafo/. */
import type { Id } from '../grafo/index.ts';

// --- La API: lo que usa la app ---

export interface Visualizador {
  /** Siempre el estado completo, no los cambios. Síncrono. */
  mostrar(estado: EstadoMapa): void;
  /** Olvida la cámara de la persona y vuelve al `encuadre`. */
  encuadrar(): void;
  destruir(): void;
}

export interface EstadoMapa {
  version: 'antes' | 'ahora';
  /** Una para todo el mapa. En `ejecucion` se quitan las de flujo `no` y las `inverso` se dan la vuelta. */
  lectura: 'dependencia' | 'ejecucion';
  /** Carpetas abiertas. El resto se pinta cerrado. */
  abiertas: readonly Id[];
  /** Piezas que se ven, de las DOS versiones; `null`, todas. */
  visibles: readonly Id[] | null;
  apagados: readonly Id[];
  seleccionado: Id | null;
  /** Sale la relación que cumpla ALGUNO de los grupos; `[]` es ninguna. */
  flechas: readonly Grupo[];
  /** Lo que está bajo el ratón. No mueve nada. */
  resaltado: { ids: readonly Id[]; flechas: readonly Grupo[] } | null;
  extra: readonly { de: Id; a: Id; papel: 'acompaña' | 'comparar' }[];
  pasos: readonly { de: Id | null; a: Id; vuelta?: boolean }[];
  /** Posición desde 0 (el rótulo enseña uno más), o `null` para ver todos igual. */
  pasoActual: number | null;
  /** Texto que sustituye al nombre. */
  rotulos: Readonly<Record<Id, string>>;
  /** Un signo en el rótulo, para unirlo con la captura. */
  marcas: Readonly<Record<Id, string>>;
  encuadre: 'todo' | readonly Id[];
  /** El mapa pequeño de al lado del código. */
  compacto: boolean;
}

/** `de` y `a` se cumplen a la vez; `null` es cualquiera. Una carpeta vale por todo lo que lleva dentro. */
export interface Grupo { de: readonly Id[] | null; a: readonly Id[] | null }

export type Aviso =
  /** Con `null`: se pulsa el fondo, o el ratón sale. */
  | { accion: 'pulsar' | 'pasar'; id: Id | null }
  | { accion: 'abrir' | 'cerrar' | 'centrar' | 'esconder'; id: Id }
  | { accion: 'pulsar-flecha'; de: Id; a: Id }
  /** Posición, desde 0. */
  | { accion: 'pulsar-paso'; paso: number };

// --- Entre módulos ---

export type Punto = readonly [number, number];

/** En unidades del suelo: 1 es el lado de un edificio. x crece abajo a la derecha; y, abajo a la izquierda. */
export interface Caja { x: number; y: number; w: number; h: number; figura: 'edificio' | 'abierta' | 'cerrada' }

/** Solo lo que ocupa sitio: lo que no se ve no está. */
export type Cajas = ReadonlyMap<Id, Caja>;

/** Píxeles por unidad, y dónde cae el origen del suelo en la pantalla. */
export interface Camara { s: number; x: number; y: number }

/** Dónde está todo en un momento: lo que se mueve al animar. */
export interface Fotograma { cajas: Cajas; camara: Camara }

export interface Flecha {
  /** Ya subidas a lo que se ve: pueden ser carpetas. */
  de: Id;
  a: Id;
  papel: 'relacion' | 'paso' | 'acompaña' | 'comparar';
  /** Relaciones que junta. */
  cuantas: number;
  /** Las peticiones de las que son http. */
  http: readonly string[];
  ciclo: boolean;
  /** Pasa por algo escondido. */
  aTrazos: boolean;
  vuelta: boolean;
  /** Posiciones, desde 0. */
  pasos: readonly number[];
}

/** En unidades del suelo; `null` si no hay por dónde ir. */
export type Camino = readonly Punto[] | null;

/** Ancho en píxeles de un texto con letra de `px`. */
export type MedirTexto = (texto: string, px: number) => number;

/** Uno de una carpeta, con su centro en píxeles. */
export interface Boton { id: Id; accion: 'abrir' | 'cerrar' | 'centrar' | 'esconder'; x: number; y: number }

export interface Rotulo {
  id: Id;
  lineas: string[];
  numero: string;
  marca: string;
  /** Es de un paso cuya pieza no existe en la versión que se ve: cuelga de su hueco y va atenuado. */
  falta: boolean;
  prioridad: number;
  w: number;
  h: number;
  /** Del ancla a la esquina del rótulo, en píxeles. */
  dx: number;
  dy: number;
}

/** En píxeles, desde la esquina de arriba a la izquierda. */
export interface Rect { x: number; y: number; w: number; h: number }
