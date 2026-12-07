import { Component, inject, input } from '@angular/core';

import { PosicionesService } from '../../../core/vista/posiciones.service';
import { Chip } from '../../ui/componentes/chip/chip';

/** Botón «Centrar» de un diagrama; solo se ve si tiene posiciones personalizadas, y las centra en horizontal y las sube arriba. */
@Component({
  selector: 'mlt-centrar-diagrama',
  imports: [Chip],
  templateUrl: './centrar-diagrama.html',
  styleUrl: './centrar-diagrama.scss',
  host: { class: 'c-centrar-diagrama', '[hidden]': '!posiciones.personalizada(clave())' },
})
export class CentrarDiagrama {
  protected readonly posiciones = inject(PosicionesService);

  /** La clave `vista[/segmento]` del diagrama (la misma que usa el diagrama). */
  readonly clave = input.required<string>();
}
