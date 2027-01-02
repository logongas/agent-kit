import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';

import type { Grafo, Id } from '../../../../../../../grafo/index.ts';
import {
  ArbolChecks,
  type CambioArbol,
} from '../../../../shared/ui/componentes/arbol-checks/arbol-checks';
import { Panel } from '../../../../shared/ui/componentes/panel/panel';
import { arbolDeCarpetas } from './arbol-de-carpetas';

/** Qué carpetas no salen nunca, en ninguna vista. */
@Component({
  selector: 'hc-panel-carpetas',
  imports: [ArbolChecks, Panel],
  templateUrl: './panel-carpetas.html',
  styleUrl: './panel-carpetas.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelCarpetas {
  readonly grafo = input.required<Grafo>();
  /** Las marcadas, sin las de dentro. */
  readonly ocultas = input.required<readonly Id[]>();
  readonly cambio = output<CambioArbol>();

  protected readonly carpetas = computed(() => arbolDeCarpetas(this.grafo()));
  /** Al abrir se ven las de arriba y sus hijas. */
  protected readonly desplegadas = linkedSignal<readonly Id[]>(() =>
    this.carpetas().map(({ id }) => id),
  );

  private readonly arbol = viewChild.required(ArbolChecks);

  /** Despliega lo que haga falta para que se vea esa carpeta. */
  desplegarHasta(id: Id): void {
    this.arbol().desplegarHasta(id);
  }
}
