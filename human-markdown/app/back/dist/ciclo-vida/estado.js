import { readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { escribirAtomico, textoJson } from '../common/escritura-atomica.js';
export const NOMBRE_ESTADO = '.human-markdown.json';
export const NOMBRE_LOG = '.human-markdown.log';
export function rutaEstado(rutaSpec) {
    return join(dirname(rutaSpec), NOMBRE_ESTADO);
}
export function rutaLog(rutaSpec) {
    return join(dirname(rutaSpec), NOMBRE_LOG);
}
export async function escribirEstado(rutaSpec, estado) {
    await escribirAtomico(rutaEstado(rutaSpec), textoJson(estado));
}
export async function leerEstado(rutaSpec) {
    let texto;
    try {
        texto = await readFile(rutaEstado(rutaSpec), 'utf8');
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return null;
        throw error;
    }
    try {
        return comoEstado(JSON.parse(texto));
    }
    catch {
        return null;
    }
}
export async function borrarEstado(rutaSpec) {
    await rm(rutaEstado(rutaSpec), { force: true });
}
export function pidVivo(pid) {
    try {
        process.kill(pid, 0);
        return true;
    }
    catch (error) {
        return error.code === 'EPERM';
    }
}
function comoEstado(valor) {
    if (typeof valor !== 'object' || valor === null)
        return null;
    const { pid, port, url, token } = valor;
    if (typeof pid === 'number' &&
        Number.isInteger(pid) &&
        pid > 0 &&
        typeof port === 'number' &&
        typeof url === 'string' &&
        typeof token === 'string') {
        return { pid, port, url, token };
    }
    return null;
}
//# sourceMappingURL=estado.js.map