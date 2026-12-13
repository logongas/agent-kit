import { Component, input } from '@angular/core';

import { Tono } from '../../tono';

/** Una fila de `mlt-ficha`: la etiqueta (con una aclaración debajo) en una columna a la izquierda y el contenido a la derecha. */
@Component({
  selector: 'mlt-ficha-fila',
  templateUrl: './ficha-fila.html',
  styleUrl: './ficha-fila.scss',
  host: { class: 'c-ficha-fila l-flex' },
})
export class FichaFila {
  readonly titulo = input.required<string>();
  readonly nota = input<string>();
  readonly tono = input<Tono>('neutro');
}
