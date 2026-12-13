import { ArranqueConfig } from '../config/arranque.config.js';
import type { SpecPendienteDecidido, SpecPunto } from '../conversion/spec.model.js';
import { SpecFileService } from '../spec/spec-file.service.js';
export interface CambiosVista {
    revisado?: Record<string, {
        huella: string;
    } | null>;
    pendiente?: Record<string, SpecPendienteDecidido | null>;
    posiciones?: Record<string, Record<string, SpecPunto> | null>;
}
export interface VistaAplicada {
    version: string;
}
export declare class VistaService {
    private readonly config;
    private readonly specFile;
    constructor(config: ArranqueConfig, specFile: SpecFileService);
    aplicar(cambios: CambiosVista): Promise<VistaAplicada>;
    private leerDelDisco;
}
export declare function fechaHoy(): string;
