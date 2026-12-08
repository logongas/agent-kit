import { type ReglaIntermedia } from '../helpers.js';
export interface AccionIntermedia {
    entidad: string;
    nombre: string;
    key: string;
    actor: string;
    requisitos: string[];
    envia: string;
    valida: ReglaIntermedia[];
    hace: ReglaIntermedia[];
    alcance?: string;
    no?: string;
    linea: number;
    lineaActor?: number;
    lineaRequisitos?: number;
}
export declare function parseAccion(lineas: string[], lineaInicial: number): AccionIntermedia;
