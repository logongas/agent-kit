import { inject, Injectable, Signal } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';

import { Pantalla } from '../../../../core/spec/modelo';
import { ConfiguracionDialogo } from '../../../../shared/ui/componentes/dialogo/dialogo';
import { DatosDialogoPantalla, DialogoPantalla } from './dialogo-pantalla';

@Injectable({ providedIn: 'root' })
export class DialogoPantallaService {
  private readonly dialog = inject(MatDialog);

  /** Abre la ficha de una pantalla; si `pantalla()` pasa a otra el contenido cambia sin cerrar, y con `null` se vacía mientras se cierra. */
  open(configuracion: ConfiguracionDialogo, pantalla: Signal<Pantalla | null>): MatDialogRef<DialogoPantalla> {
    const data: DatosDialogoPantalla = { titulo: configuracion.titulo, pantalla };
    return this.dialog.open(DialogoPantalla, {
      data,
      width: configuracion.width ?? '1280px',
      maxWidth: configuracion.maxWidth ?? '96vw',
      maxHeight: '92vh',
      ariaLabel: configuracion.titulo,
      autoFocus: 'dialog',
      // La URL, no el historial, decide cuándo se cierra (lo hace detalleEnUrl).
      closeOnNavigation: false,
    });
  }
}
