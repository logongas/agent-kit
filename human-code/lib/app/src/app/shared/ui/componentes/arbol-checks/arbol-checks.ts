import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatTree, MatTreeNode, MatTreeNodeDef, MatTreeNodeToggle } from '@angular/material/tree';

import { Check } from '../check/check';
import { type Fila, filasDe, type NodoArbol, porEncimaDe } from './filas';

/** Se ha marcado o desmarcado el nodo con este `id`. */
export interface CambioArbol {
  readonly id: string;
  readonly marcado: boolean;
}

/**
 * Un árbol que se abre y se cierra, con un check en cada nodo. Lo que está dentro de uno marcado sale marcado y apagado,
 * pero no entra en la lista. No la cambia él: avisa, y quien lo usa decide.
 *
 * Con el teclado es una sola parada del tabulador: se recorre con las flechas, y Espacio o Intro marcan.
 */
@Component({
  selector: 'hc-arbol-checks',
  imports: [Check, MatIcon, MatTree, MatTreeNode, MatTreeNodeDef, MatTreeNodeToggle],
  templateUrl: './arbol-checks.html',
  styleUrl: './arbol-checks.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArbolChecks {
  /** Qué hay en el árbol. No se ve: es para el lector de pantalla. */
  readonly nombre = input.required<string>();
  readonly nodos = input.required<readonly NodoArbol[]>();
  /** Los `id` de los marcados. Los que no están en el árbol no cuentan. */
  readonly marcados = input.required<readonly string[]>();
  /** Los `id` de los desplegados. Lo que se ponga al principio es lo que sale desplegado al abrir. */
  readonly desplegados = model<readonly string[]>([]);
  readonly cambio = output<CambioArbol>();

  // mat-tree lleva solo los `id`, y lo demás se mira en `filas`: así nunca pinta los datos de una lista anterior
  private readonly filas = computed(() => filasDe(this.nodos(), this.marcados()));
  protected readonly raices = computed(() => this.nodos().map(({ id }) => id));
  protected readonly hijasDe = (id: string): string[] => [...this.fila(id).hijas];

  private readonly arbol = viewChild.required<MatTree<string>>(MatTree);

  constructor() {
    // mat-tree guarda por su cuenta qué está desplegado, y solo se le puede decir cuando ya está pintado
    afterRenderEffect(() => {
      const arbol = this.arbol();
      const desplegados = new Set(this.desplegados());
      for (const id of this.filas().keys()) {
        if (desplegados.has(id) === arbol.isExpanded(id)) continue;
        if (desplegados.has(id)) arbol.expand(id);
        else arbol.collapse(id);
      }
    });
  }

  /** Despliega lo que haga falta para que se vea ese nodo. Lo que ya estaba desplegado se queda así. */
  desplegarHasta(id: string): void {
    const faltan = porEncimaDe(this.filas(), id);
    this.desplegados.update((antes) => [...new Set([...antes, ...faltan])]);
  }

  protected fila(id: string): Fila {
    const fila = this.filas().get(id);
    if (!fila) throw new Error(`No hay ningún nodo «${id}»`);
    return fila;
  }

  protected alDesplegar(id: string, desplegado: boolean): void {
    if (this.desplegados().includes(id) === desplegado) return;
    this.desplegados.update((antes) =>
      desplegado ? [...antes, id] : antes.filter((otro) => otro !== id),
    );
  }

  /** Espacio o Intro. Las flechas también pasan por lo que está dentro de uno marcado, que no se puede cambiar. */
  protected alternar(id: string): void {
    const { marcado, dentroDeMarcado } = this.fila(id);
    if (!dentroDeMarcado) this.cambio.emit({ id, marcado: !marcado });
  }

  /** Al pulsar un check o una flecha, el foco pasa a su nodo: es donde `mat-tree` atiende al teclado. */
  protected enfocarNodo(evento: FocusEvent): void {
    const nodo = evento.currentTarget as HTMLElement;
    if (evento.target !== nodo) nodo.focus({ preventScroll: true });
  }
}
