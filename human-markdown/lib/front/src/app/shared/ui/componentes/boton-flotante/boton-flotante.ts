import { booleanAttribute, Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

/** Botón circular con icono (o contenido proyectado), en línea o fijo en la esquina inferior derecha. */
@Component({
  selector: 'mlt-boton-flotante',
  imports: [MatIcon],
  templateUrl: './boton-flotante.html',
  styleUrl: './boton-flotante.scss',
})
export class BotonFlotante {
  /** `aria-label` y tooltip. */
  readonly etiqueta = input.required<string>();
  /** Nombre del icono de Material Symbols; sin él se pinta el contenido proyectado. */
  readonly icono = input<string>();
  readonly posicion = input<'en-linea' | 'fija'>('en-linea');
  readonly tamano = input<'normal' | 'pequeno'>('normal');
  readonly activo = input(false, { transform: booleanAttribute });
  readonly deshabilitado = input(false, { transform: booleanAttribute });
  readonly ask = input<string>();
}
