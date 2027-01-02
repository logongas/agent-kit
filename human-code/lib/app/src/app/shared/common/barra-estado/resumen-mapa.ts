/** Lo que enseña la barra de estado. */
export interface ResumenMapa {
  readonly ficheros: { readonly seVen: number; readonly total: number };
  /** Las cambiadas, sumadas, de los ficheros que se ven. */
  readonly lineas: number;
  /** Abiertas, las que además salen en el mapa. */
  readonly carpetas: { readonly abiertas: number; readonly total: number };
  /** Las que ha marcado la persona, sin las que llevan dentro. */
  readonly ocultas: number;
  /** `numero` es el del rótulo: cuenta desde 1. */
  readonly paso: { readonly numero: number; readonly frase: string } | null;
}
