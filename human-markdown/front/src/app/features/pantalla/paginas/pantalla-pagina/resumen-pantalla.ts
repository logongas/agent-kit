import type { Especificacion, Pantalla } from '../../../../core/spec/modelo';

/** Los ids de los casos de uso donde sale la pantalla, separados por coma, o «ningún caso de uso». */
export function resumenDePantalla(m: Especificacion, p: Pantalla): string {
  return m.casosDePantalla(p.id).map((c) => c.id).join(', ') || 'ningún caso de uso';
}
