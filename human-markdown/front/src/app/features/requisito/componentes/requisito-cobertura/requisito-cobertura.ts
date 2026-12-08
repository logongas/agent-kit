import { Component, computed, forwardRef, inject, input } from '@angular/core';

import { Requisito } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { OperacionFicha } from '../../../entidad/componentes/operacion/operacion';
import { Ref } from '../../../referencia/componentes/ref/ref';

/**
 * Lo que cubre un requisito: sus casos de uso, operaciones y reglas; sin nada, «sin cubrir», o «—» si está fuera de alcance.
 * Lo usan el requisito completo y la tabla de requisitos. El host es el contenedor flex de los chips.
 */
@Component({
  selector: 'mlt-requisito-cobertura',
  imports: [Chip, forwardRef(() => OperacionFicha), forwardRef(() => Ref)],
  templateUrl: './requisito-cobertura.html',
  styleUrl: './requisito-cobertura.scss',
  host: { class: 'c-requisito-cobertura l-flex l-flex--wrap l-flex--gap-2 l-flex--align-items-center' },
})
export class RequisitoCobertura {
  private readonly spec = inject(SpecService);

  readonly requisito = input.required<Requisito>();

  protected readonly cobertura = computed(() => this.spec.m.coberturaDeReq(this.requisito().id));
  protected readonly sinCobertura = computed(() => {
    const c = this.cobertura();
    return !c.casos.length && !c.operaciones.length && !c.reglas.length;
  });
  protected readonly fuera = computed(() => this.requisito().prioridad === 'fuera de alcance');
}
