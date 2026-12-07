import { Component, input } from '@angular/core';

/** Dos columnas (izquierda y derecha) con scroll propio, cada una con sus piezas apiladas; en pantalla estrecha, una sola. */
@Component({
  selector: 'mlt-dos-paneles',
  templateUrl: './dos-paneles.html',
  styleUrl: './dos-paneles.scss',
  host: {
    class: 'l-dos-paneles',
    '[class.l-dos-paneles--separacion-estrecha]': "separacion() === 'estrecha'",
    '[attr.data-ask]': 'ask()',
  },
})
export class DosPaneles {
  readonly separacion = input<'normal' | 'estrecha'>('normal');
  readonly ask = input<string>();
}
