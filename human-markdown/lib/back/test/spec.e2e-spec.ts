import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { conToken } from './helpers/token.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ArranqueConfig } from '../src/config/arranque.config.js';

const fixture = join(
  import.meta.dirname,
  'fixtures',
  'banco-cuentas',
  'spec.json',
);

describe('GET /api/spec.json (e2e)', () => {
  let carpeta: string;
  let ruta: string;
  let app: INestApplication;

  /** Escribe el fichero con una fecha de modificación distinta de la anterior. */
  function escribir(texto: string, segundos: number): void {
    writeFileSync(ruta, texto);
    const fecha = new Date(1_700_000_000_000 + segundos * 1000);
    utimesSync(ruta, fecha, fecha);
  }

  async function arrancar(): Promise<INestApplication> {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ArranqueConfig)
      .useValue(
        new ArranqueConfig(
          ruta,
          'w1:p1',
          3000,
          'token-de-prueba',
          '/tmp/front',
        ),
      )
      .compile();
    const nueva = moduleFixture.createNestApplication();
    configureApp(nueva);
    await nueva.init();
    return nueva;
  }

  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'hm-spec-e2e-'));
    ruta = join(carpeta, 'spec.json');
  });

  afterEach(async () => {
    await app?.close();
    rmSync(carpeta, { recursive: true, force: true });
  });

  it('responde 200 con el JSON del fichero y Cache-Control: no-store', async () => {
    copyFileSync(fixture, ruta);
    app = await arrancar();

    const res = await conToken(app).get('/api/spec.json').expect(200);

    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual(JSON.parse(readFileSync(fixture, 'utf8')));
  });

  it('tras reescribir el fichero devuelve lo nuevo', async () => {
    copyFileSync(fixture, ruta);
    app = await arrancar();
    await conToken(app).get('/api/spec.json').expect(200);

    escribir('{"resumen":"nuevo"}', 1);

    const res = await conToken(app).get('/api/spec.json').expect(200);
    expect(res.body).toEqual({ resumen: 'nuevo' });
  });

  it('con el fichero a medias devuelve lo anterior', async () => {
    escribir('{"resumen":"bueno"}', 1);
    app = await arrancar();
    await conToken(app).get('/api/spec.json').expect(200);

    escribir('{"resumen":"a me', 2);

    const res = await conToken(app).get('/api/spec.json').expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ resumen: 'bueno' });
  });

  it('sin ningún fichero válido responde 503 con {mensajes}', async () => {
    escribir('{"resumen":"a me', 1);
    app = await arrancar();

    const res = await conToken(app).get('/api/spec.json').expect(503);

    expect(Object.keys(res.body)).toEqual(['mensajes']);
    expect(res.body.mensajes).toHaveLength(1);
    expect(typeof res.body.mensajes[0]).toBe('string');
  });

  it('con el fichero borrado y sin versión buena anterior responde 503', async () => {
    app = await arrancar();

    const res = await conToken(app).get('/api/spec.json').expect(503);

    expect(Array.isArray(res.body.mensajes)).toBe(true);
  });
});

describe('GET /api/spec/version (e2e)', () => {
  let carpeta: string;
  let ruta: string;
  let app: INestApplication;

  /** Escribe el fichero con una fecha de modificación distinta de la anterior. */
  function escribir(texto: string, segundos: number): void {
    writeFileSync(ruta, texto);
    const fecha = new Date(1_700_000_000_000 + segundos * 1000);
    utimesSync(ruta, fecha, fecha);
  }

  async function arrancar(): Promise<INestApplication> {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ArranqueConfig)
      .useValue(
        new ArranqueConfig(
          ruta,
          'w1:p1',
          3000,
          'token-de-prueba',
          '/tmp/front',
        ),
      )
      .compile();
    const nueva = moduleFixture.createNestApplication();
    configureApp(nueva);
    await nueva.init();
    return nueva;
  }

  async function pedirVersion(): Promise<string> {
    const res = await conToken(app).get('/api/spec/version').expect(200);
    expect(Object.keys(res.body)).toEqual(['version']);
    expect(typeof res.body.version).toBe('string');
    return res.body.version;
  }

  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'hm-spec-version-e2e-'));
    ruta = join(carpeta, 'spec.json');
  });

  afterEach(async () => {
    await app?.close();
    rmSync(carpeta, { recursive: true, force: true });
  });

  it('responde 200 con {version} y Cache-Control: no-store', async () => {
    copyFileSync(fixture, ruta);
    app = await arrancar();

    const res = await conToken(app).get('/api/spec/version').expect(200);

    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['cache-control']).toBe('no-store');
    const { mtimeMs, size } = statSync(ruta);
    expect(res.body).toEqual({ version: `${mtimeMs}-${size}` });
  });

  it('dos llamadas sin cambios dan la misma versión', async () => {
    copyFileSync(fixture, ruta);
    app = await arrancar();

    const primera = await pedirVersion();
    const segunda = await pedirVersion();

    expect(segunda).toBe(primera);
  });

  it('tras reescribir el fichero la versión cambia', async () => {
    escribir('{"resumen":"uno"}', 1);
    app = await arrancar();
    const antes = await pedirVersion();

    escribir('{"resumen":"dos"}', 2);

    expect(await pedirVersion()).not.toBe(antes);
  });

  it('con el fichero a medias la versión no cambia', async () => {
    escribir('{"resumen":"bueno"}', 1);
    app = await arrancar();
    const antes = await pedirVersion();

    escribir('{"resumen":"a me', 2);

    const res = await conToken(app).get('/api/spec/version').expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.version).toBe(antes);
  });

  it('cuando el fichero a medias se completa la versión cambia', async () => {
    escribir('{"resumen":"bueno"}', 1);
    app = await arrancar();
    const antes = await pedirVersion();
    escribir('{"resumen":"a me', 2);
    await pedirVersion();

    escribir('{"resumen":"completo"}', 3);

    expect(await pedirVersion()).not.toBe(antes);
  });

  it('sin ningún fichero válido responde 503 con {mensajes}', async () => {
    escribir('{"resumen":"a me', 1);
    app = await arrancar();

    const res = await conToken(app).get('/api/spec/version').expect(503);

    expect(Object.keys(res.body)).toEqual(['mensajes']);
    expect(res.body.mensajes).toHaveLength(1);
    expect(typeof res.body.mensajes[0]).toBe('string');
  });

  it('con el fichero inexistente y sin versión buena anterior responde 503', async () => {
    app = await arrancar();

    const res = await conToken(app).get('/api/spec/version').expect(503);

    expect(Array.isArray(res.body.mensajes)).toBe(true);
  });
});
