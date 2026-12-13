export interface TransicionIntermedia {
    from: string;
    to: string;
    label: string;
    guard: string;
    linea: number;
}
export interface EstadosIntermedio {
    entidad: string;
    trans: TransicionIntermedia[];
    linea: number;
}
export declare function parseEstados(lineas: string[], lineaInicial: number): EstadosIntermedio;
