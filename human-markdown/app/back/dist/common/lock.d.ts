export declare const ESPERA_MAXIMA_LOCK_MS = 5000;
export interface OpcionesLock {
    esperaMaximaMs?: number;
    reintentoMs?: number;
}
export declare function conLock<T>(rutaSpec: string, fn: () => Promise<T> | T, opciones?: OpcionesLock): Promise<T>;
