/** Corre en la página: no puede usar nada de fuera. Un punto en el que lo de arriba del todo es ese elemento: su centro puede estar tapado por otra figura. */
export function puntoLibre(selector: string): [number, number] {
  const buscado = document.querySelector(selector);
  if (!buscado) throw new Error(`No está ${selector}`);
  const { left, top, width, height } = buscado.getBoundingClientRect(), partes = 40;
  // Desde el centro hacia fuera, para no quedarse en un borde
  const orden = Array.from({ length: partes - 1 }, (_, i) => i + 1).sort((a, b) => Math.abs(a - partes / 2) - Math.abs(b - partes / 2));
  for (const j of orden) for (const i of orden) {
    const x = left + width * i / partes, y = top + height * j / partes;
    if (document.elementFromPoint(x, y)?.closest('[data-accion], [data-flecha], [data-rotulo], [data-id], svg') === buscado) return [x, y];
  }
  throw new Error(`${selector} está tapado entero`);
}
