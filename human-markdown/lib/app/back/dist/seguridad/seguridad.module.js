var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { OriginGuard } from './origin.guard.js';
import { TokenGuard } from './token.guard.js';
let SeguridadModule = class SeguridadModule {
};
SeguridadModule = __decorate([
    Module({
        imports: [ArranqueConfigModule],
        providers: [
            OriginGuard,
            { provide: APP_GUARD, useExisting: OriginGuard },
            TokenGuard,
            { provide: APP_GUARD, useExisting: TokenGuard },
        ],
    })
], SeguridadModule);
export { SeguridadModule };
//# sourceMappingURL=seguridad.module.js.map