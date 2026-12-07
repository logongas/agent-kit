/** Colores de un progreso: el matiz va de rojo (0) a verde (120) según lo hecho; sale del dato, no es un valor de diseño. */
export interface ColorProgreso {
  /** Color fuerte, para el arco, el relleno y el número. */
  trazo: string;
  /** Color suave del mismo matiz, para el fondo. */
  pista: string;
}

/** Colores de rojo a verde según `valor` de `total`; con `total` a 0 (o menos) da el rojo. */
export function colorProgreso(valor: number, total: number): ColorProgreso {
  const fraccion = total > 0 ? Math.min(Math.max(valor / total, 0), 1) : 0;
  const matiz = Math.round(120 * fraccion);
  return { trazo: `hsl(${matiz} 75% 42%)`, pista: `hsl(${matiz} 70% 90%)` };
}
