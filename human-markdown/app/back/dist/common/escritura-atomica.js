import { randomUUID } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';
export async function escribirAtomico(ruta, texto) {
    const temporal = `${ruta}.${process.pid}.${randomUUID()}.tmp`;
    try {
        await writeFile(temporal, texto, { encoding: 'utf8', flag: 'wx' });
        await rename(temporal, ruta);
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