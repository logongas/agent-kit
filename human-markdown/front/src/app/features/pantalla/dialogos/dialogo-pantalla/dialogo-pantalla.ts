import { Component, inject, Signal } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogClose } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

import { Pantalla } from '../../../../core/spec/modelo';
import { Dialogo } from '../../../../shared/ui/componentes/dialogo/dialogo';
import { PantallaArtefacto } from '../../componentes/pantalla/pantalla';

export interface DatosDialogoPantalla {
  titulo: string;
  pantalla: Signal<Pantalla | null>;
}

/** La ficha de una pantalla en grande, abierta desde un diagrama con DialogoPantallaService.open(). */
@Component({
  imports: [Dialogo, PantallaArtefacto, MatDialogClose, MatIcon, MatIconButton],
  templateUrl: './dialogo-pantalla.html',
  styleUrl: './dialogo-pantalla.scss',
})
export class DialogoPantalla {
  protected readonly datos = inject<DatosDialogoPantalla>(MAT_DIALOG_DATA);
}
