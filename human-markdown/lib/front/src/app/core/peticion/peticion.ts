/** El fichero que manda: el agente cambia el markdown, no el HTML. */
export const FUENTE_DE_VERDAD = 'spec/spec.md';

export interface DatosMensaje {
  titulo: string;
  url: string;
  contexto: string[];
  texto: string;
}

/** El texto que le llega al agente: cuatro líneas unidas por «\n». */
export function construirMensaje(d: DatosMensaje): string {
  return [
    `[human-markdown] Petición de cambio desde «${d.titulo}»${d.url ? ` (${d.url})` : ''}`,
    `Fuente de verdad: ${FUENTE_DE_VERDAD}. Cambia solo lo afectado en el markdown y regenera el HTML; no edites el HTML.`,
    `Dónde: ${d.contexto.join(' › ')}`,
    `Petición: ${d.texto.trim()}`,
  ].join('\n');
}

/**
 * El contexto de un artefacto: sube desde `elemento` por sus ancestros y recoge cada `data-ask` de fuera a dentro (sin repetir
 * ni poner vacíos); empieza con `vista «<nombre de la vista>»`.
 */
export function contextoDe(elemento: Element | null, vista: string): string[] {
  const cadena: string[] = [];
  for (let n = elemento?.closest('[data-ask]') ?? null; n; n = n.parentElement?.closest('[data-ask]') ?? null) {
    const etiqueta = (n.getAttribute('data-ask') ?? '').replace(/\s+/g, ' ').trim();
    if (etiqueta && !cadena.includes(etiqueta)) cadena.unshift(etiqueta);
  }
  return [`vista «${vista}»`, ...cadena];
}
