import { readFile, realpath } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { start } from './ciclo-vida/start.js';
import { stop } from './ciclo-vida/stop.js';
import { conLock } from './common/lock.js';
import { escribirAtomico, textoJson } from './common/escritura-atomica.js';
import { MarkdownToSpecService } from './conversion/markdown-to-spec.service.js';
import { SpecSemanticaService } from './conversion/spec-semantica.service.js';
import { SpecValidatorService } from './conversion/spec-validator.service.js';
import type { SpecJson, SpecVista } from './conversion/spec.model.js';

const USO = `Uso: human-markdown.sh <comando> [opciones]

Comandos:
  build --spec <ruta/spec.json>   Genera spec.json a partir del spec.md de la misma carpeta
  start --spec <ruta/spec.json> [--panel <id>] [--port N] [--front <carpeta>] [--token <t>]
                                  Arranca el servidor en segundo plano y escribe .human-markdown.json
  stop --spec <ruta/spec.json>    Para el servidor arrancado con start y borra .human-markdown.json
`;

/** Resultado de convertir y validar: el JSON, o los errores en texto (uno por cadena). */
type Generado =
  { json: SpecJson; errores: [] } | { json?: undefined; errores: string[] };

/**
 * Punto de entrada del comando: ejecuta el subcomando de `argv` (sin `node` ni
 * el script) y devuelve el código de salida; no llama a `process.exit`.
 */
export async function main(argv: string[]): Promise<number> {
  const [comando, ...resto] = argv;
  if (comando === 'build') {
    return build(resto);
  }
  if (comando === 'start') {
    return arrancar(resto);
  }
  if (comando === 'stop') {
    return parar(resto);
  }
  if (comando !== undefined) {
    process.stderr.write(`Comando desconocido: ${comando}\n`);
  }
  process.stderr.write(USO);
  return 1;
}

async function arrancar(argv: string[]): Promise<number> {
  let valores: {
    spec?: string;
    panel?: string;
    port?: string;
    front?: string;
    token?: string;
  };
  try {
    ({ values: valores } = parseArgs({
      args: argv,
      options: {
        spec: { type: 'string' },
        panel: { type: 'string' },
        port: { type: 'string' },
        front: { type: 'string' },
        token: { type: 'string' },
      },
      allowPositionals: false,
    }));
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n${USO}`);
    return 1;
  }
  const { spec, panel, port, front, token } = valores;
  if (!spec) {
    process.stderr.write(`Falta --spec <ruta/spec.json>\n${USO}`);
    return 1;
  }
  try {
    return await start({ spec, panel, port, front, token });
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
}

async function parar(argv: string[]): Promise<number> {
  let spec: string | undefined;
  try {
    ({
      values: { spec },
    } = parseArgs({
      args: argv,
      options: { spec: { type: 'string' } },
      allowPositionals: false,
    }));
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n${USO}`);
    return 1;
  }
  if (!spec) {
    process.stderr.write(`Falta --spec <ruta/spec.json>\n${USO}`);
    return 1;
  }
  try {
    return await stop({ spec });
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
}

async function build(argv: string[]): Promise<number> {
  let spec: string | undefined;
  try {
    ({
      values: { spec },
    } = parseArgs({
      args: argv,
      options: { spec: { type: 'string' } },
      allowPositionals: false,
    }));
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n${USO}`);
    return 1;
  }
  if (!spec) {
    process.stderr.write(`Falta --spec <ruta/spec.json>\n${USO}`);
    return 1;
  }

  const rutaJson = spec;
  const nombreMd = `${basename(rutaJson, extname(rutaJson))}.md`;
  const rutaMd = join(dirname(rutaJson), nombreMd);

  let textoMd: string;
  try {
    textoMd = await readFile(rutaMd, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      process.stderr.write(`No existe ${rutaMd}\n`);
      return 1;
    }
    throw error;
  }

  const semantica = new SpecSemanticaService();
  const conversor = new MarkdownToSpecService(semantica);
  const validador = new SpecValidatorService();

  const generar = (vista: SpecVista | undefined): Generado => {
    const { json, errores } = conversor.convertir(textoMd, vista);
    if (errores.length > 0 || json === undefined) {
      return {
        errores: errores.map((e) => `${nombreMd}:${e.linea}: ${e.mensaje}`),
      };
    }
    const erroresSchema = validador.validar(json);
    return erroresSchema.length > 0
      ? { errores: erroresSchema }
      : { json, errores: [] };
  };
  const informar = (errores: string[]): number => {
    process.stderr.write(errores.map((e) => `${e}\n`).join(''));
    return 1;
  };

  try {
    // Los errores no dependen de la vista: se comprueban antes, sin tomar el lock.
    const previo = generar(undefined);
    if (previo.errores.length > 0) {
      return informar(previo.errores);
    }

    return await conLock(rutaJson, async () => {
      // La vista se relee dentro del lock: es la de justo antes de escribir.
      const generado = generar(await leerVista(rutaJson));
      if (generado.errores.length > 0) {
        return informar(generado.errores);
      }
      await escribirAtomico(rutaJson, textoJson(generado.json));
      process.stdout.write('spec.json generado\n');
      return 0;
    });
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 1;
  }
}

/**
 * La `vista` del `spec.json` actual. Si no existe, no es JSON válido o no tiene
 * una `vista` que sea un objeto, no hay vista que conservar (`undefined`).
 */
async function leerVista(rutaJson: string): Promise<SpecVista | undefined> {
  try {
    const actual = JSON.parse(await readFile(rutaJson, 'utf8')) as {
      vista?: unknown;
    } | null;
    const vista = actual?.vista;
    return typeof vista === 'object' && vista !== null && !Array.isArray(vista)
      ? (vista as SpecVista)
      : undefined;
  } catch {
    return undefined;
  }
}

/** `true` si este módulo es el que lanza `node` (y no un `import` desde un test). */
async function esModuloPrincipal(): Promise<boolean> {
  const lanzado = process.argv[1];
  if (!lanzado) return false;
  try {
    return (
      (await realpath(lanzado)) ===
      (await realpath(fileURLToPath(import.meta.url)))
    );
  } catch {
    return false;
  }
}

if (await esModuloPrincipal()) {
  process.exitCode = await main(process.argv.slice(2));
}
