import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatListItem, MatNavList } from '@angular/material/list';

/** Una opción del menú, con las que cuelgan de ella. */
export interface OpcionMenu {
  /** No se repite en todo el árbol. */
  readonly id: string;
  readonly nombre: string;
  readonly hijas?: readonly OpcionMenu[];
}

/** El menú de la izquierda: un árbol de opciones, siempre desplegado, con la elegida marcada. */
@Component({
  selector: 'hc-menu-lateral',
  imports: [NgTemplateOutlet, MatNavList, MatListItem],
  templateUrl: './menu-lateral.html',
  styleUrl: './menu-lateral.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuLateral {
  readonly opciones = input.required<readonly OpcionMenu[]>();
  /** El `id` de la opción marcada. */
  readonly elegida = input.required<string>();
  /** Se ha pulsado la opción con este `id`. Quien lo usa decide si pasa a ser la elegida. */
  readonly pulsada = output<string>();
}
