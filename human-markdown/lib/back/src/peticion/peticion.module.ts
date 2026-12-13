import { Module } from '@nestjs/common';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { AgenteController } from './agente.controller.js';
import { EJECUTAR_PROCESO, ejecutarProceso } from './ejecutar-proceso.js';
import { HerdrService } from './herdr.service.js';
import { PeticionController } from './peticion.controller.js';

/**
 * Lo que habla con herdr: `HerdrService`, con la ejecución de procesos
 * inyectada (se sustituye con `overrideProvider(HerdrService)` en los tests), y
 * `POST /api/Peticion` (`PeticionController`) y `GET /api/Agente`
 * (`AgenteController`).
 */
@Module({
  imports: [ArranqueConfigModule],
  controllers: [PeticionController, AgenteController],
  providers: [
    { provide: EJECUTAR_PROCESO, useValue: ejecutarProceso },
    HerdrService,
  ],
  exports: [HerdrService],
})
export class PeticionModule {}
