import { Component, input } from '@angular/core';

import { Tarjeta } from '../tarjeta/tarjeta';

/** Un panel con una banda (título a la izquierda y resumen a la derecha) y debajo sus filas, que son `mlt-ficha-fila`. */
@Component({
  selector: 'mlt-ficha',
  imports: [Tarjeta],
  templateUrl: './ficha.html',
  styleUrl: './ficha.scss',
})
export class Ficha {
  readonly titulo = input.required<string>();
  /** Texto discreto a la derecha de la banda («4 campos · 6 relaciones»). */
  readonly resumen = input<string>();
}
