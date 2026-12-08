import { z } from 'zod';
export declare const FRONT_POR_DEFECTO: string;
export declare const PUERTO_POR_DEFECTO = 3000;
export declare class ArranqueConfig {
    readonly spec: string;
    readonly panel: string;
    readonly port: number;
    readonly token: string;
    readonly front: string;
    constructor(spec: string, panel: string, port: number, token: string, front: string);
}
export declare class ArranqueConfigError extends Error {
    readonly mensajes: string[];
    constructor(mensajes: string[]);
}
export declare const esquemaPuerto: z.ZodPipe<z.ZodString, z.ZodTransform<number, string>>;
export declare function cargarArranqueConfig(env?: Record<string, string | undefined>): ArranqueConfig;
