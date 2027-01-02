import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

import type { Grafo, IdEstado } from '../../../../../../../grafo/index.ts';
import { Check } from '../../../../shared/ui/componentes/check/check';
import { Panel } from '../../../../shared/ui/componentes/panel/panel';
import { BORDE } from '../visor/borde-estado';
import { filasDeEstado } from './filas-de-estado';

/** El lado de la muestra, en píxeles. */
const LADO = 16;
/** Lo que se ve del fondo del mapa alrededor: sin él, el borde, que es claro, se perdería en el panel. */
const MARCO = 1;

/** Qué estados se ven, con el color y el borde que tienen en el mapa y cuántas piezas hay de cada uno. */
@Component({
  selector: 'hc-panel-estado',
  imports: [Check, Panel],
  templateUrl: './panel-estado.html',
  styleUrl: './panel-estado.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelEstado {
  /** El que se enseña, entero: los números no bajan al filtrar. */
  readonly grafo = input.required<Grafo>();
  /** Los marcados. */
  readonly estados = model.required<readonly IdEstado[]>();

  protected readonly lado = LADO;
  protected readonly filas = computed(() =>
    filasDeEstado(this.grafo()).map((fila) => {
      const { grosor, trazos } = BORDE[fila.id];
      const dentro = (margen: number) => ({ margen, lado: LADO - 2 * margen });
      return { ...fila, grosor, trazos, relleno: dentro(MARCO), borde: dentro(MARCO + grosor / 2) };
    }),
  );

  protected cambiar(id: IdEstado, marcado: boolean): void {
    const otros = this.estados().filter((estado) => estado !== id);
    this.estados.set(marcado ? [...otros, id] : otros);
  }
}
