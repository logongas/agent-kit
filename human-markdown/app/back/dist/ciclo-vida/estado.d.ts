export declare const NOMBRE_ESTADO = ".human-markdown.json";
export declare const NOMBRE_LOG = ".human-markdown.log";
export interface EstadoServidor {
    pid: number;
    port: number;
    url: string;
    token: string;
}
export declare function rutaEstado(rutaSpec: string): string;
export declare function rutaLog(rutaSpec: string): string;
export declare function escribirEstado(rutaSpec: string, estado: EstadoServidor): Promise<void>;
export declare function leerEstado(rutaSpec: string): Promise<EstadoServidor | null>;
export declare function borrarEstado(rutaSpec: string): Promise<void>;
export declare function pidVivo(pid: number): boolean;
