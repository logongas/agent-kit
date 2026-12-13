import { Component, computed, forwardRef, inject } from '@angular/core';

import { rutaDeActor } from '../../../../core/spec/enlaces';
import { Actor } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { CasoUsoArtefacto } from '../../../caso-uso/componentes/caso-uso/caso-uso';
import { OperacionFicha } from '../../../entidad/componentes/operacion/operacion';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';

/**
 * Un actor. Completo: quién es y la lista de los casos de uso y las operaciones sueltas que puede hacer, un chip por línea.
 * Resumido: el chip con su nombre que lleva a él.
 */
@Component({
  selector: 'mlt-actor',
  imports: [
    forwardRef(() => CasoUsoArtefacto),
    ChipResumido,
    Nota,
    forwardRef(() => OperacionFicha),
    RevisionCheck,
    forwardRef(() => TextoEnlazado),
    Titulo,
  ],
  templateUrl: './actor.html',
  styleUrl: './actor.scss',
  host: { '[class.c-actor--resumido]': "estilo() === 'resumido'" },
})
export class ActorArtefacto extends Artefacto<Actor> {
  private readonly spec = inject(SpecService);

  readonly claveRevision = computed(() => `actor:${this.artefacto().nombre}`);
  /** La ficha de un actor no es el objetivo de ningún flash. */
  readonly idDom = computed(() => null);
  readonly ask = computed(() => `actor ${this.artefacto().nombre}`);

  /** El enlace del chip resumido. */
  protected readonly ruta = computed(() => rutaDeActor(this.artefacto().nombre));

  protected readonly libre = computed(() => this.spec.m.puedeLibreDeActor(this.artefacto().nombre));
  /** Las partes presentes de la línea de descripción (la nota va aparte porque se enlaza). */
  protected readonly descripcion = computed(() => {
    const a = this.artefacto();
    return [a.identifica && `Se identifica con ${a.identifica}`, a.externo && 'Sistema externo', this.libre().length && `Puede: ${this.libre().join(', ')}`].filter(
      (parte): parte is string => !!parte,
    );
  });
  protected readonly hayDescripcion = computed(() => this.descripcion().length > 0 || !!this.artefacto().nota);

  protected readonly casos = computed(() => this.spec.m.casosDeActor(this.artefacto().nombre));
  protected readonly operaciones = computed(() => this.spec.m.operacionesSueltasDeActor(this.artefacto().nombre));
}
