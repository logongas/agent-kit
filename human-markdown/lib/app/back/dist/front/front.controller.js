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
import { Controller, Get, NotFoundException, RequestMethod, Req, Res, } from '@nestjs/common';
import { Publico } from '../seguridad/publico.decorator.js';
import { FrontService } from './front.service.js';
const RUTA_DEL_FRONT = '{*ruta}';
export const RUTAS_FUERA_DEL_PREFIJO = [
    { path: String.raw `\{\*ruta\}`, method: RequestMethod.GET },
];
let FrontController = class FrontController {
    front;
    constructor(front) {
        this.front = front;
    }
    async servir(req, res) {
        const ruta = req.path;
        if (ruta === '/api' || ruta.startsWith('/api/')) {
            throw new NotFoundException(`Cannot ${req.method} ${ruta}`);
        }
        const fichero = await this.front.ficheroEstatico(ruta);
        if (fichero !== undefined) {
            await enviarFichero(res, fichero, this.front.carpeta);
            return;
        }
        res.setHeader('Cache-Control', 'no-store');
        const index = await this.front.indexConToken();
        if (index === undefined) {
            res.status(503).type('html').send(this.front.paginaSinFront());
            return;
        }
        res.type('html').send(index);
    }
};
__decorate([
    Get(RUTA_DEL_FRONT),
    __param(0, Req()),
    __param(1, Res()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], FrontController.prototype, "servir", null);
FrontController = __decorate([
    Publico(),
    Controller(),
    __metadata("design:paramtypes", [FrontService])
], FrontController);
export { FrontController };
function enviarFichero(res, relativa, raiz) {
    return new Promise((resolver, rechazar) => {
        res.sendFile(relativa, { root: raiz, dotfiles: 'deny' }, (error) => {
            if (error && !res.headersSent)
                rechazar(error);
            else
                resolver();
        });
    });
}
//# sourceMappingURL=front.controller.js.map