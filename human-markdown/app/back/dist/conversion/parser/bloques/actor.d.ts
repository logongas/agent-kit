export interface ActorIntermedio {
    nombre: string;
    icono: string;
    identifica?: string;
    puede: string[];
    externo: boolean;
    nota?: string;
    linea: number;
    lineaIcono?: number;
    lineaPuede?: number;
}
export declare function parseActor(lineas: string[], lineaInicial: number): ActorIntermedio;
