import { Component, computed, input } from '@angular/core';

import { colorProgreso } from '../../progreso-color';

/** Rueda de progreso: el arco avanza de rojo a verde según lo hecho y el centro dice lo que falta (o ✓). */
@Component({
  selector: 'mlt-progreso-rueda',
  templateUrl: './progreso-rueda.html',
  styleUrl: './progreso-rueda.scss',
})
export class ProgresoRueda {
  readonly valor = input.required<number>();
  readonly total = input.required<number>();
  readonly tamano = input<'normal' | 'grande'>('normal');
  readonly titulo = input<string>();

  /** Circunferencia del círculo (radio 40 sobre un viewBox de 100). */
  protected readonly longitud = 2 * Math.PI * 40;
  protected readonly color = computed(() => colorProgreso(this.valor(), this.total()));
  protected readonly falta = computed(() => Math.max(this.total() - this.valor(), 0));
  protected readonly completa = computed(() => this.total() > 0 && this.falta() === 0);
  protected readonly centro = computed(() => (this.completa() ? '✓' : String(this.falta())));
  protected readonly arco = computed(() => {
    const total = this.total();
    const hecho = total > 0 ? Math.min(Math.max(this.valor() / total, 0), 1) : 0;
    return `${this.longitud * hecho} ${this.longitud}`;
  });
  protected readonly etiqueta = computed(
    () => this.titulo() ?? (this.completa() ? `las ${this.total()} revisadas` : `faltan ${this.falta()} de ${this.total()}`),
  );
}
