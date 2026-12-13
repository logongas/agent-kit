var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Module } from '@nestjs/common';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { AgenteController } from './agente.controller.js';
import { EJECUTAR_PROCESO, ejecutarProceso } from './ejecutar-proceso.js';
import { HerdrService } from './herdr.service.js';
import { PeticionController } from './peticion.controller.js';
let PeticionModule = class PeticionModule {
};
PeticionModule = __decorate([
    Module({
        imports: [ArranqueConfigModule],
        controllers: [PeticionController, AgenteController],
        providers: [
            { provide: EJECUTAR_PROCESO, useValue: ejecutarProceso },
            HerdrService,
        ],
        exports: [HerdrService],
    })
], PeticionModule);
export { PeticionModule };
//# sourceMappingURL=peticion.module.js.map