import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface OpcionConmutador<T extends string = string> {
  /** No se repite. */
  readonly valor: T;
  readonly nombre: string;
}

/** Un botón partido en opciones, de las que siempre hay una puesta. */
@Component({
  selector: 'hc-conmutador',
  templateUrl: './conmutador.html',
  styleUrl: './conmutador.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Conmutador<T extends string = string> {
  /** Qué se elige. No se ve: es para el lector de pantalla. */
  readonly nombre = input.required<string>();
  readonly opciones = input.required<readonly OpcionConmutador<T>[]>();
  /** El `valor` de la puesta. */
  readonly elegida = model.required<T>();
}
