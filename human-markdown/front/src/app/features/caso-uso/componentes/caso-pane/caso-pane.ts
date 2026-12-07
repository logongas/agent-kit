import { Component, computed, inject, input, model } from '@angular/core';

import { CasoUso } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { CampoEdicion } from '../../../../shared/ui/componentes/campo-edicion/campo-edicion';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Pestanas } from '../../../../shared/ui/componentes/pestanas/pestanas';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { CasoArbol } from '../caso-arbol/caso-arbol';
import { EscenarioFicha } from '../escenario/escenario';
import { descripcionDeCaso } from './descripcion-caso';

/** Pestañas de un caso de uso. */
export type PestanaCaso = 'flujo' | 'escenarios' | 'descripcion';

/** Un caso de uso con su cabecera y tres pestañas: el flujo (el árbol de pantallas), los escenarios y la descripción en texto. */
@Component({
  selector: 'mlt-caso-pane',
  imports: [Tarjeta, Pestanas, RevisionCheck, Ref, Titulo, Nota, CampoEdicion, CasoArbol, EscenarioFicha],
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
  protected readonly descripcion = computed(() => descripcionDeCaso(this.caso()));
  protected readonly filasDescripcion = computed(() => this.descripcion().split('\n').length);
  protected readonly pestanas = computed(() => [
    { id: 'flujo', titulo: 'Flujo' },
    { id: 'escenarios', titulo: 'Escenarios', contador: this.escenarios().length },
    { id: 'descripcion', titulo: 'Descripción' },
  ]);

  /** Recibe el id de `mlt-pestanas` y lo limita a las pestañas conocidas. */
  protected elegir(id: string) {
    this.pestana.set(id === 'escenarios' || id === 'descripcion' ? id : 'flujo');
  }
}
