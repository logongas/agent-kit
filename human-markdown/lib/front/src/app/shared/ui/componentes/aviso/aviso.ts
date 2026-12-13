import { Component, input } from '@angular/core';

import { Tono } from '../../tono';

/** Aviso que llama la atención; con tono `peligro` se anuncia como alerta. */
@Component({
  selector: 'mlt-aviso',
  templateUrl: './aviso.html',
  styleUrl: './aviso.scss',
})
export class Aviso {
  readonly tono = input<Tono>('aviso');
}
