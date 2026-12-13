import { Component, forwardRef, inject } from '@angular/core';

import { Actor, CasoUso } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { ActorArtefacto } from '../../../actor/componentes/actor/actor';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { CasoUsoArtefacto } from '../caso-uso/caso-uso';

/** Los casos de uso en una tabla: check, código, nombre, actor y requisitos. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-casos-uso',
  imports: [forwardRef(() => ActorArtefacto), CasoUsoArtefacto, Columna, Ref, RevisionCheck, Tabla],
  templateUrl: './casos-uso.html',
  styleUrl: './casos-uso.scss',
})
export class CasosUso extends Artefactos<CasoUso> {
  private readonly spec = inject(SpecService);

  protected readonly idFila = (caso: CasoUso): string => caso.id;
  protected readonly askFila = (caso: CasoUso): string => `caso de uso ${caso.id} · ${caso.nombre}`;

  protected actoresDe(caso: CasoUso): Actor[] {
    return this.spec.m.actoresDe(caso.actores);
  }
}
