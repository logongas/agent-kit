import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';

import { Dialogo } from '../../componentes/dialogo/dialogo';

export interface DatosDialogoMensaje {
  titulo: string;
  texto: string;
}

// Muestra un texto en un diálogo. Se abre con DialogoMensajeService.open().
@Component({
  imports: [Dialogo],
  templateUrl: './dialogo-mensaje.html',
})
export class DialogoMensaje {
  readonly data = inject<DatosDialogoMensaje>(MAT_DIALOG_DATA);
}
