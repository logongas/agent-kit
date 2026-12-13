import { randomBytes } from 'node:crypto';
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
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
    /** Id del panel de herdr al que se mandan las peticiones (`null`: sin panel). */
    readonly panel: string | null,
    /** Puerto donde se escucha (en 127.0.0.1). */
    readonly port: number,
    /** Token de esta ejecución (el que se pasó o uno aleatorio). */
    readonly token: string,
    /** Carpeta absoluta del front compilado. */
    readonly front: string,
  ) {}
}

/** La configuración de arranque no es válida: un mensaje por argumento. */
export class ArranqueConfigError extends Error {
  constructor(readonly mensajes: string[]) {
    super(`Configuración de arranque no válida:\n- ${mensajes.join('\n- ')}`);
    this.name = 'ArranqueConfigError';
  }
}

/** Un argumento opcional vacío cuenta como no puesto. */
const opcional = <T extends z.ZodType>(esquema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), esquema.optional());

/** Un puerto como texto (`--port`): entero entre 1 y 65535. */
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
  panel: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().optional(),
  ),
  port: opcional(esquemaPuerto),
  token: opcional(z.string().trim().min(1)),
  front: opcional(z.string().trim().min(1)),
});

function esFichero(ruta: string): boolean {
  try {
    return statSync(ruta).isFile();
  } catch {
    return false;
  }
}

/**
 * Lee y valida la configuración de arranque de los argumentos del servidor
 * (`--spec`, `--panel`, `--port`, `--front`, `--token`), sin los de `node` y
 * el script (`process.argv.slice(2)`). Función pura: no guarda nada.
 * Lanza `ArranqueConfigError` (un mensaje por argumento) si no es válida.
 */
export function cargarArranqueConfig(argv: string[]): ArranqueConfig {
  let valores: Record<string, string | undefined>;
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
  } catch (error) {
    throw new ArranqueConfigError([
      error instanceof Error ? error.message : String(error),
    ]);
  }

  const resultado = esquemaArgumentos.safeParse(valores);
  if (!resultado.success) {
    throw new ArranqueConfigError(
      resultado.error.issues.map(
        (i) =>
          `${i.path.length > 0 ? `--${i.path.join('.')}` : 'configuración'}: ${i.message}`,
      ),
    );
  }

  const v = resultado.data;
  return new ArranqueConfig(
    v.spec,
    v.panel ?? null,
    v.port ?? PUERTO_POR_DEFECTO,
    v.token ?? randomBytes(32).toString('hex'),
    v.front === undefined ? FRONT_POR_DEFECTO : resolve(v.front),
  );
}

let delProceso: ArranqueConfig | undefined;

/**
 * La configuración de este proceso: se carga una sola vez de
 * `process.argv.slice(2)` y se devuelve siempre la misma (así el token
 * generado es único). Lanza `ArranqueConfigError` si no es válida.
 */
export function arranqueConfigDelProceso(): ArranqueConfig {
  delProceso ??= cargarArranqueConfig(process.argv.slice(2));
  return delProceso;
}
