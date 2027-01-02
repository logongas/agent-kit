/** Los tipos de grafo.json. Van a la par de grafo.schema.json: lo comprueba tests/esquema.test.ts. */

export const FORMATO = 1;

export type Id = string;
export type Version = 'antes' | 'ahora';
export type En = Version | 'ambas';
export type IdEstado = 'nuevo' | 'cambiado' | 'receta' | 'igual' | 'borrado';

export interface Grafo {
  formato: typeof FORMATO;
  comparacion: Comparacion;
  estados: Estado[];
  tipos: Tipo[];
  nodos: Nodo[];
  relaciones: Relacion[];
  ficheros: Record<string, Fichero>;
  pantallas: Pantalla[];
  vistas: Vista[];
  avisos: AvisoDeMirar[];
  fuera: Fuera[];
}
export interface Comparacion { titulo: string; base: string; actual: string }
export interface Estado { id: IdEstado; nombre: string; color: string }
export interface Tipo { id: string; nombre: string }

export type Nodo = Carpeta | Pieza;
interface Comun { id: Id; padre: Id | null; nombre: string; en: En }
export interface Carpeta extends Comun { clase: 'carpeta' }
export interface Pieza extends Comun {
  clase: 'fichero';
  tipo: string;
  estado: IdEstado;
  lineas: { mas: number; menos: number };
  ficheros: string[];
  rutaAntes?: Record<string, string>;
  tests: string[];
  receta?: Receta;
}
export interface Receta { de: Id; parecido: number; nombres?: Nombres[] }
export interface Nombres { mio: string[]; suyo: string[] }

export interface Relacion { de: Id; a: Id; clase: string; flujo: 'directo' | 'inverso' | 'no'; en: En; detalle?: string[] }
export interface Fichero { lenguaje: string; antes: string | null; ahora: string | null }

export interface Pantalla { id: string; nombre: string; imagen: string | null; ancho: number; alto: number; raiz: Id[]; nota?: string; zonas: Zona[] }
export interface Zona { id: string; x: number; y: number; ancho: number; alto: number; nodo: Id; accion: 'contiene' | 'abre'; rotulo?: string; fuera?: boolean }

export interface Vista {
  id: string;
  nombre: string;
  grupo: 'arquitectura' | 'recorrido' | 'pantalla';
  ejemplo?: string;
  abiertas: Id[];
  visibles: Id[];
  flechas: Salto[];
  pasos: Paso[];
  rotulos?: Record<Id, string>;
  pantalla?: { id: string; zonas: string[] };
  notas?: Nota[];
  comparar?: Comparar;
}
export interface Salto { de: Id; a: Id }
export interface Paso { de: Id | null; a: Id; frase: string; vuelta?: boolean; codigo?: Codigo }
export interface Codigo { fichero: string; desde: number; hasta: number; marca?: string }
export interface Nota { titulo: string; texto: string }
export interface Comparar { nombre: string; visibles: Id[]; flechas: Salto[] }

/** Uno de los de «qué mirar». No es el Aviso del visualizador, que es lo que se ha pulsado. */
export interface AvisoDeMirar { titulo: string; texto: string; nodos: Id[]; codigo?: Codigo }
export interface Fuera { ruta: string; motivo: string }
