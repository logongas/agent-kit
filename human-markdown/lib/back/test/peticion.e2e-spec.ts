import {
  BadGatewayException,
  ConflictException,
  Logger,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { conToken } from './helpers/token.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ArranqueConfig } from '../src/config/arranque.config.js';
import { HerdrService } from '../src/peticion/herdr.service.js';

describe('POST /api/Peticion (e2e)', () => {
  let app: INestApplication;
  const enviar = vi.fn();
  const agente = vi.fn();

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ArranqueConfig)
      .useValue(
        new ArranqueConfig(
          '/tmp/spec.json',
          'w1:p1',
          3000,
          'token-de-prueba',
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
  });

  beforeEach(() => {
    enviar.mockReset();
    agente.mockReset();
    enviar.mockResolvedValue({});
  });

  const post = (cuerpo?: unknown) =>
    conToken(app)
      .post('/api/Peticion')
      .send(cuerpo as object);

  describe('éxito', () => {
    it('responde 200 con {} si herdr no devuelve nada y envía el mensaje al panel de la configuración', async () => {
      const res = await post({ mensaje: 'Cambia el R-01' }).expect(200);

      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(res.body).toEqual({});
      expect(enviar).toHaveBeenCalledExactlyOnceWith('w1:p1', 'Cambia el R-01');
    });

    it('responde 200 con {aviso} si herdr devuelve salida', async () => {
      enviar.mockResolvedValue({ aviso: 'Enviado al agente' });

      const res = await post({ mensaje: 'hola' }).expect(200);

      expect(res.body).toEqual({ aviso: 'Enviado al agente' });
    });

    it('usa el panel de la configuración aunque el cuerpo traiga otro', async () => {
      await post({ mensaje: 'hola', panel: 'w9:p9' }).expect(200);

      expect(enviar).toHaveBeenCalledExactlyOnceWith('w1:p1', 'hola');
    });

    it('manda el mensaje sin espacios a los lados y con sus saltos de línea', async () => {
      await post({ mensaje: '  línea 1\n\nlínea 2 \n' }).expect(200);

      expect(enviar).toHaveBeenCalledExactlyOnceWith(
        'w1:p1',
        'línea 1\n\nlínea 2',
      );
    });

    it('no llama a herdr agent get (solo a enviar)', async () => {
      await post({ mensaje: 'hola' }).expect(200);

      expect(agente).not.toHaveBeenCalled();
    });
  });

  describe('errores de herdr', () => {
    it('un 409 de HerdrService se responde 409 con {mensajes}', async () => {
      enviar.mockRejectedValue(
        new ConflictException('El agente está esperando un permiso'),
      );

      const res = await post({ mensaje: 'hola' }).expect(409);

      expect(res.body).toEqual({
        mensajes: ['El agente está esperando un permiso'],
      });
    });

    it('un 502 de HerdrService se responde 502 con el texto de herdr en {mensajes}', async () => {
      enviar.mockRejectedValue(new BadGatewayException('herdr: socket roto'));

      const res = await post({ mensaje: 'hola' }).expect(502);

      expect(res.body).toEqual({ mensajes: ['herdr: socket roto'] });
    });

    it('un error inesperado es un 500 genérico sin detalle', async () => {
      enviar.mockRejectedValue(new Error('detalle interno'));
      const logError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {});

      const res = await post({ mensaje: 'hola' }).expect(500);

      logError.mockRestore();
      expect(res.body).toEqual({ mensajes: ['Error interno del servidor'] });
    });
  });

  describe('cuerpos inválidos: 400 con {mensajes} y sin llamar a herdr', () => {
    async function esperar400(cuerpo: unknown): Promise<string[]> {
      const res = await post(cuerpo).expect(400);

      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(Object.keys(res.body)).toEqual(['mensajes']);
      for (const m of res.body.mensajes) expect(typeof m).toBe('string');
      expect(enviar).not.toHaveBeenCalled();
      return res.body.mensajes;
    }

    it('mensaje vacío', async () => {
      const mensajes = await esperar400({ mensaje: '' });

      expect(mensajes).toHaveLength(1);
      expect(mensajes[0]).toMatch(/^mensaje: /);
    });

    it('mensaje con solo espacios', async () => {
      const mensajes = await esperar400({ mensaje: '  \n\t ' });

      expect(mensajes).toHaveLength(1);
      expect(mensajes[0]).toMatch(/^mensaje: /);
    });

    it('sin mensaje', async () => {
      const mensajes = await esperar400({ panel: 'w1:p1' });

      expect(mensajes[0]).toMatch(/^mensaje: /);
    });

    it('mensaje que no es texto', async () => {
      const mensajes = await esperar400({ mensaje: 42 });

      expect(mensajes[0]).toMatch(/^mensaje: /);
    });

    it('sin cuerpo', async () => {
      await esperar400(undefined);
    });

    it('un array como cuerpo', async () => {
      await esperar400([{ mensaje: 'hola' }]);
    });

    it('un cuerpo que no es JSON válido', async () => {
      const res = await conToken(app)
        .post('/api/Peticion')
        .set('Content-Type', 'application/json')
        .send('{"mensaje": ')
        .expect(400);

      expect(Object.keys(res.body)).toEqual(['mensajes']);
      expect(enviar).not.toHaveBeenCalled();
    });
  });
});

describe('GET /api/Agente (e2e)', () => {
  let app: INestApplication;
  const enviar = vi.fn();
  const agente = vi.fn();

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ArranqueConfig)
      .useValue(
        new ArranqueConfig(
          '/tmp/spec.json',
          'w1:p1',
          3000,
          'token-de-prueba',
          '/tmp/front',
        ),
      )
      // Esta ruta no debe llamar nunca a herdr.
      .overrideProvider(HerdrService)
      .useValue({ enviar, agente })
      .compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('responde 200 con {panel} igual al de la configuración, sin llamar a herdr', async () => {
    const res = await conToken(app).get('/api/Agente').expect(200);

    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ panel: 'w1:p1' });
    expect(enviar).not.toHaveBeenCalled();
    expect(agente).not.toHaveBeenCalled();
  });
});
