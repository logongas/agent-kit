import { Component, inject, input } from '@angular/core';

import { PosicionesService } from '../../../core/vista/posiciones.service';
import { Chip } from '../../ui/componentes/chip/chip';

/** Botón «↺ Colocación automática» de un diagrama; solo se ve si tiene posiciones personalizadas y las olvida. */
@Component({
  selector: 'mlt-colocacion-automatica',
  imports: [Chip],
  templateUrl: './colocacion-automatica.html',
  styleUrl: './colocacion-automatica.scss',
  host: { class: 'c-colocacion-automatica', '[hidden]': '!posiciones.personalizada(clave())' },
})
export class ColocacionAutomatica {
  protected readonly posiciones = inject(PosicionesService);

  /** La clave `vista[/segmento]` del diagrama (la misma que usa el diagrama). */
  readonly clave = input.required<string>();
}
