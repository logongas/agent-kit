import { ConflictException } from '@nestjs/common';
import type { ArranqueConfig } from '../config/arranque.config.js';

/** Mensaje del 409 cuando el servidor se arrancó sin `--panel`. */
export const MENSAJE_SIN_PANEL =
  'El servidor se arrancó sin --panel: no hay agente al que mandar peticiones';

/**
 * El panel de herdr de la configuración de arranque. Si el servidor se arrancó
 * sin `--panel` lanza un 409 (el filtro de errores lo deja como `{ mensajes }`).
 */
export function panelRequerido(config: Pick<ArranqueConfig, 'panel'>): string {
  if (config.panel === null) {
    throw new ConflictException(MENSAJE_SIN_PANEL);
  }
  return config.panel;
}
