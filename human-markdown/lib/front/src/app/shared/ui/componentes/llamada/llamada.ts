import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, Component, computed, input } from '@angular/core';

import { Tono } from '../../tono';

/** Bloque con borde de color y fondo suave, con un prefijo y comillas opcionales. */
@Component({
  selector: 'mlt-llamada',
  imports: [NgTemplateOutlet],
  templateUrl: './llamada.html',
  styleUrl: './llamada.scss',
})
export class Llamada {
  readonly tono = input<Tono>('neutro');
  /** Rodea el contenido de comillas «». */
  readonly cita = input(false, { transform: booleanAttribute });
  /** Texto que va delante, como «Si no:» o «p. ej.». */
  readonly prefijo = input<string>();
  readonly mono = input(false, { transform: booleanAttribute });
  readonly discontinua = input(false, { transform: booleanAttribute });

  protected readonly clases = computed(() => ({
    'c-llamada': true,
    [`c-llamada--${this.tono()}`]: true,
    'c-llamada--cita': this.cita(),
    'c-llamada--mono': this.mono(),
    'c-llamada--discontinua': this.discontinua(),
  }));
}
