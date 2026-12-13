var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Controller, Get, Header } from '@nestjs/common';
import { SpecFileService } from './spec-file.service.js';
let SpecController = class SpecController {
    specFile;
    constructor(specFile) {
        this.specFile = specFile;
    }
    async leer() {
        return (await this.specFile.leer()).json;
    }
    async version() {
        return { version: await this.specFile.version() };
    }
};
__decorate([
    Get('spec.json'),
    Header('Cache-Control', 'no-store'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], SpecController.prototype, "leer", null);
__decorate([
    Get('spec/version'),
    Header('Cache-Control', 'no-store'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], SpecController.prototype, "version", null);
SpecController = __decorate([
    Controller(),
    __metadata("design:paramtypes", [SpecFileService])
], SpecController);
export { SpecController };
//# sourceMappingURL=spec.controller.js.map