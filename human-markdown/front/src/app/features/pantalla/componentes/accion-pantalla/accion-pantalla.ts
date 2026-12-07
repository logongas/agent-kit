import { Component, computed, input } from '@angular/core';

import { Especificacion } from '../../../../core/spec/modelo';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { OperacionFicha } from '../../../entidad/componentes/operacion/operacion';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ReglaFila } from '../../../regla/componentes/regla-fila/regla-fila';
import { Alternativa } from '../alternativa/alternativa';

/** Lo que un caso de uso hace en una pantalla: un paso, su operación, sus reglas y sus alternativas. */
export type AccionEnPantalla = ReturnType<Especificacion['accionesEnPantalla']>[number];

/** Un paso de un caso de uso que ocurre en una pantalla, con la operación que lanza, sus reglas y sus alternativas. */
@Component({
  selector: 'mlt-accion-pantalla',
  imports: [Alternativa, OperacionFicha, ReglaFila, Ref, Tarjeta, TextoEnlazado],
  templateUrl: './accion-pantalla.html',
  styleUrl: './accion-pantalla.scss',
})
export class AccionPantalla {
  readonly accion = input.required<AccionEnPantalla>();
  /** Id de la pantalla desde la que se ve. */
  readonly pantalla = input.required<string>();

  /** El texto del paso sin el ` -> P-nn` que dice a qué pantalla lleva. */
  protected readonly texto = computed(() => this.accion().paso.text.replace(/\s*->\s*P-\d{2}/, ''));
  protected readonly ask = computed(() => `acción «${this.texto()}» (paso ${this.accion().paso.n} de ${this.accion().caso.id})`);
}
