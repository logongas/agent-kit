import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { bloquesDeDiff, type BloqueDeDiff, type LineaDeDiff } from './bloques-de-diff';
import type { CodigoColoreado } from './colorear';
import type { Diff } from './diff';
import { LineasDeDiff } from './lineas-de-diff';

/** Bloques seguidos: el navegador decide de cada tanda si la pinta. */
interface Tanda {
  readonly bloques: BloqueDeDiff[];
  /** Las que ocupa sin desplegar nada. */
  renglones: number;
}

/** Con cuántas se cierra una tanda. De una en una, decidirlo cuesta más que lo que ahorra. */
const LINEAS_POR_TANDA = 50;

/** Lo que cambia en un fichero: cada línea de antes pegada encima de la de ahora, con solo lo distinto encendido. */
@Component({
  selector: 'hc-diff-de-codigo',
  imports: [LineasDeDiff, MatIcon],
  templateUrl: './diff-de-codigo.html',
  styleUrl: './diff-de-codigo.scss',
  host: { '[style.--diff-cifras]': 'cifras()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiffDeCodigo {
  readonly diff = input.required<Diff>();
  readonly antes = input.required<CodigoColoreado>();
  readonly ahora = input.required<CodigoColoreado>();

  protected readonly enPartes = enPartes;
  protected readonly sinColor = computed(() => this.ahora().sinColor ?? this.antes().sinColor);
  /** Lo que ocupa el número más largo, en letras. */
  protected readonly cifras = computed(() => String(this.ahora().lineas.length).length);

  private readonly bloques = computed(() =>
    bloquesDeDiff(this.diff().filas, this.antes().lineas, this.ahora().lineas),
  );
  protected readonly tandas = computed(() => {
    const tandas: Tanda[] = [];
    for (const bloque of this.bloques()) {
      for (const parte of partir(bloque)) {
        let tanda = tandas.at(-1);
        if (!tanda || tanda.renglones >= LINEAS_POR_TANDA) {
          tandas.push((tanda = { bloques: [], renglones: 0 }));
        }
        tanda.bloques.push(parte);
        tanda.renglones +=
          (parte.texto ? 1 : 0) + (parte.tipo === 'plegado' ? 0 : parte.lineas.length);
      }
    }
    return tandas;
  });

  /** Los plegados que se han abierto. */
  protected readonly desplegados = linkedSignal<readonly BloqueDeDiff[], Set<BloqueDeDiff>>({
    source: this.bloques,
    computation: () => new Set(),
  });

  protected alternar(bloque: BloqueDeDiff): void {
    this.desplegados.update((antes) => {
      const ahora = new Set(antes);
      if (!ahora.delete(bloque)) ahora.add(bloque);
      return ahora;
    });
  }
}

function enPartes(lineas: readonly LineaDeDiff[]): (readonly LineaDeDiff[])[] {
  return Array.from({ length: Math.ceil(lineas.length / LINEAS_POR_TANDA) }, (_, i) =>
    lineas.slice(i * LINEAS_POR_TANDA, (i + 1) * LINEAS_POR_TANDA),
  );
}

/** Un fichero reescrito es un solo bloque enorme: partido, cabe en varias tandas. Los demás no se pueden partir. */
function partir(bloque: BloqueDeDiff): BloqueDeDiff[] {
  if (bloque.tipo !== 'lineas') return [bloque];
  return enPartes(bloque.lineas).map((lineas) => ({ ...bloque, lineas }));
}
