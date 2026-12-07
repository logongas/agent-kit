import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ArranqueConfig } from '../src/config/arranque.config.js';
import { HerdrService } from '../src/peticion/herdr.service.js';
import {
  PUERTO_DE_PRUEBA,
  TOKEN_DE_PRUEBA,
  conHost,
  conToken,
} from './helpers/token.js';

const fixture = join(
  import.meta.dirname,
  'fixtures',
  'banco-cuentas',
  'spec.json',
);

describe('Token de /api (e2e)', () => {
  let carpeta: string;
  let app: INestApplication;
  const enviar = vi.fn();
  const agente = vi.fn();

  beforeAll(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'hm-seguridad-e2e-'));
    const ruta = join(carpeta, 'spec.json');
    copyFileSync(fixture, ruta);
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ArranqueConfig)
      .useValue(
        new ArranqueConfig(
          ruta,
          'w1:p1',
          PUERTO_DE_PRUEBA,
          TOKEN_DE_PRUEBA,
          '/tmp/front',
        ),
      )
      // Nunca se manda un prompt real a herdr.
      .overrideProvider(HerdrService)
      .useValue({ enviar, agente })
      .compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(carpeta, { recursive: true, force: true });
  });

  beforeEach(() => {
    enviar.mockReset();
    agente.mockReset();
    enviar.mockResolvedValue({});
  });

  /** Cada endpoint de /api, con un cuerpo válido y el status que da con token. */
  const endpoints = [
    { metodo: 'get', ruta: '/api/spec.json', cuerpo: undefined, ok: 200 },
    { metodo: 'get', ruta: '/api/spec/version', cuerpo: undefined, ok: 200 },
    {
      metodo: 'patch',
      ruta: '/api/vista',
      cuerpo: { revisado: { 'R-01': { huella: 'a1b2c3d4' } } },
      ok: 200,
    },
    {
      metodo: 'post',
      ruta: '/api/Peticion',
      cuerpo: { mensaje: 'hola' },
      ok: 200,
    },
    { metodo: 'get', ruta: '/api/Agente', cuerpo: undefined, ok: 200 },
  ] as const;

  const lanzar = (
    e: (typeof endpoints)[number],
    cabecera?: string,
  ): request.Test => {
    let r = conHost(app)[e.metodo](e.ruta);
    if (cabecera !== undefined) r = r.set('X-HM-Token', cabecera);
    return e.cuerpo ? r.send(e.cuerpo) : r;
  };

  describe.each(endpoints)('$metodo $ruta', (e) => {
    it('sin cabecera responde 401 con {mensajes}', async () => {
      const res = await lanzar(e).expect(401);

      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(res.body).toEqual({
        mensajes: ['Falta el token o no es válido'],
      });
    });

    it('con un token incorrecto responde 401 con {mensajes}', async () => {
      const res = await lanzar(e, 'otro-token').expect(401);

      expect(res.body).toEqual({
        mensajes: ['Falta el token o no es válido'],
      });
    });

    it('con un token de la misma longitud pero distinto responde 401', async () => {
      const casi = `${TOKEN_DE_PRUEBA.slice(0, -1)}X`;

      await lanzar(e, casi).expect(401);
    });

    it('con el token correcto responde lo de siempre', async () => {
      await lanzar(e, TOKEN_DE_PRUEBA).expect(e.ok);
    });
  });

  it('sin token no ejecuta nada: no llama a herdr', async () => {
    await conHost(app)
      .post('/api/Peticion')
      .send({ mensaje: 'hola' })
      .expect(401);

    expect(enviar).not.toHaveBeenCalled();
  });

  it('el token se comprueba antes que el cuerpo: sin token un cuerpo inválido es 401, no 400', async () => {
    await conHost(app).post('/api/Peticion').send({ mensaje: '' }).expect(401);
  });

  it('con token, un cuerpo inválido sigue siendo 400', async () => {
    await conToken(app).post('/api/Peticion').send({ mensaje: '' }).expect(400);
  });

  it('no se puede esquivar cambiando mayúsculas en la ruta', async () => {
    await conHost(app).get('/API/spec.json').expect(401);
    await conHost(app).get('/api/SPEC.JSON').expect(401);
  });

  it('los datos de la respuesta con token son los de siempre', async () => {
    const res = await conToken(app).get('/api/Agente').expect(200);

    expect(res.body).toEqual({ panel: 'w1:p1' });
  });

  it('una ruta de /api que no existe sigue siendo 404', async () => {
    await conToken(app).get('/api/no-existe').expect(404);
  });
});
