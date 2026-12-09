import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ArranqueConfig } from '../config/arranque.config.js';
import { HerdrService, type PeticionEnviada } from './herdr.service.js';
import { panelRequerido } from './panel-requerido.js';
import { peticionSchema, type PeticionDto } from './peticion.schema.js';

/** Envío de peticiones de cambio al agente: solo HTTP, herdr está en `HerdrService`. */
@Controller()
export class PeticionController {
  constructor(
    private readonly herdr: HerdrService,
    private readonly config: ArranqueConfig,
  ) {}

  /**
   * Manda el mensaje al panel de la configuración de arranque (nunca al del
   * cuerpo) y responde con la salida de herdr, si trae algo.
   */
  @Post('Peticion')
  @HttpCode(200)
  async enviar(
    @Body({ schema: peticionSchema }) { mensaje }: PeticionDto,
  ): Promise<PeticionEnviada> {
    return this.herdr.enviar(panelRequerido(this.config), mensaje);
  }
}
