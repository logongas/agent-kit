import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { conToken } from './helpers/token.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ArranqueConfig } from '../src/config/arranque.config.js';

const configDePrueba = new ArranqueConfig(
  '/tmp/spec.json',
  'w1:p1',
  3000,
  'token-de-prueba',
  '/tmp/front',
);

describe('App (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ArranqueConfig)
      .useValue(configDePrueba)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/no-existe responde 404', async () => {
    await conToken(app).get('/api/no-existe').expect(404);
  });
});
