var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var SpecFileService_1;
import { Injectable, Logger, ServiceUnavailableException, } from '@nestjs/common';
import { readFile, stat } from 'node:fs/promises';
import { ArranqueConfig } from '../config/arranque.config.js';
let SpecFileService = SpecFileService_1 = class SpecFileService {
    config;
    logger = new Logger(SpecFileService_1.name);
    ultimaBuena;
    versionLeida;
    versionFallida;
    motivoFallo = 'no se ha podido leer';
    constructor(config) {
        this.config = config;
    }
    async leer() {
        let version;
        try {
            const { mtimeMs, size } = await stat(this.config.spec);
            version = `${mtimeMs}-${size}`;
        }
        catch (error) {
            return this.devolverUltimaBuena(`no se puede acceder: ${mensaje(error)}`, true);
        }
        if (this.ultimaBuena && version === this.versionLeida) {
            return this.ultimaBuena;
        }
        if (version === this.versionFallida) {
            return this.devolverUltimaBuena(this.motivoFallo, false);
        }
        try {
            const json = parsearObjeto(await readFile(this.config.spec, 'utf8'));
            this.ultimaBuena = { json, version };
            this.versionLeida = version;
            this.versionFallida = undefined;
            return this.ultimaBuena;
        }
        catch (error) {
            this.versionFallida = version;
            this.motivoFallo = `no es un JSON válido: ${mensaje(error)}`;
            return this.devolverUltimaBuena(this.motivoFallo, true);
        }
    }
    async version() {
        return (await this.leer()).version;
    }
    invalidar() {
        this.versionLeida = undefined;
        this.versionFallida = undefined;
    }
    devolverUltimaBuena(motivo, avisar) {
        if (this.ultimaBuena) {
            if (avisar) {
                this.logger.warn(`spec.json ${motivo}: se devuelve la última versión buena`);
            }
            return this.ultimaBuena;
        }
        throw new ServiceUnavailableException(`No se puede leer ${this.config.spec} y no hay una versión buena anterior: ${motivo}`);
    }
};
SpecFileService = SpecFileService_1 = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [ArranqueConfig])
], SpecFileService);
export { SpecFileService };
function parsearObjeto(texto) {
    const valor = JSON.parse(texto);
    if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
        throw new Error('la raíz no es un objeto');
    }
    return valor;
}
function mensaje(error) {
    return error instanceof Error ? error.message : String(error);
}
//# sourceMappingURL=spec-file.service.js.map