import { Component, computed, inject, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatToolbar } from '@angular/material/toolbar';

import { ProgresoService } from '../../../core/revision/progreso.service';
import { SpecService } from '../../../core/spec/spec.service';
import { ProgresoBarra } from '../../ui/componentes/progreso-barra/progreso-barra';
import { Leyenda } from '../leyenda/leyenda';

@Component({
  selector: 'mlt-cabecera',
  imports: [MatToolbar, MatIconButton, MatIcon, ProgresoBarra, Leyenda],
  templateUrl: './cabecera.html',
  styleUrl: './cabecera.scss',
})
export class Cabecera {
  protected readonly spec = inject(SpecService);
  protected readonly progreso = inject(ProgresoService);

  readonly menuPulsado = output<void>();

  /** Las iniciales de las dos primeras palabras del proyecto: «Banco Mislata» → «BM». */
  protected readonly iniciales = computed(() =>
    (this.spec.modelo()?.meta.proyecto ?? '')
      .split(/\s+/)
      .slice(0, 2)
      .map((palabra) => palabra.charAt(0).toUpperCase())
      .join(''),
  );
}
