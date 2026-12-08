export interface AffordanceIntermedia {
    nombre: string;
    campo: boolean;
    extra: string;
    destino: string | null;
    linea: number;
}
export interface PantallaBreadboardIntermedia {
    id: string;
    nombre: string;
    affs: AffordanceIntermedia[];
    linea: number;
}
export declare function parseBreadboard(lineas: string[], lineaInicial: number): PantallaBreadboardIntermedia[];
