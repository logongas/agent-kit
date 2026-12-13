import { Component, input } from '@angular/core';

/** Rejilla de tarjetas (u otras piezas) que se reparten en tantas columnas como caben. */
@Component({
  selector: 'mlt-rejilla',
  templateUrl: './rejilla.html',
  styleUrl: './rejilla.scss',
  host: {
    class: 'l-rejilla',
    '[class.l-rejilla--ancho-estrecho]': "anchoMinimo() === 'estrecho'",
    '[class.l-rejilla--ancho-ancho]': "anchoMinimo() === 'ancho'",
    '[class.l-rejilla--separacion-estrecha]': "separacion() === 'estrecha'",
  },
})
export class Rejilla {
  readonly anchoMinimo = input<'estrecho' | 'normal' | 'ancho'>('normal');
  readonly separacion = input<'normal' | 'estrecha'>('normal');
}
