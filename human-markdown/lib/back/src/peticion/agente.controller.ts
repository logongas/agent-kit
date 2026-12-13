import { Controller, Get } from '@nestjs/common';
import { ArranqueConfig } from '../config/arranque.config.js';
import { panelRequerido } from './panel-requerido.js';

/** Respuesta de `GET /api/Agente`: el panel de herdr que recibe las peticiones. */
export interface AgenteInfo {
  panel: string;
}

/** Dice al front (solo lectura) a qué panel van las peticiones; no llama a herdr. */
@Controller()
export class AgenteController {
  constructor(private readonly config: ArranqueConfig) {}

  /** El panel fijado al arrancar (decisión 9 de `back.md`). */
  @Get('Agente')
  obtener(): AgenteInfo {
    return { panel: panelRequerido(this.config) };
  }
}
