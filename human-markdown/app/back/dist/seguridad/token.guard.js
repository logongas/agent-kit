var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { timingSafeEqual } from 'node:crypto';
import { Injectable, UnauthorizedException, } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ArranqueConfig } from '../config/arranque.config.js';
import { ES_PUBLICO } from './publico.decorator.js';
export const CABECERA_TOKEN = 'x-hm-token';
let TokenGuard = class TokenGuard {
    config;
    reflector;
    constructor(config, reflector) {
        this.config = config;
        this.reflector = reflector;
    }
    canActivate(context) {
        const publico = this.reflector.getAllAndOverride(ES_PUBLICO, [context.getHandler(), context.getClass()]);
        if (publico)
            return true;
        const recibido = context
            .switchToHttp()
            .getRequest()
            .header(CABECERA_TOKEN);
        if (!this.coincide(recibido)) {
            throw new UnauthorizedException('Falta el token o no es válido');
        }
        return true;
    }
    coincide(recibido) {
        if (recibido === undefined)
            return false;
        const esperado = Buffer.from(this.config.token);
        const real = Buffer.from(recibido);
        return real.length === esperado.length && timingSafeEqual(real, esperado);
    }
};
TokenGuard = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [ArranqueConfig,
        Reflector])
], TokenGuard);
export { TokenGuard };
//# sourceMappingURL=token.guard.js.map