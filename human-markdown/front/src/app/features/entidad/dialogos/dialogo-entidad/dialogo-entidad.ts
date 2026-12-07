import { Component, inject, Signal } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';

import { Entidad } from '../../../../core/spec/modelo';
import { Dialogo } from '../../../../shared/ui/componentes/dialogo/dialogo';
import { FichaEntidad } from '../../componentes/ficha-entidad/ficha-entidad';

export interface DatosDialogoEntidad {
  titulo: string;
  entidad: Signal<Entidad | null>;
  diagrama: Signal<string | null>;
}

/** La ficha de una entidad en grande, abierta desde un diagrama con DialogoEntidadService.open(). */
@Component({
  imports: [Dialogo, FichaEntidad],
  templateUrl: './dialogo-entidad.html',
  styleUrl: './dialogo-entidad.scss',
})
export class DialogoEntidad {
  protected readonly datos = inject<DatosDialogoEntidad>(MAT_DIALOG_DATA);
}
