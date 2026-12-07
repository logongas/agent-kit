import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogClose } from '@angular/material/dialog';

import { Dialogo } from '../../componentes/dialogo/dialogo';

export interface DatosDialogoConfirmar {
  titulo: string;
  texto: string;
}

// Pregunta antes de una acción que no tiene vuelta atrás. Se abre con DialogoConfirmarService.open(), que
// devuelve true solo si se pulsa el botón de aceptar.
@Component({
  imports: [Dialogo, MatButton, MatDialogClose],
  templateUrl: './dialogo-confirmar.html',
})
export class DialogoConfirmar {
  readonly data = inject<DatosDialogoConfirmar>(MAT_DIALOG_DATA);
}
