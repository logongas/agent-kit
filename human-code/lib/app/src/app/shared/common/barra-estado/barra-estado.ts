import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

import type { ResumenMapa } from './resumen-mapa';
import { conPunto, segun } from './textos';

/** La barra de abajo: dice qué se está viendo, y deja volver a verlo entero. */
@Component({
  selector: 'hc-barra-estado',
  imports: [MatButton, MatIcon],
  templateUrl: './barra-estado.html',
  styleUrl: './barra-estado.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BarraEstado {
  /** El nombre de la vista elegida. */
  readonly vista = input.required<string>();
  /** Con `null`, aún no se sabe y no sale. */
  readonly resumen = input.required<ResumenMapa | null>();

  readonly verTodo = output<void>();

  protected readonly conPunto = conPunto;
  protected readonly segun = segun;
}
