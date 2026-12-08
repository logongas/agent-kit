import { Component, TemplateRef, booleanAttribute, contentChild, input } from '@angular/core';

/** Describe una columna de `mlt-tabla`; no pinta nada por sí misma. */
@Component({
  selector: 'mlt-columna',
  template: '',
})
export class Columna {
  /** Nombre de la propiedad de la fila que se pinta si no hay plantilla de celda. */
  readonly campo = input.required<string>();
  readonly titulo = input.required<string>();
  readonly destacada = input(false, { transform: booleanAttribute });
  /** La columna ocupa solo lo que su contenido. */
  readonly estrecha = input(false, { transform: booleanAttribute });
  readonly numerica = input(false, { transform: booleanAttribute });
  /** Ancho de la columna (una medida CSS), para alinear tablas que van una debajo de otra. */
  readonly ancho = input<string>();
  /** Plantilla de celda opcional: recibe la fila como `$implicit`. */
  readonly celda = contentChild(TemplateRef);
}
