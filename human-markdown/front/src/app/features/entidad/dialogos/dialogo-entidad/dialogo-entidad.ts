import { Component, inject, Signal } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogClose } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

import { Entidad } from '../../../../core/spec/modelo';
import { Dialogo } from '../../../../shared/ui/componentes/dialogo/dialogo';
import { EntidadArtefacto } from '../../componentes/entidad/entidad';

export interface DatosDialogoEntidad {
  titulo: string;
  entidad: Signal<Entidad | null>;
  diagrama: Signal<string | null>;
}

/** La ficha de una entidad en grande, abierta desde un diagrama con DialogoEntidadService.open(). */
@Component({
  imports: [Dialogo, EntidadArtefacto, MatDialogClose, MatIcon, MatIconButton],
  templateUrl: './dialogo-entidad.html',
  styleUrl: './dialogo-entidad.scss',
})
export class DialogoEntidad {
  protected readonly datos = inject<DatosDialogoEntidad>(MAT_DIALOG_DATA);
}
