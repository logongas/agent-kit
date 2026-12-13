import { Component, computed, inject, input } from '@angular/core';

import { RevisionService } from '../../../core/revision/revision.service';
import { Contador } from '../../ui/componentes/contador/contador';

/** Progreso de revisado de un grupo de artefactos (y de lo que tienen dentro): «3/12». */
@Component({
  selector: 'mlt-revision-progreso',
  imports: [Contador],
  templateUrl: './revision-progreso.html',
  styleUrl: './revision-progreso.scss',
  host: { '[hidden]': '!progreso().total' },
})
export class RevisionProgreso {
  private readonly revision = inject(RevisionService);

  readonly claves = input.required<string | string[]>();

  protected readonly progreso = computed(() => this.revision.progreso(this.claves()));
  protected readonly hecho = computed(() => this.progreso().total > 0 && this.progreso().hechos === this.progreso().total);
  protected readonly titulo = computed(() =>
    this.hecho() ? 'Todo revisado' : `Revisado ${this.progreso().hechos} de ${this.progreso().total} (esto y lo que tiene dentro)`,
  );
}
