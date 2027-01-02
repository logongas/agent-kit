import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { CodigoColoreado } from './colorear';

/** El navegador decide de cada bloque si lo pinta. Línea a línea, decidirlo cuesta más que lo que ahorra. */
const LINEAS_POR_BLOQUE = 50;

/** El texto de un fichero, coloreado y con sus números de línea. Las líneas largas se parten. */
@Component({
  selector: 'hc-codigo',
  templateUrl: './codigo.html',
  styleUrl: './codigo.scss',
  host: { '[style.--codigo-cifras]': 'cifras()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Codigo {
  readonly codigo = input.required<CodigoColoreado>();

  /** Las líneas, de cincuenta en cincuenta. */
  protected readonly bloques = computed(() => {
    const { lineas } = this.codigo();
    return Array.from({ length: Math.ceil(lineas.length / LINEAS_POR_BLOQUE) }, (_, i) => ({
      desde: i * LINEAS_POR_BLOQUE + 1,
      lineas: lineas.slice(i * LINEAS_POR_BLOQUE, (i + 1) * LINEAS_POR_BLOQUE),
    }));
  });

  /** Lo que ocupa el número más largo, en letras. */
  protected readonly cifras = computed(() => String(this.codigo().lineas.length).length);
}
