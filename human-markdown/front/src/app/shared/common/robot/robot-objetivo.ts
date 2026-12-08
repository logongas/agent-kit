import { OPCIONES_MENU, OpcionMenu } from '../menu-lateral/opciones-menu';

/** El atributo que excluye un trozo del DOM del robot (el propio robot y el diálogo de petición). */
export const ATRIBUTO_SIN_ROBOT = 'data-sin-robot';

/** Lado del botón pequeño más su margen: lo que se le resta a la ventana para que no se salga. */
const LADO_ROBOT = 30;

/** Por defecto, un elemento tiene tamaño si su rectángulo no está vacío. */
function tieneTamanoPorDefecto(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/**
 * El artefacto sobre el que sale el robot: el `[data-ask]` más cercano al `destino` hacia arriba.
 * Devuelve `null` si el `destino` está dentro de `[data-sin-robot]`, dentro de un boceto grande (`.c-wireframe` sin `.c-wireframe--mini`), si no hay `[data-ask]`,
 * o si ninguno tiene tamaño. Un `[data-ask]` sin tamaño (`tieneTamano` falso: host `display: inline` vacío) se salta y se sigue hacia arriba.
 */
export function objetivoDeRobot(
  destino: EventTarget | null,
  tieneTamano: (el: Element) => boolean = tieneTamanoPorDefecto,
): HTMLElement | null {
  if (!(destino instanceof Element)) return null;
  if (destino.closest(`[${ATRIBUTO_SIN_ROBOT}]`)) return null;

  const boceto = destino.closest('.c-wireframe');
  if (boceto && !boceto.classList.contains('c-wireframe--mini')) return null;

  let candidato = destino.closest<HTMLElement>('[data-ask]');
  while (candidato) {
    if (tieneTamano(candidato)) return candidato;
    candidato = candidato.parentElement?.closest<HTMLElement>('[data-ask]') ?? null;
  }
  return null;
}

/** Dónde poner el botón pequeño: esquina superior derecha del artefacto, sin salirse de la ventana. */
export function posicionDeRobot(
  rect: { right: number; top: number },
  ventana: { ancho: number; alto: number },
): { left: number; top: number } {
  return {
    left: Math.min(ventana.ancho - LADO_ROBOT, Math.max(4, rect.right - 14)),
    top: Math.min(ventana.alto - LADO_ROBOT, Math.max(4, rect.top - 10)),
  };
}

/** El título del menú de la vista de una URL (`/diagramas-entidades/Cuentas?entidad=X` → «Diagramas de entidades»); `'Explorador'` si no coincide con ninguna opción. */
export function nombreDeVista(url: string, opciones: readonly OpcionMenu[] = OPCIONES_MENU): string {
  const ruta = url.split(/[?#]/)[0].replace(/^\//, '');
  const primerSegmento = ruta.split('/')[0];

  let id = primerSegmento;
  try {
    id = decodeURIComponent(primerSegmento);
  } catch {
    // Un segmento mal codificado se compara tal cual
  }

  return opciones.find((o) => o.id === id)?.titulo ?? 'Explorador';
}
