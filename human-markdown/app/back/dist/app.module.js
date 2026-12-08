var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { ErroresFilter } from './common/errores.filter.js';
import { ArranqueConfigModule } from './config/arranque-config.module.js';
import { FrontModule } from './front/front.module.js';
import { PeticionModule } from './peticion/peticion.module.js';
import { SeguridadModule } from './seguridad/seguridad.module.js';
import { SpecModule } from './spec/spec.module.js';
import { VistaModule } from './vista/vista.module.js';
let AppModule = class AppModule {
};
AppModule = __decorate([
    Module({
        imports: [
            ArranqueConfigModule,
            SeguridadModule,
            SpecModule,
            VistaModule,
            PeticionModule,
            FrontModule,
        ],
        providers: [
            { provide: APP_FILTER, useClass: ErroresFilter },
            { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
        ],
    })
], AppModule);
export { AppModule };
//# sourceMappingURL=app.module.js.map