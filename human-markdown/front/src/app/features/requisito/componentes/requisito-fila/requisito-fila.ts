import { Component, computed, inject, input } from '@angular/core';

import { Requisito } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { OperacionEnlace } from '../../../entidad/componentes/operacion-enlace/operacion-enlace';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';

/** Una fila de la vista Requisitos: check, referencia, texto y qué casos de uso, operaciones y reglas lo cubren. */
@Component({
  selector: 'mlt-requisito-fila',
  imports: [Chip, OperacionEnlace, Ref, RevisionCheck, TextoEnlazado],
  templateUrl: './requisito-fila.html',
  styleUrl: './requisito-fila.scss',
})
export class RequisitoFila {
  private readonly spec = inject(SpecService);

  readonly requisito = input.required<Requisito>();

  protected readonly cobertura = computed(() => this.spec.m.coberturaDeReq(this.requisito().id));
  protected readonly sinCobertura = computed(() => {
    const c = this.cobertura();
    return !c.casos.length && !c.operaciones.length && !c.reglas.length;
  });
  protected readonly fuera = computed(() => this.requisito().prioridad === 'fuera de alcance');
  protected readonly ask = computed(() => `requisito ${this.requisito().id}`);
}
