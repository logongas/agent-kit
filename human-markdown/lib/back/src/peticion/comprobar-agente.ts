import { ejecutarProceso } from './ejecutar-proceso.js';
import { HerdrService } from './herdr.service.js';

/**
 * Comprueba que el `panel` de herdr tiene un agente (cualquiera). Devuelve
 * `null` si lo tiene, o el mensaje del problema: el panel no existe o no tiene
 * agente, o no se pudo consultar herdr. Lo usa el servidor al arrancar con
 * `--panel`; `herdr` se puede sustituir en los tests.
 */
export async function comprobarAgente(
  panel: string,
  herdr: Pick<HerdrService, 'agente'> = new HerdrService(ejecutarProceso),
): Promise<string | null> {
  let agente;
  try {
    agente = await herdr.agente(panel);
  } catch (error) {
    return `No se pudo consultar herdr: ${(error as Error).message}`;
  }
  if (agente === null) {
    return `El panel ${panel} no existe o no tiene ningún agente`;
  }
  return null;
}
