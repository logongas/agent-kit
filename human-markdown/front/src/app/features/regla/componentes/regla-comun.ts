import { Regla } from '../../../core/spec/modelo';
import { NOMBRES_TIPO } from '../../../core/spec/referencias';
import { Tono } from '../../../shared/ui/tono';

/** Los tipos de regla que llevan un título encima cuando se enseñan dentro de su entidad o de su operación. */
export type TipoCabeceraRegla = 'val' | 'rn' | 'res' | 'cc';

/** El título de un grupo de reglas, con su nota y su tono. */
export interface CabeceraReglas {
  titulo: string;
  nota: string;
  tono: Tono;
}

/** Los títulos de las reglas de cada tipo («Antes comprueba», «Después hace»…); los pone quien enseña las reglas. */
export const CABECERAS_REGLAS: Record<TipoCabeceraRegla, CabeceraReglas> = {
  val: { titulo: '✋ Antes comprueba', nota: 'si algo falla, no cambia nada y se ve el mensaje', tono: 'peligro' },
  rn: { titulo: '⚙ Después hace', nota: 'automáticamente, una vez aceptada', tono: 'acento' },
  res: { titulo: '🔒 Siempre se cumple', nota: 'en todas sus acciones', tono: 'neutro' },
  cc: { titulo: '🧮 Lo calcula el sistema', nota: 'nadie lo escribe', tono: 'neutro' },
};

/** El `data-ask` de una regla: «validación VAL-04 «Hay saldo»». */
export function askDeRegla(r: Regla): string {
  return `${(NOMBRES_TIPO[r.tipo] ?? r.tipo).toLowerCase()} ${r.id} «${r.texto}»`;
}
