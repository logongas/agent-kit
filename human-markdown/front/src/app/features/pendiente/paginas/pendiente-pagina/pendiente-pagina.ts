import { Component, effect, inject, input } from '@angular/core';

import { FlashService } from '../../../../core/navegacion/flash.service';
import { SpecService } from '../../../../core/spec/spec.service';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { PendienteItem } from '../../componentes/pendiente-item/pendiente-item';

/** Vista Pendiente: los supuestos y las preguntas abiertas; con `:id` destaca la fila de ese `S-nn` o `Q-nn`. */
@Component({
  imports: [Pagina, Titulo, Tarjeta, Nota, PendienteItem],
  templateUrl: './pendiente-pagina.html',
})
export class PendientePagina {
  protected readonly spec = inject(SpecService);
  private readonly flash = inject(FlashService);

  /** Parámetro de la ruta: el id del supuesto o de la pregunta que se destaca. */
  readonly id = input<string>();

  constructor() {
    effect(() => this.flash.destacar(this.id()));
  }
}
