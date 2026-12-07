import { Component, input } from '@angular/core';

/** Lista de mensajes de error de una operación o de una carga; sin mensajes no pinta nada. */
@Component({
  selector: 'mlt-mensajes',
  templateUrl: './mensajes.html',
  styleUrl: './mensajes.scss',
})
export class Mensajes {
  readonly mensajes = input<string[]>([]);
}
