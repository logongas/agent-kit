import { Component, computed, forwardRef, input } from '@angular/core';

import { Componente } from '../../../../core/spec/modelo';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';

/** Alto en px de una unidad de `alto` de un componente del boceto. */
const ALTO_UNIDAD = 22;

/** Un componente del boceto de una pantalla (botón, campo, tabla…), dibujado según su tipo. */
@Component({
  selector: 'mlt-wireframe-componente',
  imports: [forwardRef(() => TextoEnlazado)],
  templateUrl: './wireframe-componente.html',
  styleUrls: ['./wireframe-componente.scss', './wireframe-componente-datos.scss', './wireframe-componente-cola.scss'],
})
export class WireframeComponente {
  readonly componente = input.required<Componente>();
  /** `"<fila>.<columna>.<índice>"`: va a `data-wf`. */
  readonly id = input.required<string>();

  protected readonly tipo = computed(() => this.componente().tipo);
  protected readonly textos = computed(() => this.componente().textos);
  protected readonly activa = computed(() => this.componente().activa ?? 0);
  protected readonly destino = computed(() => this.componente().destino ?? null);
  /** Alto mínimo en px (las tablas crecen por sus filas y no lo llevan). */
  protected readonly altoMinimo = computed(() => {
    const c = this.componente();
    return c.alto && c.tipo !== 'tabla' ? c.alto * ALTO_UNIDAD : null;
  });
  /** Una entrada por fila de la tabla (al menos 3). */
  protected readonly filasTabla = computed(() =>
    Array.from({ length: Math.max(3, this.componente().alto || 3) }, (_, i) => i),
  );
  /** Textos de la cola en orden inverso: el primero (el que se atiende) queda el último. */
  protected readonly sobres = computed(() => [...this.textos()].reverse());
  protected readonly textosLista = computed(() => (this.textos().length ? this.textos() : ['', '', '']));

  /** Ancho (%) de la barra de una celda de la tabla; determinista. */
  protected anchoBarra(fila: number, columna: number): number {
    return 40 + ((fila * 17 + columna * 23) % 50);
  }
}
