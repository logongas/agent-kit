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
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
export const RUTA_SCHEMA = resolve(import.meta.dirname, '..', '..', 'schema', 'spec.schema.json');
let SpecValidatorService = class SpecValidatorService {
    validate;
    constructor() {
        const schema = JSON.parse(readFileSync(RUTA_SCHEMA, 'utf8'));
        const ajv = new Ajv2020.default({
            allErrors: true,
            strictTypes: false,
        });
        addFormats.default(ajv);
        this.validate = ajv.compile(schema);
    }
    validar(json) {
        if (this.validate(json))
            return [];
        const errores = (this.validate.errors ?? [])
            .filter((e) => e.keyword !== 'if' && !e.schemaPath.includes('/propertyNames/'))
            .map(formatearError);
        return [...new Set(errores)];
    }
};
SpecValidatorService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [])
], SpecValidatorService);
export { SpecValidatorService };
function rutaLegible(instancePath, extra) {
    const partes = instancePath
        .split('/')
        .slice(1)
        .map((p) => p.replaceAll('~1', '/').replaceAll('~0', '~'));
    if (extra !== undefined)
        partes.push(extra);
    return partes.length === 0 ? '(raíz)' : partes.join('/');
}
function formatearError(e) {
    const p = e.params;
    switch (e.keyword) {
        case 'required':
            return `${rutaLegible(e.instancePath, String(p.missingProperty))}: falta la clave obligatoria`;
        case 'additionalProperties':
            return `${rutaLegible(e.instancePath, String(p.additionalProperty))}: clave desconocida`;
        case 'unevaluatedProperties':
            return `${rutaLegible(e.instancePath, String(p.unevaluatedProperty))}: clave desconocida`;
        case 'type':
            return `${rutaLegible(e.instancePath)}: debe ser de tipo ${String(p.type)}`;
        case 'enum':
            return `${rutaLegible(e.instancePath)}: debe ser uno de ${p.allowedValues.map((v) => JSON.stringify(v)).join(', ')}`;
        case 'const':
            return `${rutaLegible(e.instancePath)}: debe ser ${JSON.stringify(p.allowedValue)}`;
        case 'format':
            return `${rutaLegible(e.instancePath)}: no cumple el formato ${String(p.format)}${p.format === 'date' ? ' (AAAA-MM-DD)' : ''}`;
        case 'pattern':
            return `${rutaLegible(e.instancePath)}: no cumple el patrón ${String(p.pattern)}`;
        case 'propertyNames':
            return `${rutaLegible(e.instancePath, String(p.propertyName))}: nombre de clave no válido`;
        default:
            return `${rutaLegible(e.instancePath)}: ${e.message ?? 'no válido'}`;
    }
}
//# sourceMappingURL=spec-validator.service.js.map