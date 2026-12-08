var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Module } from '@nestjs/common';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { FrontController } from './front.controller.js';
import { FrontService } from './front.service.js';
let FrontModule = class FrontModule {
};
FrontModule = __decorate([
    Module({
        imports: [ArranqueConfigModule],
        controllers: [FrontController],
        providers: [FrontService],
    })
], FrontModule);
export { FrontModule };
//# sourceMappingURL=front.module.js.map