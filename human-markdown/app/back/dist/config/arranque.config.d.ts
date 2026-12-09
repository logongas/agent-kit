import { z } from 'zod';
export declare const FRONT_POR_DEFECTO: string;
export declare const PUERTO_POR_DEFECTO = 3000;
export declare class ArranqueConfig {
    readonly spec: string;
    readonly panel: string | null;
    readonly port: number;
    readonly token: string;
    readonly front: string;
    constructor(spec: string, panel: string | null, port: number, token: string, front: string);
}
export declare class ArranqueConfigError extends Error {
    readonly mensajes: string[];
    constructor(mensajes: string[]);
}
export declare const esquemaPuerto: z.ZodPipe<z.ZodString, z.ZodTransform<number, string>>;
export declare function cargarArranqueConfig(argv: string[]): ArranqueConfig;
export declare function arranqueConfigDelProceso(): ArranqueConfig;
