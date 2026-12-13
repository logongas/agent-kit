/** Tipos de referencia que aparecen en los textos: R-01, CU-02, VAL-04, P-03… */
export const TIPOS_REF = 'RUI|RES|VAL|RN|CC|CU|ESC|R|P|S|Q';
export const REF_RE = new RegExp(`\\b(${TIPOS_REF})-\\d{2}\\b`, 'g');
export const REGLA_TIPOS = ['VAL', 'RN', 'RES', 'CC', 'RUI'] as const;
export type TipoRegla = (typeof REGLA_TIPOS)[number];

export const NOMBRES_TIPO: Record<string, string> = {
  R: 'Requisito',
  VAL: 'Validación',
  RN: 'Regla de negocio',
  RES: 'Restricción',
  CC: 'Campo calculado',
  RUI: 'Regla de pantalla',
  CU: 'Caso de uso',
  ESC: 'Escenario',
  P: 'Pantalla',
  S: 'Supuesto',
  Q: 'Pregunta abierta',
};

export const tipoRef = (id: string): string => id.split('-')[0];

/** Un trozo de un texto: texto normal (con negrita o cursiva) o una referencia en la que se puede pulsar. */
export type Segmento =
  | { tipo: 'texto'; texto: string; negrita?: boolean; cursiva?: boolean }
  | { tipo: 'ref'; id: string };

const TOKENS = new RegExp(`\\*\\*(.+?)\\*\\*|\\*(.+?)\\*|\\b(?:${TIPOS_REF})-\\d{2}\\b`, 'g');

/** Parte un texto de la spec en trozos: **negrita**, *cursiva* y referencias (`VAL-04`). Quita los paréntesis de «(CU-02)». */
export function partirTexto(texto: string | null | undefined): Segmento[] {
  const limpio = (texto ?? '').replace(new RegExp(`\\((\\b(?:${TIPOS_REF})-\\d{2}\\b)\\)`, 'g'), '$1');
  const out: Segmento[] = [];
  let desde = 0;
  for (const m of limpio.matchAll(TOKENS)) {
    if (m.index > desde) out.push({ tipo: 'texto', texto: limpio.slice(desde, m.index) });
    if (m[1] != null) out.push({ tipo: 'texto', texto: m[1], negrita: true });
    else if (m[2] != null) out.push({ tipo: 'texto', texto: m[2], cursiva: true });
    else out.push({ tipo: 'ref', id: m[0] });
    desde = m.index + m[0].length;
  }
  if (desde < limpio.length) out.push({ tipo: 'texto', texto: limpio.slice(desde) });
  return out;
}

/** Texto sin marcas de formato (para títulos y rutas de contexto). */
export const textoPlano = (texto: string | null | undefined): string =>
  partirTexto(texto)
    .map((s) => (s.tipo === 'ref' ? s.id : s.texto))
    .join('');

/** «1 regla», «3 reglas» */
export const cuantos = (n: number, uno: string, varios = uno + 's'): string => `${n} ${n === 1 ? uno : varios}`;

/** Plural en castellano para nombres de entidad: Movimiento → Movimientos, Retencion → Retenciones */
export const plural = (w: string): string => (/[aeiouáéíóú]$/i.test(w) ? w + 's' : w + 'es');

export const normalizar = (x: string | null | undefined): string =>
  (x ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/^[^a-z0-9]+/, '')
    .trim();

/** FNV-1a de 32 bits en hexadecimal. */
export function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Huella de un texto o una lista de textos: cada línea sin espacios a los lados y sin líneas vacías. */
export const huella = (lineas: string | string[]): string =>
  fnv(
    ([] as string[])
      .concat(lineas)
      .map((l) => String(l).trim())
      .filter(Boolean)
      .join('\n'),
  );
