import { type PasoIntermedio } from '../helpers.js';
export interface EscenarioIntermedio {
    id: string;
    nombre: string;
    caso: string;
    tipo: string;
    prueba: string[];
    partida: string;
    pasos: PasoIntermedio[];
    espera: PasoIntermedio[];
    linea: number;
    lineaCaso: number;
    lineaTipo?: number;
    lineaPrueba?: number;
}
export declare function parseEscenario(lineas: string[], lineaInicial: number): EscenarioIntermedio;
