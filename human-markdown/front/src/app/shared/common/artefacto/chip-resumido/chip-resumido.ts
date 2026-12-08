import { booleanAttribute, Component, computed, input } from '@angular/core';
import { Params } from '@angular/router';

import { Chip } from '../../../ui/componentes/chip/chip';
import { Tono } from '../../../ui/tono';

/** El chip del estilo `resumido`: «código · texto» con una flecha, que lleva al artefacto. Solo lo dibuja: qué poner lo decide cada tipo. */
@Component({
  selector: 'mlt-chip-resumido',
  imports: [Chip],
  templateUrl: './chip-resumido.html',
  styleUrl: './chip-resumido.scss',
  host: { class: 'c-chip-resumido', '[class.c-chip-resumido--recortado]': 'recortar()' },
})
export class ChipResumido {
  /** El código (`R-01`), en monoespaciada y delante del texto. */
  readonly codigo = input<string>();
  readonly texto = input.required<string>();
  /** Recorta `texto` con puntos suspensivos. */
  readonly recortar = input(false, { transform: booleanAttribute });
  /** A dónde lleva; admite el `null` de las funciones de `core/spec/enlaces` y entonces no es un enlace. */
  readonly enlace = input<string | unknown[] | null>();
  readonly parametros = input<Params>();
  readonly tono = input<Tono>('neutro');
  /** El `title`; si no se da y se recorta, es el texto entero. */
  readonly titulo = input<string>();
  readonly ask = input<string>();

  protected readonly tituloVisible = computed(
    () => this.titulo() ?? (this.recortar() ? this.texto() : undefined),
  );
}
