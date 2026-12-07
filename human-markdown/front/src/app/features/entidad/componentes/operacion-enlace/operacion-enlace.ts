import { Component, computed, input } from '@angular/core';

import { rutaDeEntidad } from '../../../../core/spec/enlaces';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';

/** Chip «Entidad › Operación» que lleva a la ficha de la entidad. */
@Component({
  selector: 'mlt-operacion-enlace',
  imports: [Chip],
  templateUrl: './operacion-enlace.html',
})
export class OperacionEnlace {
  readonly entidad = input.required<string>();
  readonly nombre = input.required<string>();

  protected readonly ruta = computed(() => rutaDeEntidad(this.entidad()));
  protected readonly titulo = computed(() => `Acción ${this.nombre()} de ${this.entidad()}`);
}
