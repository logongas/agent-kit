import { ArranqueConfig } from '../config/arranque.config.js';
export interface AgenteInfo {
    panel: string;
}
export declare class AgenteController {
    private readonly config;
    constructor(config: ArranqueConfig);
    obtener(): AgenteInfo;
}
