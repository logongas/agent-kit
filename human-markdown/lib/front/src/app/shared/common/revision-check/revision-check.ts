import { booleanAttribute, Component, computed, inject, input } from '@angular/core';

import { RevisionService } from '../../../core/revision/revision.service';
import { Check } from '../../ui/componentes/check/check';
import { RevisionProgreso } from '../revision-progreso/revision-progreso';

/** Check de revisado de un artefacto; si tiene artefactos dentro, con su progreso al lado («7/9»). */
@Component({
  selector: 'mlt-revision-check',
  imports: [Check, RevisionProgreso],
  templateUrl: './revision-check.html',
  styleUrl: './revision-check.scss',
  host: { class: 'c-revision-check', '[hidden]': '!existe()' },
})
export class RevisionCheck {
  private readonly revision = inject(RevisionService);

  readonly clave = input.required<string>();
  /** No enseña el progreso de lo que tiene dentro. */
  readonly sinTotal = input(false, { transform: booleanAttribute });

  protected readonly existe = computed(() => this.revision.has(this.clave()));
  protected readonly estado = computed(() => this.revision.estado(this.clave()) ?? 'no');
  protected readonly conHijos = computed(() => !this.sinTotal() && this.revision.progreso(this.clave()).total > 1);
  protected readonly titulo = computed(() => {
    const k = this.clave();
    const que = this.revision.que(k);
    const fecha = this.revision.fecha(k);
    switch (this.estado()) {
      case 'ok':
        return `✅ Revisado el ${fecha}: ${que}`;
      case 'cambio':
        return `⚠️ Ha cambiado desde que lo revisaste (${fecha}). Revisa de nuevo: ${que}`;
      default:
        return `Marcar como revisado: ${que}`;
    }
  });

  protected alternar(evento: MouseEvent) {
    evento.preventDefault();
    evento.stopPropagation();
    this.revision.toggle(this.clave());
  }
}
