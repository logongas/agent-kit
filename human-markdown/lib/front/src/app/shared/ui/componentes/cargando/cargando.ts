import { booleanAttribute, Component, input } from '@angular/core';
import { MatProgressBar } from '@angular/material/progress-bar';

import { Pagina } from '../../layout/pagina/pagina';
import { Mensajes } from '../mensajes/mensajes';

/** La barra mientras carga, los errores si falla (dentro de una página, para que lleven su relleno) y el contenido al terminar. */
@Component({
  selector: 'mlt-cargando',
  imports: [MatProgressBar, Mensajes, Pagina],
  templateUrl: './cargando.html',
  // Solo envuelve: sin caja propia, para que lo que lleva dentro pueda ocupar el alto de su contenedor (el menú lateral)
  styles: ':host { display: contents; }',
})
export class Cargando {
  readonly cargando = input(false, { transform: booleanAttribute });
  readonly errores = input<string[]>([]);
}
