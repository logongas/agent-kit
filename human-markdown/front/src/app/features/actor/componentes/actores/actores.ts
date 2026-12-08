import { Component, inject } from '@angular/core';

import { Actor, CasoUso } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { ActorArtefacto } from '../actor/actor';

/** Los actores en una tabla: check, nombre, cómo se identifica y sus casos de uso. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-actores',
  imports: [ActorArtefacto, Columna, Ref, RevisionCheck, Tabla],
  templateUrl: './actores.html',
  styleUrl: './actores.scss',
})
export class Actores extends Artefactos<Actor> {
  private readonly spec = inject(SpecService);

  protected readonly askFila = (actor: Actor): string => `actor ${actor.nombre}`;

  protected casosDe(actor: Actor): CasoUso[] {
    return this.spec.m.casosDeActor(actor.nombre);
  }
}
