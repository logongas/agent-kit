import { type ReglaIntermedia } from '../helpers.js';
export interface ComponenteIntermedio {
    tipo: string;
    textos: string[];
    alto: number;
    destino: string | null;
    linea: number;
}
export type FilaIntermedia = ComponenteIntermedio[][];
export interface PestanaIntermedia {
    nombre: string;
    filas: FilaIntermedia[];
}
export interface AccionPantallaIntermedia {
    entidad: string;
    nombre: string;
    cuando: string;
    linea: number;
}
export interface WireframeIntermedio {
    id: string;
    nombre: string;
    dialogo: string | null;
    sistema: string | null;
    datos: string[];
    filas: FilaIntermedia[];
    ui: ReglaIntermedia[];
    pestanas: PestanaIntermedia[];
    acciones: AccionPantallaIntermedia[];
    filasComunes?: FilaIntermedia[];
    linea: number;
    lineaSistema?: number;
    lineaDatos?: number;
}
export declare function cuandoDelComponente(tipo: string, textos: string[]): string;
export declare function parseWireframe(lineas: string[], lineaInicial: number): WireframeIntermedio;
