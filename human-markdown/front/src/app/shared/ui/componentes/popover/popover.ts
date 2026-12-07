import { CdkConnectedOverlay, ConnectedPosition, Overlay } from '@angular/cdk/overlay';
import { Component, computed, inject, input, model } from '@angular/core';

const ABAJO: ConnectedPosition = { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top' };
const ARRIBA: ConnectedPosition = { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom' };

/** Panel flotante anclado a un elemento; se cierra con Escape, clic fuera o scroll, y proyecta lo que lleve dentro. */
@Component({
  selector: 'mlt-popover',
  imports: [CdkConnectedOverlay],
  templateUrl: './popover.html',
  styleUrl: './popover.scss',
})
export class Popover {
  private readonly overlay = inject(Overlay);

  readonly ancla = input.required<HTMLElement | null>();
  readonly posicion = input<'abajo' | 'arriba'>('abajo');
  /** Nombre accesible del panel (`aria-label`). */
  readonly titulo = input<string>();
  readonly abierto = model(false);

  protected readonly posiciones = computed<ConnectedPosition[]>(() =>
    this.posicion() === 'arriba' ? [ARRIBA, ABAJO] : [ABAJO, ARRIBA],
  );
  protected readonly alHacerScroll = this.overlay.scrollStrategies.close();

  protected cerrar() {
    this.abierto.set(false);
  }

  protected alPulsarFuera(evento: MouseEvent) {
    const ancla = this.ancla();
    if (ancla && evento.target instanceof Node && ancla.contains(evento.target)) {
      return;
    }
    this.cerrar();
  }

  protected alPulsarTecla(evento: KeyboardEvent) {
    if (evento.key === 'Escape') {
      evento.preventDefault();
      this.cerrar();
    }
  }
}
