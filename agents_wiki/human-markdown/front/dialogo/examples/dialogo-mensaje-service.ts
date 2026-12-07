import { inject, Injectable } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';

import { ConfiguracionDialogo } from '../../componentes/dialogo/dialogo';
import { DatosDialogoMensaje, DialogoMensaje } from './dialogo-mensaje';

@Injectable({ providedIn: 'root' })
export class DialogoMensajeService {
  private readonly dialog = inject(MatDialog);

  open(configuracion: ConfiguracionDialogo, texto: string): MatDialogRef<DialogoMensaje> {
    const data: DatosDialogoMensaje = { titulo: configuracion.titulo, texto };
    return this.dialog.open(DialogoMensaje, {
      data,
      width: configuracion.width ?? '480px',
      maxWidth: configuracion.maxWidth ?? '90vw',
      ariaLabel: configuracion.titulo,
      autoFocus: 'dialog',
    });
  }
}
