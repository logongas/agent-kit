import { Body, Controller, Patch } from '@nestjs/common';
import { cambiosVistaSchema, type CambiosVistaDto } from './vista.schema.js';
import { VistaService, type VistaAplicada } from './vista.service.js';

/** Escritura de la `vista`: solo HTTP, la lógica está en `VistaService`. */
@Controller()
export class VistaController {
  constructor(private readonly vista: VistaService) {}

  /** Guarda lo que hace la persona (revisado, pendientes, posiciones) y devuelve la versión nueva de `spec.json`. */
  @Patch('vista')
  async aplicar(
    @Body({ schema: cambiosVistaSchema }) cambios: CambiosVistaDto,
  ): Promise<VistaAplicada> {
    return this.vista.aplicar(cambios);
  }
}
