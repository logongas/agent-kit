export interface OpcionesStart {
    spec: string;
    panel?: string;
    port?: string;
    token?: string;
    front?: string;
}
export declare function start(opciones: OpcionesStart): Promise<number>;
