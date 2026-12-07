import { Component, computed, inject, input, model } from '@angular/core';

import { CasoUso } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Pestanas } from '../../../../shared/ui/componentes/pestanas/pestanas';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { CasoArbol } from '../caso-arbol/caso-arbol';
import { EscenarioFicha } from '../escenario/escenario';

/** Pestañas de un caso de uso. */
export type PestanaCaso = 'flujo' | 'escenarios';

/** Un caso de uso con su cabecera y dos pestañas: el flujo (el árbol de pantallas) y los escenarios. */
@Component({
  selector: 'mlt-caso-pane',
  imports: [Tarjeta, Pestanas, RevisionCheck, Ref, Titulo, Nota, CasoArbol, EscenarioFicha],
  templateUrl: './caso-pane.html',
  styleUrl: './caso-pane.scss',
  host: {
    '[attr.id]': 'caso().id',
    '[attr.data-ask]': 'ask()',
  },
})
export class CasoPane {
  private readonly spec = inject(SpecService);

  readonly caso = input.required<CasoUso>();
  /** Pestaña visible; la página la enlaza con la URL (`/casos/CU-04/escenarios`). */
  readonly pestana = model<PestanaCaso>('flujo');

  protected readonly escenarios = computed(() => this.spec.m.escenariosDe(this.caso().id));
  protected readonly ask = computed(() => `caso de uso ${this.caso().id} · ${this.caso().nombre}`);
  protected readonly askEscenarios = computed(() => `escenarios de ${this.caso().id}`);
  protected readonly pestanas = computed(() => [
    { id: 'flujo', titulo: 'Flujo' },
    { id: 'escenarios', titulo: 'Escenarios', contador: this.escenarios().length },
  ]);

  /** Recibe el id de `mlt-pestanas` y lo limita a las dos pestañas conocidas. */
  protected elegir(id: string) {
    this.pestana.set(id === 'escenarios' ? 'escenarios' : 'flujo');
  }
}
