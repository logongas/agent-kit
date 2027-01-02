import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { LineaDeDiff, Segmento, TipoDeLinea } from './bloques-de-diff';

/** El principio de cada línea. Es texto, para que al copiar se sepa qué es cada una. */
const SIGNOS: Readonly<Record<TipoDeLinea, string>> = {
  igual: ' ',
  nueva: '+',
  borrada: '−',
  antes: '−',
  cambiada: '~',
};

/** Unas líneas seguidas de un diff. */
@Component({
  selector: 'hc-lineas-de-diff',
  templateUrl: './lineas-de-diff.html',
  styleUrl: './lineas-de-diff.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineasDeDiff {
  readonly lineas = input.required<readonly LineaDeDiff[]>();

  protected readonly signos = SIGNOS;

  /** Lo que se ve delante de la línea. */
  protected margen({ tipo, numero }: LineaDeDiff): string {
    return tipo === 'antes' ? 'antes' : String(numero ?? '');
  }

  /** Lo que oye, en lugar del margen, quien no ve ni el signo ni el fondo. */
  protected lectura({ tipo, numero }: LineaDeDiff): string {
    if (tipo === 'antes') return 'Antes:';
    if (tipo === 'borrada') return 'Línea borrada:';
    return tipo === 'igual' ? `Línea ${numero}:` : `Línea ${numero}, ${tipo}:`;
  }

  protected papel(linea: LineaDeDiff, segmento: Segmento): 'deletion' | 'insertion' | null {
    if (segmento.tipo !== 'encendido') return null;
    return linea.tipo === 'antes' || linea.tipo === 'borrada' ? 'deletion' : 'insertion';
  }
}
