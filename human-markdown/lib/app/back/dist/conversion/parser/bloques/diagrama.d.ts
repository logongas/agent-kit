export interface DiagramaIntermedio {
    nombre: string;
    items: string[];
    lineasItems: number[];
    linea: number;
}
export declare function parseDiagrama(lineas: string[], lineaInicial: number): DiagramaIntermedio;
