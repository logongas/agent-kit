import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { VistaPartida } from '../../layout/vista-partida/vista-partida';

/** Un elemento de la lista de una vista partida; está activo si su clave es la selección del padre. */
@Component({
  selector: 'mlt-vista-partida-item',
  imports: [RouterLink],
  templateUrl: './vista-partida-item.html',
  styleUrl: './vista-partida-item.scss',
})
export class VistaPartidaItem {
  private readonly padre = inject(VistaPartida);

  readonly clave = input.required<string>();
  readonly titulo = input.required<string>();
  readonly sub = input<string>();
  /** Destino del enlace, tal como lo recibe `routerLink`. */
  readonly enlace = input.required<string | unknown[]>();
  readonly ask = input<string>();

  protected readonly activo = computed(() => this.padre.seleccion() === this.clave());
}
