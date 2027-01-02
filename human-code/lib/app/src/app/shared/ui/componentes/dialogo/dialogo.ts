import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatDialogClose } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

/**
 * El marco de un diálogo: el título, la ✕ que lo cierra y, debajo, el contenido, que ocupa lo que queda y se desplaza por su
 * cuenta. Lo que lleve el atributo `junto-al-titulo` va a su lado.
 */
@Component({
  selector: 'hc-dialogo',
  imports: [MatDialogClose, MatIcon, MatIconButton],
  templateUrl: './dialogo.html',
  styleUrl: './dialogo.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dialogo {
  readonly titulo = input.required<string>();
}
