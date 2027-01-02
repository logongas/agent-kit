/** Si sobre ese color (`#rrggbb`) se lee mejor un texto claro u oscuro. Los colores de los estados los dice el grafo. */
export function textoSobre(color: string): 'claro' | 'oscuro' {
  const [rojo, verde, azul] = [1, 3, 5].map((desde) => {
    const canal = parseInt(color.slice(desde, desde + 2), 16) / 255;
    return canal <= 0.04045 ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
  });
  // La luminancia de la WCAG y el punto en el que el negro y el blanco contrastan igual
  return 0.2126 * rojo + 0.7152 * verde + 0.0722 * azul > 0.179 ? 'oscuro' : 'claro';
}
