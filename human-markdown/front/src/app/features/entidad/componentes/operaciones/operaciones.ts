import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, Component, contentChild, forwardRef, input, TemplateRef } from '@angular/core';

import { Operacion } from '../../../../core/spec/modelo';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { OperacionFicha } from '../operacion/operacion';

/**
 * Las operaciones, completas y una debajo de otra. Sin título; vacía no pinta nada.
 * Con `conDonde` cada operación dice de qué entidad es. Si lleva dentro un `<ng-template let-operacion>`,
 * lo pinta encima de cada operación.
 */
@Component({
  selector: 'mlt-operaciones',
  imports: [NgTemplateOutlet, forwardRef(() => OperacionFicha)],
  templateUrl: './operaciones.html',
  styleUrl: './operaciones.scss',
})
export class Operaciones extends Artefactos<Operacion> {
  /** El `data-ask` del bloque de cada elemento (lo que se pinta encima y la operación). */
  readonly askElemento = input<(operacion: Operacion) => string | null | undefined>();
  /** Las operaciones no ponen su `id` (salen en un sitio donde ya hay otro con ese id). */
  readonly sinId = input(false, { transform: booleanAttribute });

  /** Lo que se pinta encima de cada operación, que recibe como `$implicit`. */
  protected readonly plantilla = contentChild(TemplateRef);

  protected askDe(operacion: Operacion): string | null {
    return this.askElemento()?.(operacion) ?? null;
  }
}
