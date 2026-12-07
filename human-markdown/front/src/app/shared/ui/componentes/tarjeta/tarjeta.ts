import { booleanAttribute, Component, ElementRef, inject, input, model } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';

import { Tono } from '../../tono';

/** Tarjeta con título e icono opcionales, que puede plegarse, llevar un borde de color o ser pulsable. */
@Component({
  selector: 'mlt-tarjeta',
  imports: [MatCard, MatCardContent, MatIcon],
  templateUrl: './tarjeta.html',
  styleUrls: ['./tarjeta.scss', './tarjeta-cabecera.scss'],
  host: {
    '[attr.role]': 'pulsable() ? "button" : null',
    '[attr.tabindex]': 'pulsable() ? 0 : null',
    '[attr.data-ask]': 'ask() ?? null',
    '(keydown.enter)': 'alPulsarEnter($event)',
  },
})
export class Tarjeta {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly titulo = input<string>();
  /** Nombre del icono de Material Symbols. */
  readonly icono = input<string>();
  readonly plegable = input(false, { transform: booleanAttribute });
  readonly borde = input<'ninguno' | 'izquierdo' | 'superior'>('ninguno');
  /** Color del borde. */
  readonly tono = input<Tono>('neutro');
  /** Borde discontinuo (por ejemplo, una operación «no permitida»). */
  readonly discontinua = input(false, { transform: booleanAttribute });
  /** Tarjeta clicable: quien la usa escucha el `(click)`. */
  readonly pulsable = input(false, { transform: booleanAttribute });
  readonly ask = input<string>();
  /** Estado de plegado; solo tiene efecto si la tarjeta es `plegable`. */
  readonly plegada = model(false);

  protected alternar() {
    this.plegada.update((plegada) => !plegada);
  }

  protected alPulsarEnter(evento: Event) {
    if (this.pulsable() && evento.target === this.elemento.nativeElement) {
      evento.preventDefault();
      this.elemento.nativeElement.click();
    }
  }
}
