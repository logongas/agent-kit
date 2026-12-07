import { Component, computed, input } from '@angular/core';

import { NOMBRES_TIPO } from '../../../../core/spec/referencias';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Tono } from '../../../../shared/ui/tono';

/** Tono del chip de un tipo de referencia: `RN` acento, `VAL` peligro y el resto neutro. */
export function tonoDeTipo(tipo: string): Tono {
  switch (tipo) {
    case 'RN':
      return 'acento';
    case 'VAL':
      return 'peligro';
    default:
      return 'neutro';
  }
}

/** Chip de un tipo de referencia (`P-03`, `VAL`…) sin interacción: ni botón ni enlace, para usarlo dentro de un enlace. */
@Component({
  selector: 'mlt-chip-tipo',
  imports: [Chip],
  templateUrl: './chip-tipo.html',
})
export class ChipTipo {
  /** Tipo de referencia: R, VAL, RN, RES, CC, RUI, CU, ESC, P, S o Q. */
  readonly tipo = input.required<string>();

  protected readonly tono = computed(() => tonoDeTipo(this.tipo()));
  protected readonly nombreTipo = computed(() => NOMBRES_TIPO[this.tipo()] ?? this.tipo());
}
