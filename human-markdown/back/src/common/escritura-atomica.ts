import { randomUUID } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';
import { setTimeout as esperar } from 'node:timers/promises';

/** Reintentos del `rename` y espera base (ms × intento) ante un error pasajero. */
const REINTENTOS_RENAME = 10;
const ESPERA_RENAME_MS = 50;
/** En Windows, un antivirus o un lector con el fichero abierto dan estos errores un momento. */
const ERRORES_PASAJEROS = new Set(['EPERM', 'EBUSY', 'EACCES']);

/** Operaciones sustituibles, solo para probar el reintento. */
export interface OperacionesAtomico {
  rename?: (origen: string, destino: string) => Promise<void>;
  esperar?: (ms: number) => Promise<unknown>;
}

/**
 * Renombra `origen` sobre `destino`. Si falla con EPERM, EBUSY o EACCES lo
 * reintenta hasta 10 veces esperando 50 ms × intento (50, 100, ...) y luego
 * lanza el error; cualquier otro error se lanza al momento.
 */
async function renombrarConReintentos(
  origen: string,
  destino: string,
  operaciones: OperacionesAtomico,
): Promise<void> {
  const renombrar = operaciones.rename ?? rename;
  const dormir = operaciones.esperar ?? esperar;
  for (let intento = 1; ; intento++) {
    try {
      await renombrar(origen, destino);
      return;
    } catch (error) {
      const codigo = (error as NodeJS.ErrnoException).code;
      if (
        intento > REINTENTOS_RENAME ||
        codigo === undefined ||
        !ERRORES_PASAJEROS.has(codigo)
      ) {
        throw error;
      }
      await dormir(ESPERA_RENAME_MS * intento);
    }
  }
}

/**
 * Escribe `texto` en `ruta` de forma atómica: lo escribe en un temporal de la
 * misma carpeta (mismo sistema de ficheros) y lo renombra sobre `ruta`, así un
 * lector nunca ve el fichero a medias. Si algo falla borra el temporal y
 * relanza el error; `ruta` queda como estaba. El `rename` se reintenta ante
 * los errores pasajeros de Windows (ver `renombrarConReintentos`).
 */
export async function escribirAtomico(
  ruta: string,
  texto: string,
  operaciones: OperacionesAtomico = {},
): Promise<void> {
  const temporal = `${ruta}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporal, texto, { encoding: 'utf8', flag: 'wx' });
    await renombrarConReintentos(temporal, ruta, operaciones);
  } catch (error) {
    await rm(temporal, { force: true });
    throw error;
  }
}

/** Texto con el que se escribe todo JSON del back (formato del prototipo). */
export function textoJson(valor: unknown): string {
  return JSON.stringify(valor, null, 2) + '\n';
}
