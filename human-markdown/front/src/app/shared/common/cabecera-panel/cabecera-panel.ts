import { booleanAttribute, Component, input } from '@angular/core';

import { Titulo } from '../../ui/componentes/titulo/titulo';
import { RevisionCheck } from '../revision-check/revision-check';

/** Cabecera del panel de una vista partida: check de revisión y título a la izquierda, y lo proyectado a la derecha. */
@Component({
  selector: 'mlt-cabecera-panel',
  imports: [RevisionCheck, Titulo],
  templateUrl: './cabecera-panel.html',
  styleUrl: './cabecera-panel.scss',
  host: { '[attr.data-ask]': 'ask()' },
})
export class CabeceraPanel {
  readonly titulo = input.required<string>();
  /** Clave de revisión del check; sin ella no hay check. */
  readonly clave = input<string>();
  /** No enseña el progreso de lo que tiene dentro (se pasa tal cual a `mlt-revision-check`). */
  readonly sinTotal = input(false, { transform: booleanAttribute });
  /** El `data-ask` del host, para el contexto del robot. */
  readonly ask = input<string>();
}
