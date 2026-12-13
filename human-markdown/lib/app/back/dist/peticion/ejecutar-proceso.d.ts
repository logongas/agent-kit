export interface SalidaProceso {
    stdout: string;
    stderr: string;
}
export type EjecutarProceso = (programa: string, argumentos: string[]) => Promise<SalidaProceso>;
export declare const EJECUTAR_PROCESO: unique symbol;
export declare const ejecutarProceso: EjecutarProceso;
