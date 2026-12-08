import { type EjecutarProceso } from './ejecutar-proceso.js';
export interface AgentePanel {
    agente?: string;
    estado?: string;
}
export interface PeticionEnviada {
    aviso?: string;
}
export declare class HerdrService {
    private readonly ejecutar;
    constructor(ejecutar: EjecutarProceso);
    enviar(panel: string, mensaje: string): Promise<PeticionEnviada>;
    agente(panel: string): Promise<AgentePanel | null>;
}
