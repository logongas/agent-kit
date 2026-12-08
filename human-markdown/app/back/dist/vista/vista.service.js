var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { escribirAtomico, textoJson } from '../common/escritura-atomica.js';
import { conLock } from '../common/lock.js';
import { ArranqueConfig } from '../config/arranque.config.js';
import { SpecFileService } from '../spec/spec-file.service.js';
let VistaService = class VistaService {
    config;
    specFile;
    constructor(config, specFile) {
        this.config = config;
        this.specFile = specFile;
    }
    async aplicar(cambios) {
        return conLock(this.config.spec, async () => {
            const spec = await this.leerDelDisco();
            const vista = objetoONuevo(spec['vista']);
            fusionar(vista, 'revisado', cambios.revisado, ({ huella }) => ({
                huella,
                fecha: fechaHoy(),
            }));
            fusionar(vista, 'pendiente', cambios.pendiente, (valor) => valor);
            fusionar(vista, 'posiciones', cambios.posiciones, (valor) => valor);
            spec['vista'] = vista;
            await escribirAtomico(this.config.spec, textoJson(spec));
            this.specFile.invalidar();
            return { version: await this.specFile.version() };
        });
    }
    async leerDelDisco() {
        const texto = await readFile(this.config.spec, 'utf8');
        let valor;
        try {
            valor = JSON.parse(texto);
        }
        catch (error) {
            throw new Error(`No se puede guardar la vista: ${this.config.spec} no es un JSON válido (${error instanceof Error ? error.message : String(error)})`);
        }
        if (!esObjeto(valor)) {
            throw new Error(`No se puede guardar la vista: ${this.config.spec} no es un objeto JSON`);
        }
        return valor;
    }
};
VistaService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [ArranqueConfig,
        SpecFileService])
], VistaService);
export { VistaService };
export function fechaHoy() {
    const ahora = new Date();
    const mes = String(ahora.getMonth() + 1).padStart(2, '0');
    const dia = String(ahora.getDate()).padStart(2, '0');
    return `${ahora.getFullYear()}-${mes}-${dia}`;
}
function esObjeto(valor) {
    return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}
function objetoONuevo(valor) {
    return esObjeto(valor) ? valor : {};
}
function fusionar(vista, nombre, cambios, convertir) {
    if (cambios === undefined) {
        return;
    }
    const mapa = objetoONuevo(vista[nombre]);
    for (const [clave, valor] of Object.entries(cambios)) {
        if (valor === null) {
            Reflect.deleteProperty(mapa, clave);
        }
        else {
            Object.defineProperty(mapa, clave, {
                value: convertir(valor),
                enumerable: true,
                writable: true,
                configurable: true,
            });
        }
    }
    vista[nombre] = mapa;
}
//# sourceMappingURL=vista.service.js.map