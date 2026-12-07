import { booleanAttribute, Component, computed, input } from '@angular/core';

import { Tono } from '../../tono';

/** Píldora (o círculo) con un número o una fracción, como «3/12». */
@Component({
  selector: 'mlt-contador',
  templateUrl: './contador.html',
  styleUrl: './contador.scss',
})
export class Contador {
  readonly valor = input.required<string | number>();
  readonly tono = input<Tono>('neutro');
  readonly forma = input<'pildora' | 'circulo'>('pildora');
  /** Para usarlo sobre un fondo oscuro o activo. */
  readonly invertido = input(false, { transform: booleanAttribute });
  readonly titulo = input<string>();

  protected readonly clases = computed(() => ({
    'c-contador': true,
    [`c-contador--${this.tono()}`]: true,
    'c-contador--circulo': this.forma() === 'circulo',
    'c-contador--invertido': this.invertido(),
  }));
}
