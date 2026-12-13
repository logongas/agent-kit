import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ArranqueConfig } from '../src/config/arranque.config.js';
import { HerdrService } from '../src/peticion/herdr.service.js';
import {
  HOST_DE_PRUEBA,
  PUERTO_DE_PRUEBA,
  TOKEN_DE_PRUEBA,
  conToken,
} from './helpers/token.js';

const fixture = join(
  import.meta.dirname,
  'fixtures',
  'banco-cuentas',
  'spec.json',
);

describe('Host y Origin de /api (e2e)', () => {
  let carpeta: string;
  let app: INestApplication;
  const enviar = vi.fn();
  const agente = vi.fn();

  beforeAll(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'hm-origin-e2e-'));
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

  /** Cliente sin token y con el `Host` que se diga. */
  const conOtroHost = (host: string) =>
    request.agent(app.getHttpServer()).set('Host', host);

  describe('Host', () => {
    it.each(['evil.com', 'evil.com:3000', 'localhost.evil.com:3000'])(
      'un Host ajeno (%s) responde 403 con {mensajes}',
      async (host) => {
        const res = await request(app.getHttpServer())
          .get('/api/spec.json')
          .set('Host', host)
          .set('X-HM-Token', TOKEN_DE_PRUEBA)
          .expect(403);

        expect(res.headers['content-type']).toMatch(/application\/json/);
        expect(res.body).toEqual({
          mensajes: ['El Host no es el del servidor'],
        });
      },
    );

    it.each(['127.0.0.1', 'localhost', '127.0.0.1:3001', 'localhost:80'])(
      'un Host propio con el puerto equivocado o sin puerto (%s) responde 403',
      async (host) => {
        await request(app.getHttpServer())
          .get('/api/spec.json')
          .set('Host', host)
          .set('X-HM-Token', TOKEN_DE_PRUEBA)
          .expect(403);
      },
    );

    it.each(['127.0.0.1:3000', 'localhost:3000'])(
      'el Host %s pasa',
      async (host) => {
        await request(app.getHttpServer())
          .get('/api/spec.json')
          .set('Host', host)
          .set('X-HM-Token', TOKEN_DE_PRUEBA)
          .expect(200);
      },
    );

    it('el puerto efímero de supertest sin ajustar el Host no pasa (el guard no se relaja)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/spec.json')
        .set('X-HM-Token', TOKEN_DE_PRUEBA)
        .expect(403);

      expect(res.body.mensajes).toEqual(['El Host no es el del servidor']);
    });

    it('un Host ajeno no se salta el guard cambiando mayúsculas en la ruta', async () => {
      await request(app.getHttpServer())
        .get('/API/spec.json')
        .set('Host', 'evil.com')
        .set('X-HM-Token', TOKEN_DE_PRUEBA)
        .expect(403);
    });
  });

  describe('Origin', () => {
    it.each([
      'http://evil.com',
      'http://evil.com:3000',
      'http://127.0.0.1',
      'http://127.0.0.1:3001',
      'https://127.0.0.1:3000',
      'null',
    ])('un Origin ajeno (%s) responde 403 con {mensajes}', async (origin) => {
      const res = await conToken(app)
        .get('/api/spec.json')
        .set('Origin', origin)
        .expect(403);

      expect(res.body).toEqual({
        mensajes: ['El Origin no es el del servidor'],
      });
    });

    it.each(['http://127.0.0.1:3000', 'http://localhost:3000'])(
      'el Origin propio %s pasa',
      async (origin) => {
        await conToken(app)
          .get('/api/spec.json')
          .set('Origin', origin)
          .expect(200);
      },
    );

    it('sin Origin pasa', async () => {
      await conToken(app).get('/api/spec.json').expect(200);
    });

    it('un Origin propio no sirve con un Host ajeno', async () => {
      await request(app.getHttpServer())
        .get('/api/spec.json')
        .set('Host', 'evil.com:3000')
        .set('Origin', 'http://127.0.0.1:3000')
        .set('X-HM-Token', TOKEN_DE_PRUEBA)
        .expect(403);
    });

    it('un POST con Origin ajeno responde 403 y no llama a herdr', async () => {
      await conToken(app)
        .post('/api/Peticion')
        .set('Origin', 'http://evil.com')
        .send({ mensaje: 'hola' })
        .expect(403);

      expect(enviar).not.toHaveBeenCalled();
    });

    it('un POST con Origin propio llega a herdr (sustituido)', async () => {
      await conToken(app)
        .post('/api/Peticion')
        .set('Origin', 'http://localhost:3000')
        .send({ mensaje: 'hola' })
        .expect(200);

      expect(enviar).toHaveBeenCalledTimes(1);
    });
  });

  describe('orden de los guards', () => {
    it('un Host ajeno sin token responde 403, no 401 (Host/Origin antes que el token)', async () => {
      await conOtroHost('evil.com').get('/api/spec.json').expect(403);
    });

    it('un Origin ajeno sin token responde 403, no 401', async () => {
      await request(app.getHttpServer())
        .get('/api/spec.json')
        .set('Host', HOST_DE_PRUEBA)
        .set('Origin', 'http://evil.com')
        .expect(403);
    });

    it('Host y Origin propios sin token siguen siendo 401', async () => {
      await request(app.getHttpServer())
        .get('/api/spec.json')
        .set('Host', HOST_DE_PRUEBA)
        .set('Origin', 'http://127.0.0.1:3000')
        .expect(401);
    });
  });
});
