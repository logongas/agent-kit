import { spawnSync } from 'node:child_process';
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
import {
  NOMBRE_ESTADO,
  NOMBRE_LOG,
  borrarEstado,
  escribirEstado,
  leerEstado,
  pidVivo,
  rutaEstado,
  rutaLog,
  type EstadoServidor,
} from './estado.js';

const ESTADO: EstadoServidor = {
  pid: 4242,
  port: 3456,
  url: 'http://127.0.0.1:3456/',
  token: 'a'.repeat(64),
};

/** PID de un proceso que ya ha terminado. */
function pidMuerto(): number {
  const hijo = spawnSync(process.execPath, ['-e', '']);
  if (!hijo.pid) throw new Error('No se pudo lanzar el proceso de prueba');
  return hijo.pid;
}

describe('estado del servidor', () => {
  let carpeta: string;
  let rutaSpec: string;

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-estado-'));
    rutaSpec = join(carpeta, 'spec.json');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(carpeta, { recursive: true, force: true });
  });

  describe('rutas', () => {
    it('el estado y el log van junto al spec.json, con sus nombres fijos', () => {
      expect(NOMBRE_ESTADO).toBe('.human-markdown.json');
      expect(NOMBRE_LOG).toBe('.human-markdown.log');
      expect(rutaEstado(rutaSpec)).toBe(join(carpeta, '.human-markdown.json'));
      expect(rutaLog(rutaSpec)).toBe(join(carpeta, '.human-markdown.log'));
    });

    it('no dependen del nombre del spec', () => {
      expect(rutaEstado(join(carpeta, 'otro.json'))).toBe(
        join(carpeta, '.human-markdown.json'),
      );
    });
  });

  describe('escribirEstado / leerEstado', () => {
    it('lo que se escribe se lee igual', async () => {
      await escribirEstado(rutaSpec, ESTADO);

      expect(await leerEstado(rutaSpec)).toEqual(ESTADO);
    });

    it('escribe JSON con sangría de 2 espacios y salto de línea final', async () => {
      await escribirEstado(rutaSpec, ESTADO);

      expect(await readFile(rutaEstado(rutaSpec), 'utf8')).toBe(
        JSON.stringify(ESTADO, null, 2) + '\n',
      );
    });

    it('no deja temporales en la carpeta', async () => {
      await escribirEstado(rutaSpec, ESTADO);

      expect(await readdir(carpeta)).toEqual([NOMBRE_ESTADO]);
    });

    it('escribir de nuevo sustituye el estado anterior', async () => {
      await escribirEstado(rutaSpec, ESTADO);
      await escribirEstado(rutaSpec, { ...ESTADO, pid: 7, port: 9 });

      expect(await leerEstado(rutaSpec)).toEqual({
        ...ESTADO,
        pid: 7,
        port: 9,
      });
    });

    it('sin fichero de estado, leer da null', async () => {
      expect(await leerEstado(rutaSpec)).toBeNull();
    });

    it.each([
      ['no es JSON', 'esto no es json'],
      ['está vacío', ''],
      ['es null', 'null'],
      ['es un array', '[]'],
      ['es un número', '5'],
      ['le falta el pid', JSON.stringify({ ...ESTADO, pid: undefined })],
      ['le falta el puerto', JSON.stringify({ ...ESTADO, port: undefined })],
      ['le falta la url', JSON.stringify({ ...ESTADO, url: undefined })],
      ['le falta el token', JSON.stringify({ ...ESTADO, token: undefined })],
      ['el pid es texto', JSON.stringify({ ...ESTADO, pid: '4242' })],
      ['el pid es 0', JSON.stringify({ ...ESTADO, pid: 0 })],
      ['el pid es negativo', JSON.stringify({ ...ESTADO, pid: -3 })],
      ['el pid no es entero', JSON.stringify({ ...ESTADO, pid: 1.5 })],
      ['el puerto es texto', JSON.stringify({ ...ESTADO, port: '3456' })],
    ])('si el fichero %s, leer da null', async (_caso, contenido) => {
      await writeFile(rutaEstado(rutaSpec), contenido);

      expect(await leerEstado(rutaSpec)).toBeNull();
    });

    it('leer ignora los campos de más', async () => {
      await writeFile(
        rutaEstado(rutaSpec),
        JSON.stringify({ ...ESTADO, otro: 1 }),
      );

      expect(await leerEstado(rutaSpec)).toEqual(ESTADO);
    });

    it('un error de lectura que no es «no existe» se propaga', async () => {
      // Un directorio donde debería estar el fichero: readFile da EISDIR.
      await mkdir(rutaEstado(rutaSpec));

      await expect(leerEstado(rutaSpec)).rejects.toMatchObject({
        code: 'EISDIR',
      });
    });
  });

  describe('borrarEstado', () => {
    it('borra el fichero de estado', async () => {
      await escribirEstado(rutaSpec, ESTADO);

      await borrarEstado(rutaSpec);

      expect(await readdir(carpeta)).toEqual([]);
      expect(await leerEstado(rutaSpec)).toBeNull();
    });

    it('no falla si no existe', async () => {
      await expect(borrarEstado(rutaSpec)).resolves.toBeUndefined();
    });

    it('no toca otros ficheros de la carpeta', async () => {
      await writeFile(rutaSpec, '{}');
      await writeFile(rutaLog(rutaSpec), 'log');
      await escribirEstado(rutaSpec, ESTADO);

      await borrarEstado(rutaSpec);

      expect((await readdir(carpeta)).sort()).toEqual([
        NOMBRE_LOG,
        'spec.json',
      ]);
    });
  });

  describe('pidVivo', () => {
    it('el proceso actual está vivo', () => {
      expect(pidVivo(process.pid)).toBe(true);
    });

    it('un proceso que ya terminó no está vivo', () => {
      expect(pidVivo(pidMuerto())).toBe(false);
    });

    it('no manda ninguna señal: solo comprueba con la señal 0', () => {
      const kill = vi.spyOn(process, 'kill').mockImplementation(() => true);

      expect(pidVivo(123)).toBe(true);
      expect(kill).toHaveBeenCalledExactlyOnceWith(123, 0);
    });

    it('un proceso de otro usuario (EPERM) existe', () => {
      vi.spyOn(process, 'kill').mockImplementation(() => {
        throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
      });

      expect(pidVivo(1)).toBe(true);
    });

    it('un proceso que no existe (ESRCH) no está vivo', () => {
      vi.spyOn(process, 'kill').mockImplementation(() => {
        throw Object.assign(new Error('ESRCH'), { code: 'ESRCH' });
      });

      expect(pidVivo(1)).toBe(false);
    });
  });
});
