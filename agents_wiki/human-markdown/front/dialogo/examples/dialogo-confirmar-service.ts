import { inject, Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import { ConfiguracionDialogo } from '../../componentes/dialogo/dialogo';
import { DatosDialogoConfirmar, DialogoConfirmar } from './dialogo-confirmar';

@Injectable({ providedIn: 'root' })
export class DialogoConfirmarService {
  private readonly dialog = inject(MatDialog);

  /** `true` solo si se pulsa el botón de aceptar; Cancelar, la ×, Escape o el fondo dan `false`. */
  async open(configuracion: ConfiguracionDialogo, texto: string): Promise<boolean> {
    const data: DatosDialogoConfirmar = { titulo: configuracion.titulo, texto };
    const referencia = this.dialog.open<DialogoConfirmar, DatosDialogoConfirmar, boolean>(
      DialogoConfirmar,
      {
        data,
        width: configuracion.width ?? '480px',
        maxWidth: configuracion.maxWidth ?? '90vw',
        ariaLabel: configuracion.titulo,
        role: 'alertdialog',
        autoFocus: 'dialog',
      },
    );
    return (await firstValueFrom(referencia.afterClosed())) === true;
  }
}
