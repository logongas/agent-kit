import { ArranqueConfig } from '../config/arranque.config.js';
export type SpecJson = Record<string, unknown>;
export interface SpecLeido {
    json: SpecJson;
    version: string;
}
export declare class SpecFileService {
    private readonly config;
    private readonly logger;
    private ultimaBuena?;
    private versionLeida?;
    private versionFallida?;
    private motivoFallo;
    constructor(config: ArranqueConfig);
    leer(): Promise<SpecLeido>;
    version(): Promise<string>;
    invalidar(): void;
    private devolverUltimaBuena;
}
