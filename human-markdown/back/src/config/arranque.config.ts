import { randomBytes } from 'node:crypto';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

/** Carpeta del front compilado por defecto: `back/public/browser` (desde `src/config` o `dist/config`). */
export const FRONT_POR_DEFECTO = resolve(
  import.meta.dirname,
  '..',
  '..',
  'public',
  'browser',
);

export const PUERTO_POR_DEFECTO = 3000;

/** Lo que el servidor necesita saber al arrancar (ya validado). */
export class ArranqueConfig {
  constructor(
    /** Ruta absoluta de `spec.json` (existe). */
    readonly spec: string,
    /** Id del panel de herdr al que se mandan las peticiones. */
    readonly panel: string,
    /** Puerto donde se escucha (en 127.0.0.1). */
    readonly port: number,
    /** Token de esta ejecución (el que se pasó o uno aleatorio). */
    readonly token: string,
    /** Carpeta absoluta del front compilado. */
    readonly front: string,
  ) {}
}

/** La configuración de arranque no es válida: un mensaje por variable. */
export class ArranqueConfigError extends Error {
  constructor(readonly mensajes: string[]) {
    super(`Configuración de arranque no válida:\n- ${mensajes.join('\n- ')}`);
    this.name = 'ArranqueConfigError';
  }
}

/** Una variable opcional vacía cuenta como no puesta. */
const opcional = <T extends z.ZodType>(esquema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), esquema.optional());

/** Un puerto como texto (`HM_PORT`, `--port`): entero entre 1 y 65535. */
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

function esFichero(ruta: string): boolean {
  try {
    return statSync(ruta).isFile();
  } catch {
    return false;
  }
}

/**
 * Lee y valida la configuración de arranque de las variables `HM_*`.
 * Lanza `ArranqueConfigError` (un mensaje por variable) si no es válida.
 */
export function cargarArranqueConfig(
  env: Record<string, string | undefined> = process.env,
): ArranqueConfig {
  const resultado = esquemaEnv.safeParse(env);
  if (!resultado.success) {
    throw new ArranqueConfigError(
      resultado.error.issues.map(
        (i) => `${i.path.join('.') || 'configuración'}: ${i.message}`,
      ),
    );
  }

  const v = resultado.data;
  return new ArranqueConfig(
    v.HM_SPEC,
    v.HM_PANEL,
    v.HM_PORT ?? PUERTO_POR_DEFECTO,
    v.HM_TOKEN ?? randomBytes(32).toString('hex'),
    v.HM_FRONT === undefined ? FRONT_POR_DEFECTO : resolve(v.HM_FRONT),
  );
}
