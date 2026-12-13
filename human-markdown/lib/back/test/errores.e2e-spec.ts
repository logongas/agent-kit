import {
  Body,
  ConflictException,
  Controller,
  Get,
  Logger,
  Post,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { conToken } from './helpers/token.js';
import { z } from 'zod';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ArranqueConfig } from '../src/config/arranque.config.js';

const esquemaPrueba = z.object({
  nombre: z.string().min(1),
  revisado: z.record(z.string(), z.object({ huella: z.string() })),
});

/** Controller solo de test: no existe en la aplicación real. */
@Controller('prueba-errores')
class ControllerDePrueba {
  @Post('validar')
  validar(
    @Body({ schema: esquemaPrueba }) body: z.infer<typeof esquemaPrueba>,
  ) {
    return body;
  }

  @Get('conflicto')
  conflicto(): never {
    throw new ConflictException('x');
  }

  @Get('error')
  error(): never {
    throw new Error('detalle secreto que no debe llegar al cliente');
  }
}

const configDePrueba = new ArranqueConfig(
  '/tmp/spec.json',
  'w1:p1',
  3000,
  'token-de-prueba',
  '/tmp/front',
);

describe('Errores {mensajes} (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ControllerDePrueba],
    })
      .overrideProvider(ArranqueConfig)
      .useValue(configDePrueba)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('un cuerpo válido pasa la validación', async () => {
    const cuerpo = { nombre: 'a', revisado: { 'R-01': { huella: 'h' } } };

    const res = await conToken(app)
      .post('/api/prueba-errores/validar')
      .send(cuerpo)
      .expect(201);

    expect(res.body).toEqual(cuerpo);
  });

  it('un cuerpo inválido responde 400 con un mensaje por campo y su ruta', async () => {
    const res = await conToken(app)
      .post('/api/prueba-errores/validar')
      .send({ nombre: '', revisado: { 'R-01': { huella: 5 } } })
      .expect(400);

    expect(Object.keys(res.body)).toEqual(['mensajes']);
    expect(res.body.mensajes).toHaveLength(2);
    for (const mensaje of res.body.mensajes) {
      expect(typeof mensaje).toBe('string');
    }
    expect(res.body.mensajes.some((m: string) => m.startsWith('nombre'))).toBe(
      true,
    );
    expect(
      res.body.mensajes.some((m: string) =>
        m.startsWith('revisado.R-01.huella'),
      ),
    ).toBe(true);
  });

  it('ConflictException(x) responde 409 {mensajes:[x]}', async () => {
    const res = await conToken(app)
      .get('/api/prueba-errores/conflicto')
      .expect(409);

    expect(res.body).toEqual({ mensajes: ['x'] });
  });

  it('un Error genérico responde 500 genérico sin filtrar el detalle', async () => {
    const logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    const res = await conToken(app)
      .get('/api/prueba-errores/error')
      .expect(500);

    expect(logError).toHaveBeenCalledOnce();
    expect(res.body).toEqual({ mensajes: ['Error interno del servidor'] });
    expect(JSON.stringify(res.body)).not.toContain('secreto');
  });

  it('una ruta inexistente responde 404 con {mensajes} de strings', async () => {
    const res = await conToken(app).get('/api/no-existe').expect(404);

    expect(Object.keys(res.body)).toEqual(['mensajes']);
    expect(Array.isArray(res.body.mensajes)).toBe(true);
    expect(res.body.mensajes.length).toBeGreaterThan(0);
    for (const mensaje of res.body.mensajes) {
      expect(typeof mensaje).toBe('string');
    }
  });
});
