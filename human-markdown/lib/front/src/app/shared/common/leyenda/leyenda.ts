import { Component, signal } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

import { Popover } from '../../ui/componentes/popover/popover';

/** Botón «?» de la cabecera: explica las siglas de los artefactos. */
@Component({
  selector: 'mlt-leyenda',
  imports: [MatIconButton, MatIcon, Popover],
  templateUrl: './leyenda.html',
  styleUrl: './leyenda.scss',
})
export class Leyenda {
  protected readonly abierta = signal(false);
}
