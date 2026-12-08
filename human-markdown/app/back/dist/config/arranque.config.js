import { randomBytes } from 'node:crypto';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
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
const esquemaEnv = z.object({
    HM_SPEC: z
        .string({ error: 'obligatoria: ruta de spec.json' })
        .trim()
        .min(1, 'obligatoria: ruta de spec.json')
        .transform((ruta) => resolve(ruta))
        .refine(esFichero, {
        error: (iss) => `no existe el fichero ${String(iss.input)}`,
    }),
    HM_PANEL: z
        .string({ error: 'obligatoria: id del panel de herdr' })
        .trim()
        .min(1, 'obligatoria: id del panel de herdr'),
    HM_PORT: opcional(esquemaPuerto),
    HM_TOKEN: opcional(z.string().trim().min(1)),
    HM_FRONT: opcional(z.string().trim().min(1)),
});
function esFichero(ruta) {
    try {
        return statSync(ruta).isFile();
    }
    catch {
        return false;
    }
}
export function cargarArranqueConfig(env = process.env) {
    const resultado = esquemaEnv.safeParse(env);
    if (!resultado.success) {
        throw new ArranqueConfigError(resultado.error.issues.map((i) => `${i.path.join('.') || 'configuración'}: ${i.message}`));
    }
    const v = resultado.data;
    return new ArranqueConfig(v.HM_SPEC, v.HM_PANEL, v.HM_PORT ?? PUERTO_POR_DEFECTO, v.HM_TOKEN ?? randomBytes(32).toString('hex'), v.HM_FRONT === undefined ? FRONT_POR_DEFECTO : resolve(v.HM_FRONT));
}
//# sourceMappingURL=arranque.config.js.map