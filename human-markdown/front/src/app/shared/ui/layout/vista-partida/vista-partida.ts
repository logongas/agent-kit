import { Component, input } from '@angular/core';

/** Lista de items a la izquierda y panel a la derecha; la selección (el item activo) viene de la ruta. */
@Component({
  selector: 'mlt-vista-partida',
  templateUrl: './vista-partida.html',
  styleUrls: ['./vista-partida.scss', './vista-partida-lista.scss'],
  host: { class: 'l-vista-partida' },
})
export class VistaPartida {
  /** Clave del item activo. */
  readonly seleccion = input<string | null>(null);
  readonly ask = input<string>();
}
