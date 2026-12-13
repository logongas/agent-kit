import { booleanAttribute, Component, computed, input, output } from '@angular/core';

export type EstadoCheck = 'no' | 'ok' | 'cambio';

/** Check pequeño de tres estados (sin marcar, ok, ha cambiado) que avisa al pulsarlo. */
@Component({
  selector: 'mlt-check',
  templateUrl: './check.html',
  styleUrl: './check.scss',
})
export class Check {
  readonly estado = input<EstadoCheck>('no');
  /** Tooltip y `aria-label`. */
  readonly titulo = input<string>();
  readonly deshabilitado = input(false, { transform: booleanAttribute });
  /** Lo marca el sistema, no se puede pulsar. */
  readonly automatico = input(false, { transform: booleanAttribute });
  readonly ask = input<string>();

  /** Se emite al pulsar (no si está deshabilitado o es automático); no hace `preventDefault` ni `stopPropagation`. */
  readonly alternado = output<MouseEvent>();

  protected readonly ariaChecked = computed(() => {
    switch (this.estado()) {
      case 'ok':
        return 'true';
      case 'cambio':
        return 'mixed';
      default:
        return 'false';
    }
  });

  protected pulsar(evento: MouseEvent) {
    if (this.deshabilitado() || this.automatico()) {
      return;
    }
    this.alternado.emit(evento);
  }
}
