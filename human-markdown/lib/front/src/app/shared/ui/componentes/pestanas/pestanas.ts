import { Component, input, model } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';

/** Barra de pestañas subrayadas con un panel donde se proyecta el contenido de la pestaña activa. */
@Component({
  selector: 'mlt-pestanas',
  imports: [MatTabsModule],
  templateUrl: './pestanas.html',
  styleUrl: './pestanas.scss',
})
export class Pestanas {
  readonly pestanas = input.required<{ id: string; titulo: string; contador?: number }[]>();
  /** Identificador de la pestaña activa. */
  readonly activa = model.required<string>();
}
