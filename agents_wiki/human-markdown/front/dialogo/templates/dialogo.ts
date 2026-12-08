import { booleanAttribute, Component, input, ViewEncapsulation } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatDialogClose } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

export interface ConfiguracionDialogo {
  titulo: string;
  width?: string;
  maxWidth?: string;
}

@Component({
  selector: 'mlt-dialogo',
  imports: [MatDialogClose, MatIcon, MatIconButton],
  templateUrl: './dialogo.html',
  styleUrl: './dialogo.scss',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'c-dialogo' },
})
export class Dialogo {
  readonly titulo = input.required<string>();
  /** No pinta la cabecera (ni título ni X): el contenido pone su propia forma de cerrar. */
  readonly sinCabecera = input(false, { transform: booleanAttribute });
}
