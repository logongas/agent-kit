import { booleanAttribute, Component, input } from '@angular/core';

/** Párrafo de texto, normal o destacado. */
@Component({
  selector: 'mlt-texto',
  templateUrl: './texto.html',
  styleUrl: './texto.scss',
})
export class Texto {
  readonly destacado = input(false, { transform: booleanAttribute });
}
