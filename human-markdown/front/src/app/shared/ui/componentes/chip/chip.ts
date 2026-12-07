import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { Params, RouterLink } from '@angular/router';

import { Tono } from '../../tono';

/** Etiqueta pequeña con tono; es un enlace con `enlace`, un botón con `pulsable` y un texto en los demás casos. */
@Component({
  selector: 'mlt-chip',
  imports: [NgTemplateOutlet, RouterLink, MatIcon],
  templateUrl: './chip.html',
  styleUrls: ['./chip.scss', './chip-complemento.scss'],
})
export class Chip {
  readonly tono = input<Tono>('neutro');
  readonly mono = input(false, { transform: booleanAttribute });
  readonly forma = input<'rectangulo' | 'pildora'>('rectangulo');
  readonly tamano = input<'normal' | 'pequeno' | 'grande'>('normal');
  /** Para usarlo sobre un fondo oscuro o activo. */
  readonly invertido = input(false, { transform: booleanAttribute });
  /** Fondo blanco con el borde en el color fuerte del tono (p. ej. el estado de un diagrama). */
  readonly contorno = input(false, { transform: booleanAttribute });
  readonly tachado = input(false, { transform: booleanAttribute });
  /** Nombre del icono que va al final (p. ej. `arrow_forward`). */
  readonly iconoFinal = input<string>();
  readonly titulo = input<string>();
  readonly enlace = input<string | unknown[]>();
  /** Parámetros de consulta del enlace (`?entidad=Cuenta`); sin `enlace` no se usan. */
  readonly parametros = input<Params>();
  readonly pulsable = input(false, { transform: booleanAttribute });
  readonly ask = input<string>();

  protected readonly clases = computed(() => ({
    'c-chip': true,
    [`c-chip--${this.tono()}`]: true,
    'c-chip--mono': this.mono(),
    'c-chip--pildora': this.forma() === 'pildora',
    'c-chip--pequeno': this.tamano() === 'pequeno',
    'c-chip--grande': this.tamano() === 'grande',
    'c-chip--contorno': this.contorno(),
    'c-chip--invertido': this.invertido(),
    'c-chip--tachado': this.tachado(),
  }));
}
