import { Component, computed, input } from '@angular/core';

import { Paso } from '../../../../core/spec/modelo';
import { Contador } from '../../../../shared/ui/componentes/contador/contador';
import { Llamada } from '../../../../shared/ui/componentes/llamada/llamada';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { partesDeAlternativa } from './alternativa-partes';

/** Un paso alternativo de un caso de uso visto desde una pantalla: cuándo, qué pasa, a dónde lleva y qué mensajes enseña. */
@Component({
  selector: 'mlt-alternativa',
  imports: [Contador, Llamada, Ref, TextoEnlazado],
  templateUrl: './alternativa.html',
  styleUrl: './alternativa.scss',
})
export class Alternativa {
  readonly paso = input.required<Paso>();
  /** Id de la pantalla desde la que se ve; si la alternativa vuelve a ella, no se enseña el destino. */
  readonly pantalla = input.required<string>();
  /** Id del caso de uso al que pertenece el paso. */
  readonly caso = input.required<string>();

  protected readonly partes = computed(() => partesDeAlternativa(this.paso().text, this.pantalla()));
  protected readonly ask = computed(() => `alternativa ${this.paso().n} de ${this.caso()}`);
}
