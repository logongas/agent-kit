import { UrlMatcher, UrlMatchResult, UrlSegment } from '@angular/router';

/** Acepta `''` y `'<valor>'`: el segmento (decodificado por el router) llega como el parámetro `nombre`. Con más segmentos no hay coincidencia. */
export function matcherParametro(nombre: string): UrlMatcher {
  return (segmentos: UrlSegment[]): UrlMatchResult | null => {
    if (segmentos.length === 0) return { consumed: [] };
    if (segmentos.length === 1) return { consumed: segmentos, posParams: { [nombre]: segmentos[0] } };
    return null;
  };
}

/** Acepta `''`, `'<id>'` y `'<id>/flujo'`, `'<id>/escenarios'` o `'<id>/descripcion'`: parámetros `id` y `pestana`. Cualquier otra cosa, no hay coincidencia. */
export const matcherCaso: UrlMatcher = (segmentos: UrlSegment[]): UrlMatchResult | null => {
  if (segmentos.length === 0) return { consumed: [] };
  if (segmentos.length === 1) return { consumed: segmentos, posParams: { id: segmentos[0] } };
  if (segmentos.length === 2 && ['flujo', 'escenarios', 'descripcion'].includes(segmentos[1].path)) {
    return { consumed: segmentos, posParams: { id: segmentos[0], pestana: segmentos[1] } };
  }
  return null;
};
