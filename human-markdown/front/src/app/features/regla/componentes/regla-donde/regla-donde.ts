import { Component, computed, input } from '@angular/core';

import { propietarioDeRegla, Regla } from '../../../../core/spec/modelo';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { rutaPropietario, tituloPropietario } from '../regla-comun';

/** El «Dónde» de una regla: un chip enlazado a su propietario (entidad, operación o pantalla) y los requisitos que cubre. */
@Component({
  selector: 'mlt-regla-donde',
  imports: [Chip, Ref],
  templateUrl: './regla-donde.html',
  styleUrl: './regla-donde.scss',
})
export class ReglaDonde {
  readonly regla = input.required<Regla>();

  protected readonly propietario = computed(() => propietarioDeRegla(this.regla()));
  protected readonly ruta = computed(() => rutaPropietario(this.regla()));
  protected readonly titulo = computed(() => tituloPropietario(this.regla()));
}
