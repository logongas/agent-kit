import { ejecutarProceso } from './ejecutar-proceso.js';
import { HerdrService } from './herdr.service.js';
export async function comprobarAgente(panel, herdr = new HerdrService(ejecutarProceso)) {
    let agente;
    try {
        agente = await herdr.agente(panel);
    }
    catch (error) {
        return `No se pudo consultar herdr: ${error.message}`;
    }
    if (agente === null) {
        return `El panel ${panel} no existe o no tiene ningún agente`;
    }
    return null;
}
//# sourceMappingURL=comprobar-agente.js.map