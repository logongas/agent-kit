import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';

export interface OpcionRadio<T extends string = string> {
  /** No se repite en el grupo. */
  readonly valor: T;
  readonly nombre: string;
  readonly apagada?: boolean;
  /** Una aclaración corta, a la derecha. */
  readonly nota?: string;
}

let creados = 0;

/** Unas opciones de las que se elige una. */
@Component({
  selector: 'hc-grupo-radios',
  imports: [MatRadioButton, MatRadioGroup],
  templateUrl: './grupo-radios.html',
  styleUrl: './grupo-radios.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GrupoRadios<T extends string = string> {
  /** Qué se elige. No se ve: es para el lector de pantalla. */
  readonly nombre = input.required<string>();
  readonly opciones = input.required<readonly OpcionRadio<T>[]>();
  /** El `valor` de la elegida. */
  readonly elegido = model.required<T>();
  /** Una junto a otra, en lugar de una debajo de otra. */
  readonly enFila = input(false);

  protected readonly idNota = `hc-grupo-radios-nota-${++creados}`;
}
