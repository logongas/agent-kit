import type { ArranqueConfig } from '../config/arranque.config.js';
export declare const MENSAJE_SIN_PANEL = "El servidor se arranc\u00F3 sin --panel: no hay agente al que mandar peticiones";
export declare function panelRequerido(config: Pick<ArranqueConfig, 'panel'>): string;
