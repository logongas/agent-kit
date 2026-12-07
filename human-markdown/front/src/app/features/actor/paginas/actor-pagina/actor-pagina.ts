import { Component, computed, inject, input } from '@angular/core';

import { SpecActor } from '../../../../api/spec/spec.model';
import { rutaDeActor } from '../../../../core/spec/enlaces';
import { elegir } from '../../../../core/spec/seleccion';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { VistaPartida } from '../../../../shared/ui/layout/vista-partida/vista-partida';
import { VistaPartidaItem } from '../../../../shared/ui/componentes/vista-partida-item/vista-partida-item';
import { ActorFicha } from '../../componentes/actor-ficha/actor-ficha';
import { resumenDeActor } from './resumen-actor';

/** Vista Actores: la lista de actores y, a la derecha, la ficha del elegido. */
@Component({
  imports: [ActorFicha, Nota, Pagina, RevisionProgreso, Titulo, VistaPartida, VistaPartidaItem],
  templateUrl: './actor-pagina.html',
})
export class ActorPagina {
  private readonly spec = inject(SpecService);

  /** Nombre del actor elegido (segmento de la ruta). */
  readonly nombre = input<string>();

  protected readonly actores = computed(() => this.spec.m.actores);
  protected readonly activo = computed(() => elegir(this.actores(), this.nombre(), (a) => a.nombre));

  protected readonly rutaDeActor = rutaDeActor;

  protected resumen(actor: SpecActor): string {
    return resumenDeActor(this.spec.m, actor);
  }
}
