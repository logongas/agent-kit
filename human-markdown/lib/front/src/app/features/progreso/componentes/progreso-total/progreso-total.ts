import { Component, inject } from '@angular/core';

import { ProgresoService } from '../../../../core/revision/progreso.service';
import { cuantos } from '../../../../core/spec/referencias';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { ProgresoBarra } from '../../../../shared/ui/componentes/progreso-barra/progreso-barra';
import { Punto } from '../../../../shared/ui/componentes/punto/punto';
import { Texto } from '../../../../shared/ui/componentes/texto/texto';

/** Resumen de toda la spec: artefactos por revisar y barra de progreso. */
@Component({
  selector: 'mlt-progreso-total',
  imports: [Chip, Nota, ProgresoBarra, Punto, Texto],
  templateUrl: './progreso-total.html',
  styleUrl: './progreso-total.scss',
})
export class ProgresoTotal {
  private readonly progreso = inject(ProgresoService);

  protected readonly total = this.progreso.total;
  protected readonly cuantos = cuantos;
}
