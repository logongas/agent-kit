/** Una parte de una línea, por posición: de `desde` a `hasta`, sin incluir esta. */
export interface Tramo {
  readonly desde: number;
  readonly hasta: number;
}

/** Una línea de ahora, con la parte de la de antes que va encima. */
export interface ParteDePareja {
  readonly ahora: number;
  /** Con `desde` igual a `hasta`, ahí solo se ha quitado algo: no hay letras que encender, pero sí un sitio que señalar. */
  readonly encendidos: readonly Tramo[];
  /** Las posiciones son de la línea de antes entera. `null` si en esta parte no hay nada distinto que enseñar. */
  readonly antes: (Tramo & { readonly encendidos: readonly Tramo[] }) | null;
}

export interface FilaIgual {
  readonly tipo: 'igual';
  readonly antes: number;
  readonly ahora: number;
}

export interface FilaNueva {
  readonly tipo: 'nueva';
  readonly ahora: number;
  /** Su tramo no se ha emparejado por su tamaño: puede que se parezca a una línea borrada. */
  readonly demasiadoGrande: boolean;
}

export interface FilaBorrada {
  readonly tipo: 'borrada';
  readonly antes: number;
  /** Como en `FilaNueva`. */
  readonly demasiadoGrande: boolean;
}

/** Una línea de antes, con la línea o las líneas en que se ha convertido. */
export interface FilaPareja {
  readonly tipo: 'pareja';
  readonly antes: number;
  /** Una por línea de ahora, seguidas. Si son varias y no se enciende nada, la de antes solo se ha repartido. */
  readonly partes: readonly ParteDePareja[];
  /** Una sola línea con las mismas palabras y signos. Las dos salen encendidas enteras. */
  readonly soloEspacios: boolean;
}

/** Los números de línea empiezan en 1: la línea n está en la posición n - 1 de `CodigoColoreado`. */
export type Fila = FilaIgual | FilaNueva | FilaBorrada | FilaPareja;
