import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatToolbar } from '@angular/material/toolbar';

/** El nombre de la app y, debajo, qué se compara. */
@Component({
  selector: 'hc-cabecera',
  imports: [MatToolbar],
  templateUrl: './cabecera.html',
  styleUrl: './cabecera.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Cabecera {
  readonly titulo = input.required<string>();
}
