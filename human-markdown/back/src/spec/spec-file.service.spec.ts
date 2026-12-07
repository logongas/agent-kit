import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  mkdtempSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MockInstance } from 'vitest';
import { ArranqueConfig } from '../config/arranque.config.js';
import { ArranqueConfigModule } from '../config/arranque-config.module.js';
import { SpecFileService } from './spec-file.service.js';
import { SpecModule } from './spec.module.js';

describe('SpecFileService', () => {
  let carpeta: string;
  let ruta: string;
  let servicio: SpecFileService;

  /** Escribe el fichero y le pone una fecha de modificación distinta de la anterior. */
  function escribir(texto: string, segundos: number): void {
    writeFileSync(ruta, texto);
    const fecha = new Date(1_700_000_000_000 + segundos * 1000);
    utimesSync(ruta, fecha, fecha);
  }

  function crear(): SpecFileService {
    return new SpecFileService(
      new ArranqueConfig(ruta, 'w1:p1', 3000, 'token', '/tmp/front'),
    );
  }

  let aviso: MockInstance;

  beforeEach(() => {
    aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    carpeta = mkdtempSync(join(tmpdir(), 'hm-spec-file-'));
    ruta = join(carpeta, 'spec.json');
    servicio = crear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(carpeta, { recursive: true, force: true });
  });

  it('lee el JSON y da la versión <mtimeMs>-<size>', async () => {
    escribir('{"resumen":"uno"}', 1);
    const { mtimeMs, size } = statSync(ruta);

    const leido = await servicio.leer();

    expect(leido.json).toEqual({ resumen: 'uno' });
    expect(leido.version).toBe(`${mtimeMs}-${size}`);
    expect(await servicio.version()).toBe(leido.version);
  });

  it('la versión cambia al reescribir con otra fecha aunque el tamaño sea igual', async () => {
    escribir('{"resumen":"uno"}', 1);
    const antes = await servicio.leer();

    escribir('{"resumen":"dos"}', 2);
    const despues = await servicio.leer();

    expect(despues.json).toEqual({ resumen: 'dos' });
    expect(despues.version).not.toBe(antes.version);
  });

  it('la versión cambia al reescribir con otro tamaño aunque la fecha sea igual', async () => {
    escribir('{"resumen":"uno"}', 1);
    const antes = await servicio.leer();

    escribir('{"resumen":"uno y más"}', 1);
    const despues = await servicio.leer();

    expect(despues.json).toEqual({ resumen: 'uno y más' });
    expect(despues.version).not.toBe(antes.version);
  });

  it('sin cambios no vuelve a leer ni a parsear', async () => {
    const texto = '{"resumen":"uno"}';
    escribir(texto, 1);
    const primera = await servicio.leer();

    const parse = vi.spyOn(JSON, 'parse');
    const segunda = await servicio.leer();
    const tercera = await servicio.leer();

    expect(parse).not.toHaveBeenCalledWith(texto);
    expect(segunda).toBe(primera);
    expect(tercera).toBe(primera);
  });

  it('con cambios vuelve a parsear una sola vez', async () => {
    escribir('{"resumen":"uno"}', 1);
    await servicio.leer();
    const nuevo = '{"resumen":"dos"}';
    escribir(nuevo, 2);

    const parse = vi.spyOn(JSON, 'parse');
    await servicio.leer();
    await servicio.leer();

    expect(parse.mock.calls.filter(([texto]) => texto === nuevo)).toHaveLength(
      1,
    );
  });

  it('un fichero con JSON a medias devuelve la última versión buena con su versión', async () => {
    escribir('{"resumen":"uno"}', 1);
    const buena = await servicio.leer();

    escribir('{"resumen":"do', 2);
    const leido = await servicio.leer();

    expect(leido).toEqual(buena);
    expect(await servicio.version()).toBe(buena.version);
  });

  it('avisa en el log una vez por fallo, no en cada consulta', async () => {
    escribir('{"resumen":"uno"}', 1);
    await servicio.leer();
    escribir('{"resumen":"do', 2);

    await servicio.leer();
    await servicio.leer();
    await servicio.leer();

    expect(aviso).toHaveBeenCalledTimes(1);
  });

  it('un fichero vacío (escritura recién empezada) devuelve la última buena', async () => {
    escribir('{"resumen":"uno"}', 1);
    const buena = await servicio.leer();

    escribir('', 2);

    expect(await servicio.leer()).toEqual(buena);
  });

  it('un JSON válido que no es un objeto no cuenta como bueno', async () => {
    escribir('{"resumen":"uno"}', 1);
    const buena = await servicio.leer();

    for (const [i, texto] of ['[]', 'null', '42', '"texto"'].entries()) {
      escribir(texto, 2 + i);
      expect(await servicio.leer()).toEqual(buena);
    }
  });

  it('el fichero a medias no se vuelve a parsear mientras no cambie', async () => {
    escribir('{"resumen":"uno"}', 1);
    await servicio.leer();
    const roto = '{"resumen":"do';
    escribir(roto, 2);
    await servicio.leer();

    const parse = vi.spyOn(JSON, 'parse');
    await servicio.leer();

    expect(parse).not.toHaveBeenCalledWith(roto);
  });

  it('cuando el fichero se completa, devuelve el nuevo con su versión', async () => {
    escribir('{"resumen":"uno"}', 1);
    const buena = await servicio.leer();
    escribir('{"resumen":"do', 2);
    await servicio.leer();

    escribir('{"resumen":"dos"}', 3);
    const leido = await servicio.leer();

    expect(leido.json).toEqual({ resumen: 'dos' });
    expect(leido.version).not.toBe(buena.version);
  });

  it('si el fichero desaparece devuelve la última buena', async () => {
    escribir('{"resumen":"uno"}', 1);
    const buena = await servicio.leer();

    rmSync(ruta);

    expect(await servicio.leer()).toEqual(buena);
  });

  describe('sin ninguna versión buena', () => {
    it('con JSON a medias lanza 503 con un mensaje claro', async () => {
      escribir('{"resumen":"do', 1);

      const error = await servicio.leer().catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getStatus()).toBe(503);
      expect((error as Error).message).toContain(ruta);
      expect((error as Error).message).toContain('no hay una versión buena');
    });

    it('con el fichero inexistente lanza 503', async () => {
      await expect(servicio.leer()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      await expect(servicio.version()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('lanza 503 también en la segunda lectura del mismo fichero roto', async () => {
      escribir('{', 1);
      await expect(servicio.leer()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      await expect(servicio.leer()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('en cuanto el fichero es bueno, lo lee', async () => {
      escribir('{', 1);
      await expect(servicio.leer()).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );

      escribir('{"resumen":"uno"}', 2);

      expect((await servicio.leer()).json).toEqual({ resumen: 'uno' });
    });
  });

  describe('invalidar', () => {
    it('fuerza la relectura aunque fecha y tamaño no hayan cambiado', async () => {
      escribir('{"resumen":"uno"}', 1);
      const antes = await servicio.leer();

      // Mismo tamaño y misma fecha: solo `invalidar()` hace que se note.
      escribir('{"resumen":"dos"}', 1);
      expect(await servicio.leer()).toBe(antes);

      servicio.invalidar();
      const despues = await servicio.leer();

      expect(despues.json).toEqual({ resumen: 'dos' });
    });

    it('si la relectura coge el fichero a medias conserva la última buena', async () => {
      escribir('{"resumen":"uno"}', 1);
      const buena = await servicio.leer();
      servicio.invalidar();
      escribir('{"resumen":', 2);

      expect(await servicio.leer()).toEqual(buena);
    });

    it('antes de leer nada no hace nada', async () => {
      servicio.invalidar();
      escribir('{"resumen":"uno"}', 1);

      expect((await servicio.leer()).json).toEqual({ resumen: 'uno' });
    });
  });

  describe('SpecModule', () => {
    it('exporta SpecFileService, que se crea con la ArranqueConfig', async () => {
      escribir('{"resumen":"uno"}', 1);
      const modulo = await Test.createTestingModule({ imports: [SpecModule] })
        .overrideProvider(ArranqueConfig)
        .useValue(new ArranqueConfig(ruta, 'w1:p1', 3000, 'token', '/tmp/f'))
        .compile();

      const desdeModulo = modulo.get(SpecFileService);

      expect((await desdeModulo.leer()).json).toEqual({ resumen: 'uno' });
      expect(Reflect.getMetadata('exports', SpecModule)).toContain(
        SpecFileService,
      );
      expect(Reflect.getMetadata('imports', SpecModule)).toContain(
        ArranqueConfigModule,
      );
      await modulo.close();
    });
  });
});
