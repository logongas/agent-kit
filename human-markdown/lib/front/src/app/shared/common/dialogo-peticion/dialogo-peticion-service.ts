import { inject, Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import { PeticionEnviada } from '../../../api/peticion/peticion.model';
import { ConfiguracionDialogo } from '../../ui/componentes/dialogo/dialogo';
import { DatosDialogoPeticion, DialogoPeticion } from './dialogo-peticion';

@Injectable({ providedIn: 'root' })
export class DialogoPeticionService {
  private readonly dialog = inject(MatDialog);

  /** Abre el diálogo. Devuelve la respuesta del back si se envió y `undefined` si se canceló o cerró. */
  open(configuracion: ConfiguracionDialogo, contexto: string[]): Promise<PeticionEnviada | undefined> {
    const data: DatosDialogoPeticion = { contexto };
    const referencia = this.dialog.open<DialogoPeticion, DatosDialogoPeticion, PeticionEnviada>(DialogoPeticion, {
      data,
      width: configuracion.width ?? '560px',
      maxWidth: configuracion.maxWidth ?? '94vw',
      ariaLabel: configuracion.titulo,
      autoFocus: '.c-campo-edicion__area', // el foco inicial va a la caja de texto de «¿Qué quieres cambiar?» y no al contenedor del diálogo
    });
    return firstValueFrom(referencia.afterClosed());
  }
}
