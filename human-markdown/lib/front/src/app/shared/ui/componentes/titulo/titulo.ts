import { Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

const MAX_ASK = 60;

/** Recorta un texto a 60 caracteres, con «…» al final si se pasa. */
function resumir(texto: string): string {
  return texto.length > MAX_ASK ? texto.slice(0, MAX_ASK - 1) + '…' : texto;
}

/** Título de página (h1) o de sección (h2) con icono, descripción y subtítulo proyectado. */
@Component({
  selector: 'mlt-titulo',
  imports: [MatIcon],
  templateUrl: './titulo.html',
  styleUrl: './titulo.scss',
  host: { '[attr.data-ask]': 'askEfectivo() || null' },
})
export class Titulo {
  readonly titulo = input.required<string>();
  readonly nivel = input<1 | 2>(2);
  /** Nombre del icono de Material Symbols. */
  readonly icono = input<string>();
  /** Texto plano del subtítulo; con contenido proyectado se añade detrás. */
  readonly descripcion = input<string>();
  /** Sustituye al `data-ask` automático (`título «…»`); `''` lo quita. */
  readonly ask = input<string>();

  protected readonly askEfectivo = computed(() => this.ask() ?? `título «${resumir(this.titulo())}»`);
}
