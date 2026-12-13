import { inject, Injectable, Signal } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';

import { Entidad } from '../../../../core/spec/modelo';
import { ConfiguracionDialogo } from '../../../../shared/ui/componentes/dialogo/dialogo';
import { DatosDialogoEntidad, DialogoEntidad } from './dialogo-entidad';

@Injectable({ providedIn: 'root' })
export class DialogoEntidadService {
  private readonly dialog = inject(MatDialog);

  /**
   * Abre la ficha de una entidad. Las señales permiten cambiar de entidad sin cerrar el diálogo; si `entidad()` pasa a `null` el contenido se vacía mientras se cierra.
   * `diagrama` es el nombre del diagrama de origen (los enlaces de la ficha a otras entidades se quedan en él, `?entidad=<destino>`).
   */
  open(
    configuracion: ConfiguracionDialogo,
    entidad: Signal<Entidad | null>,
    diagrama: Signal<string | null>,
  ): MatDialogRef<DialogoEntidad> {
    const data: DatosDialogoEntidad = { titulo: configuracion.titulo, entidad, diagrama };
    return this.dialog.open(DialogoEntidad, {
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
