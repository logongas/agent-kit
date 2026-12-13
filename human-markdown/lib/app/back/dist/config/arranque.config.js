import { randomBytes } from 'node:crypto';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
export const FRONT_POR_DEFECTO = resolve(import.meta.dirname, '..', '..', 'public', 'browser');
export const PUERTO_POR_DEFECTO = 3000;
export class ArranqueConfig {
    spec;
    panel;
    port;
    token;
    front;
    constructor(spec, panel, port, token, front) {
        this.spec = spec;
        this.panel = panel;
        this.port = port;
        this.token = token;
        this.front = front;
    }
}
export class ArranqueConfigError extends Error {
    mensajes;
    constructor(mensajes) {
        super(`Configuración de arranque no válida:\n- ${mensajes.join('\n- ')}`);
        this.mensajes = mensajes;
        this.name = 'ArranqueConfigError';
    }
}
const opcional = (esquema) => z.preprocess((v) => (v === '' ? undefined : v), esquema.optional());
export const esquemaPuerto = z
    .string()
    .regex(/^\d+$/, 'debe ser un entero entre 1 y 65535')
    .transform(Number)
    .refine((n) => n >= 1 && n <= 65535, 'debe estar entre 1 y 65535');
const esquemaArgumentos = z.object({
    spec: z
        .string({ error: 'obligatoria: ruta de spec.json' })
        .trim()
        .min(1, 'obligatoria: ruta de spec.json')
        .transform((ruta) => resolve(ruta))
        .refine(esFichero, {
        error: (iss) => `no existe el fichero ${String(iss.input)}`,
    }),
    panel: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().optional()),
    port: opcional(esquemaPuerto),
    token: opcional(z.string().trim().min(1)),
    front: opcional(z.string().trim().min(1)),
});
function esFichero(ruta) {
    try {
        return statSync(ruta).isFile();
    }
    catch {
        return false;
    }
}
export function cargarArranqueConfig(argv) {
    let valores;
    try {
        valores = parseArgs({
            args: argv,
            allowPositionals: false,
            strict: true,
            options: {
                spec: { type: 'string' },
                panel: { type: 'string' },
                port: { type: 'string' },
                front: { type: 'string' },
                token: { type: 'string' },
            },
        }).values;
    }
    catch (error) {
        throw new ArranqueConfigError([
            error instanceof Error ? error.message : String(error),
        ]);
    }
    const resultado = esquemaArgumentos.safeParse(valores);
    if (!resultado.success) {
        throw new ArranqueConfigError(resultado.error.issues.map((i) => `${i.path.length > 0 ? `--${i.path.join('.')}` : 'configuración'}: ${i.message}`));
    }
    const v = resultado.data;
    return new ArranqueConfig(v.spec, v.panel ?? null, v.port ?? PUERTO_POR_DEFECTO, v.token ?? randomBytes(32).toString('hex'), v.front === undefined ? FRONT_POR_DEFECTO : resolve(v.front));
}
let delProceso;
export function arranqueConfigDelProceso() {
    delProceso ??= cargarArranqueConfig(process.argv.slice(2));
    return delProceso;
}
//# sourceMappingURL=arranque.config.js.map