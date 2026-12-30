var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { readFile, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { Injectable } from '@nestjs/common';
import { ArranqueConfig } from '../config/arranque.config.js';
export const META_TOKEN = 'hm-token';
export const COMANDO_COMPILAR_FRONT = 'cd lib/front && pnpm exec ng build';
function escaparHtml(valor) {
    return valor
        .replaceAll('&', '&amp;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;');
}
let FrontService = class FrontService {
    config;
    constructor(config) {
        this.config = config;
    }
    get carpeta() {
        return this.config.front;
    }
    async indexConToken() {
        let html;
        try {
            html = await readFile(join(this.config.front, 'index.html'), 'utf8');
        }
        catch (error) {
            if (esFicheroInexistente(error))
                return undefined;
            throw error;
        }
        const meta = `<meta name="${META_TOKEN}" content="${escaparHtml(this.config.token)}">`;
        const conMeta = html.replace(/<head(\s[^>]*)?>/i, (cabecera) => `${cabecera}\n    ${meta}`);
        return conMeta === html ? `${meta}\n${html}` : conMeta;
    }
    async ficheroEstatico(rutaUrl) {
        let decodificada;
        try {
            decodificada = decodeURIComponent(rutaUrl);
        }
        catch {
            return undefined;
        }
        if (decodificada.includes('\0') || decodificada.includes('\\')) {
            return undefined;
        }
        const segmentos = decodificada.split('/').filter((s) => s !== '');
        if (segmentos.some((s) => s.startsWith('.')))
            return undefined;
        const raiz = resolve(this.config.front);
        const absoluta = resolve(raiz, ...segmentos);
        if (!absoluta.startsWith(raiz + sep))
            return undefined;
        const relativa = relative(raiz, absoluta);
        if (relativa === 'index.html')
            return undefined;
        try {
            return (await stat(absoluta)).isFile() ? relativa : undefined;
        }
        catch {
            return undefined;
        }
    }
    paginaSinFront() {
        const carpeta = escaparHtml(this.config.front);
        return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8">
    <title>Falta compilar el front</title>
  </head>
  <body>
    <h1>Falta compilar el front</h1>
    <p>No hay un front compilado en <code>${carpeta}</code>. Compílalo con:</p>
    <pre>${COMANDO_COMPILAR_FRONT}</pre>
  </body>
</html>
`;
    }
};
FrontService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [ArranqueConfig])
], FrontService);
export { FrontService };
function esFicheroInexistente(error) {
    const codigo = error?.code;
    return codigo === 'ENOENT' || codigo === 'ENOTDIR' || codigo === 'EISDIR';
}
//# sourceMappingURL=front.service.js.map