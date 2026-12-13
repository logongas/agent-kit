import { Component, computed, forwardRef, inject, model } from '@angular/core';

import { rutaDeCaso } from '../../../../core/spec/enlaces';
import { CasoUso } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto, EstiloArtefacto } from '../../../../shared/common/artefacto/artefacto';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { CampoEdicion } from '../../../../shared/ui/componentes/campo-edicion/campo-edicion';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Pestanas } from '../../../../shared/ui/componentes/pestanas/pestanas';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { ActorArtefacto } from '../../../actor/componentes/actor/actor';
import { tonoDeTipo } from '../../../referencia/componentes/chip-tipo/chip-tipo';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { CasoArbol } from '../caso-arbol/caso-arbol';
import { Escenarios } from '../escenarios/escenarios';
import { descripcionDeCaso } from './descripcion-caso';

/** Pestañas de un caso de uso. */
export type PestanaCaso = 'flujo' | 'escenarios' | 'descripcion';

/**
 * Un caso de uso. Completo: su panel, con la cabecera y tres pestañas (el flujo, que es el árbol de pantallas, los escenarios y la
 * descripción en texto). Resumido: el chip «CU-nn · nombre» que lleva a él. Solo código: `mlt-ref`.
 */
@Component({
  selector: 'mlt-caso-uso',
  imports: [
    forwardRef(() => ActorArtefacto),
    Tarjeta,
    Pestanas,
    RevisionCheck,
    forwardRef(() => Ref),
    Titulo,
    Nota,
    CampoEdicion,
    forwardRef(() => CasoArbol),
    ChipResumido,
    forwardRef(() => Escenarios),
  ],
  templateUrl: './caso-uso.html',
  styleUrl: './caso-uso.scss',
  host: {
    '[attr.id]': 'idDom()',
    // El resumido es un chip, que nunca lleva robot
    '[attr.data-ask]': "estilo() === 'completo' ? ask() : null",
  },
})
export class CasoUsoArtefacto extends Artefacto<CasoUso, EstiloArtefacto> {
  private readonly spec = inject(SpecService);

  /** Pestaña visible del completo; la página la enlaza con la URL (`/casos/CU-04/escenarios`). */
  readonly pestana = model<PestanaCaso>('flujo');

  readonly claveRevision = computed(() => this.artefacto().id);
  readonly idDom = computed(() => (this.estilo() === 'completo' && !this.sinId() ? this.artefacto().id : null));
  readonly ask = computed(() => `caso de uso ${this.artefacto().id} · ${this.artefacto().nombre}`);

  /** El enlace y el tono del chip resumido. */
  protected readonly ruta = computed(() => rutaDeCaso(this.artefacto().id));
  protected readonly tono = tonoDeTipo('CU');

  /** Los actores del caso, para sus chips. */
  protected readonly actores = computed(() => this.spec.m.actoresDe(this.artefacto().actores));
  protected readonly escenarios = computed(() => this.spec.m.escenariosDe(this.artefacto().id));
  protected readonly askEscenarios = computed(() => `escenarios de ${this.artefacto().id}`);
  protected readonly descripcion = computed(() => descripcionDeCaso(this.artefacto()));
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
