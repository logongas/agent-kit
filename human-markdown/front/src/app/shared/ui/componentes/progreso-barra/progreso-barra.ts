import { Component, computed, input } from '@angular/core';

import { colorProgreso } from '../../progreso-color';

/** Barra de progreso de `valor` sobre `total`, con el mismo color de rojo a verde que la rueda. */
@Component({
  selector: 'mlt-progreso-barra',
  templateUrl: './progreso-barra.html',
  styleUrl: './progreso-barra.scss',
})
export class ProgresoBarra {
  readonly valor = input.required<number>();
  readonly total = input.required<number>();
  readonly alto = input<'normal' | 'grande'>('normal');
  readonly titulo = input<string>();

  protected readonly porcentaje = computed(() => {
    const total = this.total();
    return total > 0 ? Math.min(Math.max((this.valor() / total) * 100, 0), 100) : 0;
  });
  protected readonly color = computed(() => colorProgreso(this.valor(), this.total()));
}
