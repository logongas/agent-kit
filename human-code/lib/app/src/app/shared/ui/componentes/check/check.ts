import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { MatCheckbox } from '@angular/material/checkbox';

let creados = 0;

/** Un check con su etiqueta. Entre los dos cabe una muestra de color: lo que se le ponga dentro con el atributo `muestra`. */
@Component({
  selector: 'hc-check',
  imports: [MatCheckbox],
  templateUrl: './check.html',
  styleUrl: './check.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Check {
  readonly etiqueta = input.required<string>();
  readonly marcado = model(false);
  readonly apagado = input(false);
  readonly tachado = input(false);
  /** A la derecha del todo. */
  readonly numero = input<number | null>(null);
  /** Una aclaración corta, a la derecha. */
  readonly nota = input<string | null>(null);
  /** `false` si el teclado lo lleva quien lo usa: entonces el tabulador no para aquí. */
  readonly tabulable = input(true);

  /** El número y la nota no son parte del nombre del check, pero un lector de pantalla los lee con él. */
  protected readonly idDetalle = `hc-check-detalle-${++creados}`;
  protected readonly conDetalle = computed(() => this.numero() !== null || this.nota() !== null);
}
