import { booleanAttribute, Component, computed, input } from '@angular/core';

import { Tono } from '../../tono';

/** Punto de color de estado; es decorativo salvo que tenga `titulo`. */
@Component({
  selector: 'mlt-punto',
  templateUrl: './punto.html',
  styleUrl: './punto.scss',
})
export class Punto {
  readonly tono = input<Tono>('neutro');
  readonly tamano = input<'normal' | 'pequeno'>('normal');
  readonly halo = input(false, { transform: booleanAttribute });
  readonly forma = input<'circulo' | 'cuadrado'>('circulo');
  readonly titulo = input<string>();

  protected readonly clases = computed(() => ({
    'c-punto': true,
    [`c-punto--${this.tono()}`]: true,
    'c-punto--pequeno': this.tamano() === 'pequeno',
    'c-punto--halo': this.halo(),
    'c-punto--cuadrado': this.forma() === 'cuadrado',
  }));
}
