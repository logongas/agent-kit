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
import { BadGatewayException, ConflictException, Inject, Injectable, } from '@nestjs/common';
import { EJECUTAR_PROCESO } from './ejecutar-proceso.js';
const PROGRAMA = 'herdr';
let HerdrService = class HerdrService {
    ejecutar;
    constructor(ejecutar) {
        this.ejecutar = ejecutar;
    }
    async enviar(panel, mensaje) {
        try {
            const { stdout } = await this.ejecutar(PROGRAMA, [
                'agent',
                'prompt',
                panel,
                mensaje,
            ]);
            const aviso = stdout.trim();
            return aviso === '' ? {} : { aviso };
        }
        catch (error) {
            const salida = detalleError(error);
            if (salida.stderr.includes('agent_blocked')) {
                throw new ConflictException('El agente está esperando un permiso; respóndele en herdr y vuelve a enviar.');
            }
            throw new BadGatewayException(salida.texto);
        }
    }
    async agente(panel) {
        let stdout;
        try {
            ({ stdout } = await this.ejecutar(PROGRAMA, ['agent', 'get', panel]));
        }
        catch (error) {
            const salida = detalleError(error);
            if (salida.stderr.includes('agent_not_found')) {
                return null;
            }
            throw new BadGatewayException(salida.texto);
        }
        const agente = leerAgente(stdout);
        if (agente === undefined) {
            throw new BadGatewayException(`Respuesta inesperada de herdr: ${stdout.trim() || '(vacía)'}`);
        }
        return agente;
    }
};
HerdrService = __decorate([
    Injectable(),
    __param(0, Inject(EJECUTAR_PROCESO)),
    __metadata("design:paramtypes", [Function])
], HerdrService);
export { HerdrService };
function detalleError(error) {
    const stderr = typeof error?.stderr === 'string'
        ? error.stderr.trim()
        : '';
    const mensaje = error instanceof Error ? error.message : String(error);
    return { stderr, texto: stderr || mensaje };
}
function leerAgente(stdout) {
    let json;
    try {
        json = JSON.parse(stdout);
    }
    catch {
        return undefined;
    }
    const resultado = json?.result;
    if (typeof resultado !== 'object' || resultado === null) {
        return undefined;
    }
    const info = resultado.agent;
    if (typeof info !== 'object' || info === null) {
        return null;
    }
    const { agent, agent_status: estado } = info;
    const respuesta = {};
    if (typeof agent === 'string' && agent !== '')
        respuesta.agente = agent;
    if (typeof estado === 'string' && estado !== '')
        respuesta.estado = estado;
    return respuesta.agente === undefined ? null : respuesta;
}
//# sourceMappingURL=herdr.service.js.map