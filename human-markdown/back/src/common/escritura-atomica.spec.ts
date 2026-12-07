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
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
