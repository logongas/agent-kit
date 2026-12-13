import { NgTemplateOutlet } from '@angular/common';
import { Component, booleanAttribute, computed, contentChildren, input, output } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { Columna } from '../columna/columna';

/** Tabla genérica en una tarjeta cuyas columnas se declaran con `mlt-columna`. */
@Component({
  selector: 'mlt-tabla',
  imports: [NgTemplateOutlet, MatCard, MatCardContent, MatTableModule],
  templateUrl: './tabla.html',
  styleUrl: './tabla.scss',
})
export class Tabla<T = unknown> {
  readonly datos = input.required<readonly T[]>();
  readonly conTarjeta = input(true, { transform: booleanAttribute });
  readonly pulsable = input(false, { transform: booleanAttribute });
  /**
   * Devuelve lo que identifica a una fila: al cambiar `datos`, la fila con la misma clave se conserva (con lo que se haya
   * escrito en sus celdas) aunque llegue otro objeto. Sin ella, cada objeto es una fila.
   */
  readonly claveFila = input<(fila: T) => unknown>();
  /** Devuelve una clase para las filas especiales (por ejemplo, la de una relación). */
  readonly claseFila = input<(fila: T) => string | null>();
  /** Devuelve el `data-ask` de una fila (el artefacto para el robot) o `null`/`undefined` si no lleva. */
  readonly askFila = input<(fila: T) => string | null | undefined>();
  /** Devuelve el `id` de una fila (el objetivo del flash) o `null`/`undefined` si no lleva. */
  readonly idFila = input<(fila: T) => string | null | undefined>();
  readonly filaPulsada = output<T>();

  protected readonly columnas = contentChildren(Columna);
  protected readonly campos = computed(() => this.columnas().map((columna) => columna.campo()));

  protected readonly seguirFila = (_indice: number, fila: T): unknown => this.claveFila()?.(fila) ?? fila;

  protected valor(fila: T, campo: string): unknown {
    return typeof fila === 'object' && fila !== null ? (fila as Record<string, unknown>)[campo] : undefined;
  }

  protected claseDe(fila: T): string | null {
    return this.claseFila()?.(fila) ?? null;
  }

  protected askDe(fila: T): string | null {
    return this.askFila()?.(fila) ?? null;
  }

  protected idDe(fila: T): string | null {
    return this.idFila()?.(fila) ?? null;
  }

  protected pulsar(fila: T): void {
    if (this.pulsable()) {
      this.filaPulsada.emit(fila);
    }
  }

  /** El espacio pulsa la fila; el que viene de un control de una celda (un botón, una caja de texto) es suyo. */
  protected pulsarConEspacio(fila: T, evento: Event): void {
    if (!this.pulsable() || evento.target !== evento.currentTarget) return;
    evento.preventDefault();
    this.pulsar(fila);
  }
}
