import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
  conHost,
  conToken,
} from './helpers/token.js';

const fixtures = join(import.meta.dirname, 'fixtures');
const specFixture = join(fixtures, 'banco-cuentas', 'spec.json');
const frontFixture = join(fixtures, 'front');
const indexFixture = readFileSync(join(frontFixture, 'index.html'), 'utf8');
const mainFixture = readFileSync(join(frontFixture, 'main.js'), 'utf8');

const META = `<meta name="hm-token" content="${TOKEN_DE_PRUEBA}">`;

describe('Front servido por el back (e2e)', () => {
  let carpeta: string;
  let ruta: string;
  const apps: INestApplication[] = [];

  /** La app entera con el front en la carpeta que se diga. */
  async function crearApp(front: string): Promise<INestApplication> {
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
          front,
        ),
      )
      // Nunca se manda un prompt real a herdr.
      .overrideProvider(HerdrService)
      .useValue({ enviar: vi.fn().mockResolvedValue({}), agente: vi.fn() })
      .compile();
    const app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    apps.push(app);
    return app;
  }

  beforeAll(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'hm-front-e2e-'));
    ruta = join(carpeta, 'spec.json');
    copyFileSync(specFixture, ruta);
  });

  afterAll(async () => {
    await Promise.all(apps.map((a) => a.close()));
    rmSync(carpeta, { recursive: true, force: true });
  });

  describe('con el front compilado', () => {
    let app: INestApplication;

    beforeAll(async () => {
      app = await crearApp(frontFixture);
    });

    it.each(['/', '/index.html', '/datos/entidades', '/a/b/c/d', '/sin.punto'])(
      '%s da el index.html con el meta del token dentro del head, sin pedir token',
      async (url) => {
        const res = await conHost(app).get(url).expect(200);

        expect(res.headers['content-type']).toMatch(/text\/html/);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.text).not.toBe(indexFixture);
        expect(res.text).toBe(
          indexFixture.replace('<head>', `<head>\n    ${META}`),
        );
        expect(res.text.indexOf(META)).toBeGreaterThan(
          res.text.indexOf('<head>'),
        );
        expect(res.text.indexOf(META)).toBeLessThan(
          res.text.indexOf('</head>'),
        );
      },
    );

    it('HEAD / responde 200 sin cuerpo', async () => {
      const res = await conHost(app).head('/').expect(200);

      expect(res.text).toBeUndefined();
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('no mezcla el token en lo que no es el index.html', async () => {
      const res = await conHost(app).get('/main.js').expect(200);

      expect(res.text).not.toContain(TOKEN_DE_PRUEBA);
    });

    it('/main.js da el fichero, sin token y sin no-store', async () => {
      const res = await conHost(app).get('/main.js').expect(200);

      expect(res.headers['content-type']).toMatch(/javascript/);
      expect(res.headers['cache-control']).not.toBe('no-store');
      expect(res.text).toBe(mainFixture);
    });

    it('un fichero ya descargado se revalida con If-None-Match (304)', async () => {
      const primera = await conHost(app).get('/main.js').expect(200);

      await conHost(app)
        .get('/main.js')
        .set('If-None-Match', primera.headers.etag as string)
        .expect(304);
    });

    it.each(['/%2e%2e/spec.json', '/..%2fbanco-cuentas/spec.json', '/.oculto'])(
      'la ruta %s no sale de la carpeta del front: da el index.html',
      async (url) => {
        const res = await conHost(app).get(url).expect(200);

        expect(res.text).toContain(META);
        expect(res.text).not.toContain('"proyecto"');
      },
    );

    describe('/api sigue siendo la API', () => {
      it('/api/no-existe da 404 JSON, no el index.html', async () => {
        const res = await conToken(app).get('/api/no-existe').expect(404);

        expect(res.headers['content-type']).toMatch(/application\/json/);
        expect(res.body).toEqual({
          mensajes: ['Cannot GET /api/no-existe'],
        });
      });

      it.each(['/api', '/api/', '/api/a/b/c', '/api/index.html'])(
        '%s da 404 JSON aunque no se mande el token',
        async (url) => {
          const res = await conHost(app).get(url).expect(404);

          expect(res.headers['content-type']).toMatch(/application\/json/);
          expect(res.body.mensajes).toHaveLength(1);
          expect(res.text).not.toContain(TOKEN_DE_PRUEBA);
        },
      );

      it('un POST a una ruta que no existe es un 404 JSON, no el index.html', async () => {
        const res = await conToken(app).post('/api/no-existe').expect(404);

        expect(res.body.mensajes).toHaveLength(1);
        await conToken(app).post('/datos/entidades').send({}).expect(404);
      });

      it('los endpoints de la API siguen en /api y piden token', async () => {
        await conToken(app).get('/api/spec.json').expect(200);
        await conToken(app).get('/api/Agente').expect(200);
        await conHost(app).get('/api/spec.json').expect(401);
        // Sin prefijo no son la API: son páginas del front.
        const sinPrefijo = await conHost(app).get('/spec.json').expect(200);
        expect(sinPrefijo.text).toContain(META);
      });
    });

    describe('Host', () => {
      it.each(['/', '/datos/entidades', '/index.html', '/main.js'])(
        '%s con un Host ajeno responde 403 JSON: el token no sale',
        async (url) => {
          const res = await request(app.getHttpServer())
            .get(url)
            .set('Host', 'evil.com:3000')
            .expect(403);

          expect(res.headers['content-type']).toMatch(/application\/json/);
          expect(res.body).toEqual({
            mensajes: ['El Host no es el del servidor'],
          });
          expect(res.text).not.toContain(TOKEN_DE_PRUEBA);
        },
      );

      it('con el puerto efímero de supertest (Host no propio) responde 403', async () => {
        await request(app.getHttpServer()).get('/').expect(403);
      });

      it('acepta localhost:<puerto>', async () => {
        await request(app.getHttpServer())
          .get('/')
          .set('Host', `localhost:${PUERTO_DE_PRUEBA}`)
          .expect(200);
      });

      it('un Origin ajeno responde 403 también en la página', async () => {
        await conHost(app)
          .get('/')
          .set('Origin', 'http://evil.com')
          .expect(403);
        await conHost(app)
          .get('/')
          .set('Origin', `http://${HOST_DE_PRUEBA}`)
          .expect(200);
      });
    });
  });

  describe('sin el front compilado', () => {
    let app: INestApplication;

    beforeAll(async () => {
      app = await crearApp(join(carpeta, 'no-existe', 'browser'));
    });

    it.each(['/', '/datos/entidades', '/index.html'])(
      '%s dice que hay que compilar el front',
      async (url) => {
        const res = await conHost(app).get(url).expect(503);

        expect(res.headers['content-type']).toMatch(/text\/html/);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.text).toContain('cd lib/front && pnpm exec ng build');
        expect(res.text).not.toContain(TOKEN_DE_PRUEBA);
      },
    );

    it('la API sigue funcionando', async () => {
      await conToken(app).get('/api/spec.json').expect(200);
      await conToken(app).get('/api/no-existe').expect(404);
    });

    it('con un Host ajeno responde 403, no la página', async () => {
      await request(app.getHttpServer())
        .get('/')
        .set('Host', 'evil.com')
        .expect(403);
    });
  });
});
