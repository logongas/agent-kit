import { Component, computed, forwardRef, ElementRef, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';

import { rutaDeReferencia } from '../../../../core/spec/enlaces';
import { NOMBRES_TIPO, tipoRef } from '../../../../core/spec/referencias';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Popover } from '../../../../shared/ui/componentes/popover/popover';
import { tonoDeTipo } from '../chip-tipo/chip-tipo';
import { RefPopover } from '../ref-popover/ref-popover';

/** Datos de una referencia pulsada: su id, el elemento pulsado y si fue un doble clic. */
export interface RefPulsada {
  id: string;
  elemento: HTMLElement;
  doble: boolean;
}

/** Referencia a un elemento de la spec (`R-01`, `VAL-04`…) como chip pulsable: un clic abre su ficha y un doble clic va al artefacto. */
@Component({
  selector: 'mlt-ref',
  imports: [Chip, Popover, forwardRef(() => RefPopover)],
  templateUrl: './ref.html',
})
export class Ref {
  private readonly router = inject(Router);

  readonly id = input.required<string>();
  /** Se emite al pulsar; `doble` es `true` con doble clic («ir a») y `false` con un clic. */
  readonly pulsada = output<RefPulsada>();

  /** Elemento al que se ancla el popover (el host `mlt-ref`). */
  protected readonly ancla: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly abierta = signal(false);

  protected readonly tipo = computed(() => tipoRef(this.id()));
  protected readonly nombreTipo = computed(() => NOMBRES_TIPO[this.tipo()] ?? this.tipo());
  protected readonly tono = computed(() => tonoDeTipo(this.tipo()));

  protected pulsar(evento: Event): void {
    evento.preventDefault();
    evento.stopPropagation();
    const doble = (evento as MouseEvent).detail === 2;
    this.pulsada.emit({
      id: this.id(),
      elemento: evento.currentTarget as HTMLElement,
      doble,
    });
    if (doble) {
      const ruta = rutaDeReferencia(this.id());
      if (ruta) void this.router.navigate(ruta);
      this.abierta.set(false);
    } else {
      this.abierta.update((v) => !v);
    }
  }
}
