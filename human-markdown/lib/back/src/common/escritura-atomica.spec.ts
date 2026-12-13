import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { escribirAtomico, textoJson } from './escritura-atomica.js';

describe('escribirAtomico', () => {
  let carpeta: string;

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-atomico-'));
  });

  afterEach(async () => {
    await rm(carpeta, { recursive: true, force: true });
  });

  it('crea el fichero con el texto y no deja temporales', async () => {
    const ruta = join(carpeta, 'spec.json');

    await escribirAtomico(ruta, 'nuevo');

    expect(await readFile(ruta, 'utf8')).toBe('nuevo');
    expect(await readdir(carpeta)).toEqual(['spec.json']);
  });

  it('sustituye el contenido anterior', async () => {
    const ruta = join(carpeta, 'spec.json');
    await writeFile(ruta, 'viejo');

    await escribirAtomico(ruta, 'nuevo');

    expect(await readFile(ruta, 'utf8')).toBe('nuevo');
    expect(await readdir(carpeta)).toEqual(['spec.json']);
  });

  it('si falla a mitad borra el temporal y deja lo que había', async () => {
    // Renombrar un fichero sobre una carpeta no vacía falla tras escribir el temporal.
    const ruta = join(carpeta, 'spec.json');
    await mkdir(ruta);
    await writeFile(join(ruta, 'dentro.txt'), 'x');

    await expect(escribirAtomico(ruta, 'nuevo')).rejects.toThrow();

    expect(await readdir(carpeta)).toEqual(['spec.json']);
    expect(await readdir(ruta)).toEqual(['dentro.txt']);
  });

  it('si la carpeta no existe falla sin dejar nada', async () => {
    const ruta = join(carpeta, 'no-existe', 'spec.json');

    await expect(escribirAtomico(ruta, 'nuevo')).rejects.toThrow();

    expect(await readdir(carpeta)).toEqual([]);
  });
});

describe('escribirAtomico: reintento del rename', () => {
  let carpeta: string;

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-atomico-'));
  });

  afterEach(async () => {
    await rm(carpeta, { recursive: true, force: true });
  });

  function errorCodigo(codigo: string): NodeJS.ErrnoException {
    return Object.assign(new Error(codigo), { code: codigo });
  }

  it.each(['EPERM', 'EBUSY', 'EACCES'])(
    'reintenta tras %s esperando 50 ms × intento y acaba bien',
    async (codigo) => {
      const ruta = join(carpeta, 'spec.json');
      const rename = vi
        .fn<(origen: string, destino: string) => Promise<void>>()
        .mockRejectedValueOnce(errorCodigo(codigo))
        .mockRejectedValueOnce(errorCodigo(codigo))
        .mockResolvedValue(undefined);
      const esperar = vi.fn().mockResolvedValue(undefined);

      await escribirAtomico(ruta, 'nuevo', { rename, esperar });

      expect(rename).toHaveBeenCalledTimes(3);
      expect(esperar.mock.calls).toEqual([[50], [100]]);
    },
  );

  it('agota los 10 reintentos, lanza el error y borra el temporal', async () => {
    const ruta = join(carpeta, 'spec.json');
    const rename = vi
      .fn<(origen: string, destino: string) => Promise<void>>()
      .mockRejectedValue(errorCodigo('EBUSY'));
    const esperar = vi.fn().mockResolvedValue(undefined);

    await expect(
      escribirAtomico(ruta, 'nuevo', { rename, esperar }),
    ).rejects.toMatchObject({ code: 'EBUSY' });

    expect(rename).toHaveBeenCalledTimes(11);
    expect(esperar.mock.calls.map(([ms]) => ms)).toEqual([
      50, 100, 150, 200, 250, 300, 350, 400, 450, 500,
    ]);
    expect(await readdir(carpeta)).toEqual([]);
  });

  it('lanza al momento ante cualquier otro error', async () => {
    const ruta = join(carpeta, 'spec.json');
    const rename = vi
      .fn<(origen: string, destino: string) => Promise<void>>()
      .mockRejectedValue(errorCodigo('ENOENT'));
    const esperar = vi.fn().mockResolvedValue(undefined);

    await expect(
      escribirAtomico(ruta, 'nuevo', { rename, esperar }),
    ).rejects.toMatchObject({ code: 'ENOENT' });

    expect(rename).toHaveBeenCalledTimes(1);
    expect(esperar).not.toHaveBeenCalled();
  });
});

describe('textoJson', () => {
  it('indenta con 2 espacios y termina en salto de línea', () => {
    expect(textoJson({ a: 1, b: [2] })).toBe(
      '{\n  "a": 1,\n  "b": [\n    2\n  ]\n}\n',
    );
  });

  it('serializa un valor simple igual que JSON.stringify más el salto', () => {
    expect(textoJson([])).toBe('[]\n');
    expect(textoJson('x')).toBe('"x"\n');
  });
});
