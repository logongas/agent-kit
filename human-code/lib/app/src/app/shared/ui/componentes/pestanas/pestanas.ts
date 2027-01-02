import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { MatTabLink, MatTabNav, MatTabNavPanel } from '@angular/material/tabs';

export interface Pestana {
  readonly id: string;
  readonly titulo: string;
  /** Lo que va debajo del título, en pequeño. */
  readonly nota?: string;
}

/**
 * Una barra de pestañas subrayadas. Debajo va lo que ponga quien la usa, que es lo de la activa y ocupa lo que queda: el alto
 * lo da también quien la usa.
 */
@Component({
  selector: 'hc-pestanas',
  imports: [MatTabLink, MatTabNav, MatTabNavPanel],
  templateUrl: './pestanas.html',
  styleUrl: './pestanas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Pestanas {
  readonly pestanas = input.required<readonly Pestana[]>();
  /** El `id` de la que se ve. */
  readonly activa = model.required<string>();
}
