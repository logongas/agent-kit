import { ArranqueConfig } from '../config/arranque.config.js';
export declare const META_TOKEN = "hm-token";
export declare const COMANDO_COMPILAR_FRONT = "cd lib/front && pnpm exec ng build";
export declare class FrontService {
    private readonly config;
    constructor(config: ArranqueConfig);
    get carpeta(): string;
    indexConToken(): Promise<string | undefined>;
    ficheroEstatico(rutaUrl: string): Promise<string | undefined>;
    paginaSinFront(): string;
}
