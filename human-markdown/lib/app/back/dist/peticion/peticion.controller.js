var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ArranqueConfig } from '../config/arranque.config.js';
import { HerdrService } from './herdr.service.js';
import { panelRequerido } from './panel-requerido.js';
import { peticionSchema } from './peticion.schema.js';
let PeticionController = class PeticionController {
    herdr;
    config;
    constructor(herdr, config) {
        this.herdr = herdr;
        this.config = config;
    }
    async enviar({ mensaje }) {
        return this.herdr.enviar(panelRequerido(this.config), mensaje);
    }
};
__decorate([
    Post('Peticion'),
    HttpCode(200),
    __param(0, Body({ schema: peticionSchema })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], PeticionController.prototype, "enviar", null);
PeticionController = __decorate([
    Controller(),
    __metadata("design:paramtypes", [HerdrService,
        ArranqueConfig])
], PeticionController);
export { PeticionController };
//# sourceMappingURL=peticion.controller.js.map