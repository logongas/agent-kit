import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { Tono } from '../../tono';

/** Cabecera de sección en mayúsculas pequeñas, con una nota pequeña y un icono opcionales. */
@Component({
  selector: 'mlt-etiqueta-seccion',
  imports: [NgTemplateOutlet, MatIcon],
  templateUrl: './etiqueta-seccion.html',
  styleUrl: './etiqueta-seccion.scss',
})
export class EtiquetaSeccion {
  readonly tono = input<Tono>('neutro');
  /** Texto pequeño que va detrás de la etiqueta. */
  readonly nota = input<string>();
  /** Nombre del icono que va delante. */
  readonly icono = input<string>();
  /** Con `false` el rótulo va en minúsculas y sin negrita, como un texto discreto (p. ej. «Prueba»). */
  readonly mayusculas = input(true, { transform: booleanAttribute });
  /** Qué etiqueta HTML pinta. */
  readonly como = input<'h3' | 'h4' | 'p'>('h3');
}
