import { type PasoIntermedio } from '../helpers.js';
export interface CasoUsoIntermedio {
    id: string;
    nombre: string;
    actor?: string;
    requisitos: string[];
    pantallas: string[];
    pasos: PasoIntermedio[];
    alternativas: PasoIntermedio[];
    linea: number;
    lineaActor?: number;
    lineaRequisitos?: number;
    lineaPantallas?: number;
}
export declare function parseCasoUso(lineas: string[], lineaInicial: number): CasoUsoIntermedio;
