var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Module } from '@nestjs/common';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { SpecModule } from '../spec/spec.module.js';
import { VistaController } from './vista.controller.js';
import { VistaService } from './vista.service.js';
let VistaModule = class VistaModule {
};
VistaModule = __decorate([
    Module({
        imports: [ArranqueConfigModule, SpecModule],
        controllers: [VistaController],
        providers: [VistaService],
        exports: [VistaService],
    })
], VistaModule);
export { VistaModule };
//# sourceMappingURL=vista.module.js.map