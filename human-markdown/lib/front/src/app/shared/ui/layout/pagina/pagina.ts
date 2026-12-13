import { Component, input } from '@angular/core';

/** Contenedor de una página: apila sus secciones con separación y, si se pide, limita el ancho. */
@Component({
  selector: 'mlt-pagina',
  templateUrl: './pagina.html',
  styleUrl: './pagina.scss',
  host: {
    class: 'l-pagina',
    '[class.l-pagina--ancho-limitado]': "ancho() === 'limitado'",
    '[class.l-pagina--separacion-estrecha]': "separacion() === 'estrecha'",
  },
})
export class Pagina {
  readonly ancho = input<'completo' | 'limitado'>('completo');
  readonly separacion = input<'normal' | 'estrecha'>('normal');
}
