import { type CambiosVistaDto } from './vista.schema.js';
import { VistaService, type VistaAplicada } from './vista.service.js';
export declare class VistaController {
    private readonly vista;
    constructor(vista: VistaService);
    aplicar(cambios: CambiosVistaDto): Promise<VistaAplicada>;
}
