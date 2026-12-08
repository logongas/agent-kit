import type { ErrorConversion } from './parser/helpers.js';
import { SpecSemanticaService } from './spec-semantica.service.js';
import type { SpecJson, SpecVista } from './spec.model.js';
export interface ResultadoConversion {
    json: SpecJson | undefined;
    errores: ErrorConversion[];
}
export declare class MarkdownToSpecService {
    private readonly semantica;
    constructor(semantica: SpecSemanticaService);
    convertir(textoMd: string, vistaAnterior?: SpecVista): ResultadoConversion;
}
