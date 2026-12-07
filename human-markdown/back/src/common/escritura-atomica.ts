import { randomUUID } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';

/**
 * Escribe `texto` en `ruta` de forma atómica: lo escribe en un temporal de la
 * misma carpeta (mismo sistema de ficheros) y lo renombra sobre `ruta`, así un
 * lector nunca ve el fichero a medias. Si algo falla borra el temporal y
 * relanza el error; `ruta` queda como estaba.
 */
export async function escribirAtomico(
  ruta: string,
  texto: string,
): Promise<void> {
  const temporal = `${ruta}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporal, texto, { encoding: 'utf8', flag: 'wx' });
    await rename(temporal, ruta);
  } catch (error) {
    await rm(temporal, { force: true });
    throw error;
  }
}

/** Texto con el que se escribe todo JSON del back (formato del prototipo). */
export function textoJson(valor: unknown): string {
  return JSON.stringify(valor, null, 2) + '\n';
}
