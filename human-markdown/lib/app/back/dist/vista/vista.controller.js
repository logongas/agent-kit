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
import { Body, Controller, Patch } from '@nestjs/common';
import { cambiosVistaSchema } from './vista.schema.js';
import { VistaService } from './vista.service.js';
let VistaController = class VistaController {
    vista;
    constructor(vista) {
        this.vista = vista;
    }
    async aplicar(cambios) {
        return this.vista.aplicar(cambios);
    }
};
__decorate([
    Patch('vista'),
    __param(0, Body({ schema: cambiosVistaSchema })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], VistaController.prototype, "aplicar", null);
VistaController = __decorate([
    Controller(),
    __metadata("design:paramtypes", [VistaService])
], VistaController);
export { VistaController };
//# sourceMappingURL=vista.controller.js.map