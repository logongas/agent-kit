import { Component, inject, Signal } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';

import { Pantalla } from '../../../../core/spec/modelo';
import { Dialogo } from '../../../../shared/ui/componentes/dialogo/dialogo';
import { FichaPantalla } from '../../componentes/ficha-pantalla/ficha-pantalla';

export interface DatosDialogoPantalla {
  titulo: string;
  pantalla: Signal<Pantalla | null>;
}

/** La ficha de una pantalla en grande, abierta desde un diagrama con DialogoPantallaService.open(). */
@Component({
  imports: [Dialogo, FichaPantalla],
  templateUrl: './dialogo-pantalla.html',
  styleUrl: './dialogo-pantalla.scss',
})
export class DialogoPantalla {
  protected readonly datos = inject<DatosDialogoPantalla>(MAT_DIALOG_DATA);
}
