import { open, readFile, rm, stat } from 'node:fs/promises';
import { setTimeout as esperar } from 'node:timers/promises';
export const ESPERA_MAXIMA_LOCK_MS = 5000;
const REINTENTO_LOCK_MS = 50;
const EDAD_MAXIMA_LOCK_VACIO_MS = 1000;
export async function conLock(rutaSpec, fn, opciones = {}) {
    const esperaMaximaMs = opciones.esperaMaximaMs ?? ESPERA_MAXIMA_LOCK_MS;
    const reintentoMs = opciones.reintentoMs ?? REINTENTO_LOCK_MS;
    const rutaLock = `${rutaSpec}.lock`;
    const limite = Date.now() + esperaMaximaMs;
    while (!(await crearLock(rutaLock))) {
        if (await robarSiHuerfano(rutaLock)) {
            continue;
        }
        if (Date.now() >= limite) {
            throw new Error(`No se pudo obtener el lock ${rutaLock} tras ${esperaMaximaMs} ms: ` +
                `lo tiene otro proceso (PID ${(await leerPid(rutaLock)) ?? 'desconocido'}). ` +
                'Si no hay ninguno en marcha, borra ese fichero.');
        }
        await esperar(reintentoMs);
    }
    try {
        return await fn();
    }
    finally {
        await rm(rutaLock, { force: true });
    }
}
async function crearLock(rutaLock) {
    let fichero;
    try {
        fichero = await open(rutaLock, 'wx');
    }
    catch (error) {
        if (error.code === 'EEXIST') {
            return false;
        }
        throw error;
    }
    try {
        await fichero.writeFile(String(process.pid), 'utf8');
    }
    catch (error) {
        await rm(rutaLock, { force: true });
        throw error;
    }
    finally {
        await fichero.close();
    }
    return true;
}
async function leerPid(rutaLock) {
    try {
        const pid = Number.parseInt((await readFile(rutaLock, 'utf8')).trim(), 10);
        return Number.isInteger(pid) && pid > 0 ? pid : undefined;
    }
    catch {
        return undefined;
    }
}
function procesoVivo(pid) {
    try {
        process.kill(pid, 0);
        return true;
    }
    catch (error) {
        return error.code !== 'ESRCH';
    }
}
async function robarSiHuerfano(rutaLock) {
    let contenido;
    try {
        contenido = await readFile(rutaLock, 'utf8');
    }
    catch (error) {
        return error.code === 'ENOENT';
    }
    const pid = await leerPid(rutaLock);
    if (pid === undefined) {
        const edad = await stat(rutaLock).then((info) => Date.now() - info.mtimeMs, () => 0);
        if (edad < EDAD_MAXIMA_LOCK_VACIO_MS) {
            return false;
        }
    }
    else if (procesoVivo(pid)) {
        return false;
    }
    try {
        if ((await readFile(rutaLock, 'utf8')) !== contenido) {
            return false;
        }
    }
    catch {
        return true;
    }
    await rm(rutaLock, { force: true });
    return true;
}
//# sourceMappingURL=lock.js.map