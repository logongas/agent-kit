import { Estados } from '../../../../core/spec/modelo';
import { AristaDiagrama } from '../../../../shared/ui/componentes/diagrama/diagrama-layout';

/** Id del nodo del estado inicial (`[*]` como origen). */
export const INICIO = '__start';
/** Id del nodo del estado final (`[*]` como destino). */
export const FIN = '__end';

/** Id del nodo de un estado: `[*]` es el inicio si es el origen de la transición y el fin si es el destino. */
export function nodoDeEstado(x: string, esOrigen: boolean): string {
  return x === '[*]' ? (esOrigen ? INICIO : FIN) : x;
}

/** Los estados distintos de un diagrama, sin el `[*]`, en el orden en que aparecen. */
export function estadosDe(st: Estados): string[] {
  return [...new Set(st.trans.flatMap((t) => [t.from, t.to]).filter((x) => x !== '[*]'))];
}

/**
 * Nodos y aristas del diagrama de estados. Convenio de la etiqueta: `label` de la transición, y si tiene guarda,
 * `label + '\n' + guard`; la plantilla de la etiqueta lo separa con `partirEtiqueta`.
 */
export function grafoDeEstados(st: Estados): { nodos: { id: string }[]; aristas: AristaDiagrama[] } {
  const ids = new Set<string>();
  for (const t of st.trans) {
    ids.add(nodoDeEstado(t.from, true));
    ids.add(nodoDeEstado(t.to, false));
  }
  return {
    nodos: [...ids].map((id) => ({ id })),
    aristas: st.trans.map((t) => ({
      from: nodoDeEstado(t.from, true),
      to: nodoDeEstado(t.to, false),
      label: t.label + (t.guard ? '\n' + t.guard : ''),
    })),
  };
}

/** Separa una etiqueta del grafo en el texto y la guarda (la parte tras la primera `\n`, o `''`). */
export function partirEtiqueta(etiqueta: string): { texto: string; guarda: string } {
  const i = etiqueta.indexOf('\n');
  return i < 0 ? { texto: etiqueta, guarda: '' } : { texto: etiqueta.slice(0, i), guarda: etiqueta.slice(i + 1) };
}
