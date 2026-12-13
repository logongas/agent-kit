import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { conLock } from './lock.js';

/** PID de un proceso que ya ha terminado. */
function pidMuerto(): number {
  const hijo = spawnSync(process.execPath, ['-e', '']);
  if (!hijo.pid) {
    throw new Error('No se pudo lanzar el proceso de prueba');
  }
  return hijo.pid;
}

describe('conLock', () => {
  let carpeta: string;
  let rutaSpec: string;
  let rutaLock: string;

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-lock-'));
    rutaSpec = join(carpeta, 'spec.json');
    rutaLock = `${rutaSpec}.lock`;
  });

  afterEach(async () => {
    await rm(carpeta, { recursive: true, force: true });
  });

  it('crea <spec>.lock con el PID mientras corre fn y lo borra después', async () => {
    const resultado = await conLock(rutaSpec, async () => {
      expect(await readFile(rutaLock, 'utf8')).toBe(String(process.pid));
      return 42;
    });

    expect(resultado).toBe(42);
    expect(existsSync(rutaLock)).toBe(false);
  });

  it('dos conLock concurrentes sobre el mismo fichero no se solapan', async () => {
    const eventos: string[] = [];
    let dentro = 0;
    let maximoDentro = 0;

    const tarea = (nombre: string) =>
      conLock(
        rutaSpec,
        async () => {
          dentro++;
          maximoDentro = Math.max(maximoDentro, dentro);
          eventos.push(`entra ${nombre}`);
          await esperar(100);
          eventos.push(`sale ${nombre}`);
          dentro--;
        },
        { reintentoMs: 10 },
      );

    await Promise.all([tarea('a'), tarea('b'), tarea('c')]);

    expect(maximoDentro).toBe(1);
    for (let i = 0; i < eventos.length; i += 2) {
      expect(eventos[i]).toMatch(/^entra /);
      expect(eventos[i + 1]).toBe(eventos[i].replace('entra', 'sale'));
    }
    expect(eventos).toHaveLength(6);
    expect(existsSync(rutaLock)).toBe(false);
  });

  it('roba un lock cuyo PID ya no existe', async () => {
    await writeFile(rutaLock, String(pidMuerto()));
    let ejecutada = false;

    await conLock(rutaSpec, async () => {
      ejecutada = true;
      expect(await readFile(rutaLock, 'utf8')).toBe(String(process.pid));
    });

    expect(ejecutada).toBe(true);
    expect(existsSync(rutaLock)).toBe(false);
  });

  it('con un PID vivo espera y, pasado el máximo, lanza un error claro', async () => {
    await writeFile(rutaLock, String(process.pid));
    let ejecutada = false;
    const inicio = Date.now();

    await expect(
      conLock(
        rutaSpec,
        () => {
          ejecutada = true;
        },
        { esperaMaximaMs: 300, reintentoMs: 20 },
      ),
    ).rejects.toThrow(/lock.*spec\.json\.lock.*300 ms/s);

    expect(Date.now() - inicio).toBeGreaterThanOrEqual(290);
    expect(ejecutada).toBe(false);
    // El lock de otro no se toca.
    expect(await readFile(rutaLock, 'utf8')).toBe(String(process.pid));
  });

  it('entra en cuanto el dueño libera el lock mientras espera', async () => {
    await writeFile(rutaLock, String(process.pid));
    setTimeout(() => void rm(rutaLock), 100);

    await conLock(rutaSpec, () => undefined, {
      esperaMaximaMs: 2000,
      reintentoMs: 10,
    });

    expect(existsSync(rutaLock)).toBe(false);
  });

  it('borra el lock si fn lanza y relanza su error', async () => {
    await expect(
      conLock(rutaSpec, () => {
        throw new Error('fallo de fn');
      }),
    ).rejects.toThrow('fallo de fn');

    expect(existsSync(rutaLock)).toBe(false);

    // Y se puede volver a tomar.
    await expect(conLock(rutaSpec, () => 'ok')).resolves.toBe('ok');
  });

  it('borra el lock si fn asíncrona rechaza', async () => {
    await expect(
      conLock(rutaSpec, async () => {
        await esperar(5);
        throw new Error('rechazo');
      }),
    ).rejects.toThrow('rechazo');

    expect(existsSync(rutaLock)).toBe(false);
  });
});
