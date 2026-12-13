export interface OperacionesAtomico {
    rename?: (origen: string, destino: string) => Promise<void>;
    esperar?: (ms: number) => Promise<unknown>;
}
export declare function escribirAtomico(ruta: string, texto: string, operaciones?: OperacionesAtomico): Promise<void>;
export declare function textoJson(valor: unknown): string;
