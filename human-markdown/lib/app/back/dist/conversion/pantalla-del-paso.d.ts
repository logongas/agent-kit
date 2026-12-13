import type { PasoLeido } from './parser/helpers.js';
export declare function esAccionDePersona(texto: string): boolean;
export type PasoConPantalla = Pick<PasoLeido, 'text' | 'screen'>;
export interface CasoConPantallas {
    pantallas: string[];
    pasos: (PasoConPantalla & Pick<PasoLeido, 'n'>)[];
}
export declare function pantallaDelPaso(caso: CasoConPantallas, i: number): string | null;
export declare function pantallaDeAlternativa(caso: CasoConPantallas, alternativa: Pick<PasoLeido, 'n'>): string | null;
export declare function pantallasDePasos(caso: CasoConPantallas): (string | null)[];
export declare function pantallasDeAlternativas(caso: CasoConPantallas & {
    alternativas: Pick<PasoLeido, 'n'>[];
}): (string | null)[];
export declare function pantallasDeEscenario(caso: Pick<CasoConPantallas, 'pantallas'> | undefined, escenario: {
    pasos: PasoConPantalla[];
}): (string | null)[];
