import { ConflictException } from '@nestjs/common';
export const MENSAJE_SIN_PANEL = 'El servidor se arrancó sin --panel: no hay agente al que mandar peticiones';
export function panelRequerido(config) {
    if (config.panel === null) {
        throw new ConflictException(MENSAJE_SIN_PANEL);
    }
    return config.panel;
}
//# sourceMappingURL=panel-requerido.js.map