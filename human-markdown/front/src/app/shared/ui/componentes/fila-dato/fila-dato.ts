import { booleanAttribute, Component, computed, input } from '@angular/core';

/** Fila con una etiqueta y su valor (contenido proyectado) en rejilla, con una ranura `[extra]` al final. */
@Component({
  selector: 'mlt-fila-dato',
  templateUrl: './fila-dato.html',
  styleUrl: './fila-dato.scss',
})
export class FilaDato {
  readonly etiqueta = input.required<string>();
  readonly anchoEtiqueta = input<'estrecho' | 'normal' | 'ancho'>('normal');
  readonly mono = input(false, { transform: booleanAttribute });

  protected readonly clases = computed(() => ({
    'c-fila-dato': true,
    [`c-fila-dato--${this.anchoEtiqueta()}`]: true,
    'c-fila-dato--mono': this.mono(),
  }));
}
