import { type AccionIntermedia } from './bloques/accion.js';
import { type ActorIntermedio } from './bloques/actor.js';
import { type PantallaBreadboardIntermedia } from './bloques/breadboard.js';
import { type CasoUsoIntermedio } from './bloques/caso-uso.js';
import { type DiagramaIntermedio } from './bloques/diagrama.js';
import { type EntidadIntermedia } from './bloques/entidad.js';
import { type EscenarioIntermedio } from './bloques/escenario.js';
import { type EstadosIntermedio } from './bloques/estados.js';
import { type WireframeIntermedio } from './bloques/wireframe.js';
import { ErrorConversion } from './helpers.js';
export type ParserBloque = (lineas: string[], lineaInicial: number) => unknown;
export declare const REGISTRO_PARSERS: Map<string, ParserBloque>;
export interface RequisitoIntermedio {
    id: string;
    texto: string;
    prioridad: string;
    linea: number;
}
export interface PendienteIntermedio {
    id: string;
    texto: string;
    linea: number;
}
export interface FuenteIntermedia {
    resource: string;
}
export interface ModeloIntermedio {
    meta: Record<string, string | FuenteIntermedia[]>;
    titulo: string;
    texto: Record<string, string[]>;
    actores: ActorIntermedio[];
    requisitos: RequisitoIntermedio[];
    entidades: EntidadIntermedia[];
    acciones: AccionIntermedia[];
    estados: EstadosIntermedio[];
    diagramas: {
        entidades: DiagramaIntermedio[];
        pantallas: DiagramaIntermedio[];
    };
    casos: CasoUsoIntermedio[];
    escenarios: EscenarioIntermedio[];
    breadboard: PantallaBreadboardIntermedia[];
    pantallas: WireframeIntermedio[];
    supuestos: PendienteIntermedio[];
    preguntas: PendienteIntermedio[];
}
export interface ResultadoParseSpec {
    modelo: ModeloIntermedio;
    errores: ErrorConversion[];
}
export declare function parseSpec(md: string, parsers?: ReadonlyMap<string, ParserBloque>): ResultadoParseSpec;
