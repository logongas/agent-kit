import { randomUUID } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';
import { setTimeout as esperar } from 'node:timers/promises';
const REINTENTOS_RENAME = 10;
const ESPERA_RENAME_MS = 50;
const ERRORES_PASAJEROS = new Set(['EPERM', 'EBUSY', 'EACCES']);
async function renombrarConReintentos(origen, destino, operaciones) {
    const renombrar = operaciones.rename ?? rename;
    const dormir = operaciones.esperar ?? esperar;
    for (let intento = 1;; intento++) {
        try {
            await renombrar(origen, destino);
            return;
        }
        catch (error) {
            const codigo = error.code;
            if (intento > REINTENTOS_RENAME ||
                codigo === undefined ||
                !ERRORES_PASAJEROS.has(codigo)) {
                throw error;
            }
            await dormir(ESPERA_RENAME_MS * intento);
        }
    }
}
export async function escribirAtomico(ruta, texto, operaciones = {}) {
    const temporal = `${ruta}.${process.pid}.${randomUUID()}.tmp`;
    try {
        await writeFile(temporal, texto, { encoding: 'utf8', flag: 'wx' });
        await renombrarConReintentos(temporal, ruta, operaciones);
    }
    catch (error) {
        await rm(temporal, { force: true });
        throw error;
    }
}
export function textoJson(valor) {
    return JSON.stringify(valor, null, 2) + '\n';
}
//# sourceMappingURL=escritura-atomica.js.map