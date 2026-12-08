export interface OpcionesStart {
    spec: string;
    panel: string;
    port?: string;
}
export declare function start(opciones: OpcionesStart): Promise<number>;
