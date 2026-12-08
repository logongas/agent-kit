import { type ReglaIntermedia } from '../helpers.js';
export interface CampoIntermedio {
    nombre: string;
    tipo: string;
    mods: string[];
    nota: string;
    obligatorio: boolean;
    calculado: boolean;
    linea: number;
}
export interface RelacionIntermedia {
    verbo: string;
    card: string;
    destino: string;
    linea: number;
}
export interface CalculadoIntermedio extends ReglaIntermedia {
    campo: string;
}
export interface EntidadIntermedia {
    nombre: string;
    descripcion: string;
    campos: CampoIntermedio[];
    relaciones: RelacionIntermedia[];
    restricciones: ReglaIntermedia[];
    calculados: CalculadoIntermedio[];
    linea: number;
}
export declare function parseEntidad(lineas: string[], lineaInicial: number): EntidadIntermedia;
