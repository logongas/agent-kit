import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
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

type Mapa = Record<string, any>;

const HUELLA = 'a1b2c3d4';

/** La fecha local de hoy como AAAA-MM-DD, calculada aquí y no con el código del back. */
function hoy(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

describe('PATCH /api/vista (e2e)', () => {
  let carpeta: string;
  let ruta: string;
  let app: INestApplication;

  const leerTexto = () => readFileSync(ruta, 'utf8');
  const leerJson = () => JSON.parse(leerTexto()) as Mapa;
  const leerVista = () => leerJson()['vista'] as Mapa;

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

  const patch = (cuerpo: unknown) =>
    conToken(app)
      .patch('/api/vista')
      .send(cuerpo as object);

  async function pedirVersion(): Promise<string> {
    const res = await conToken(app).get('/api/spec/version').expect(200);
    return res.body.version;
  }

  /** Fija una fecha de modificación distinta (y anterior) para que la versión cambie seguro al escribir. */
  function envejecerFichero(): void {
    const fecha = new Date(1_700_000_000_000);
    utimesSync(ruta, fecha, fecha);
  }

  beforeEach(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'hm-vista-e2e-'));
    ruta = join(carpeta, 'spec.json');
    copyFileSync(fixture, ruta);
    envejecerFichero();
    app = await arrancar();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await app?.close();
    rmSync(carpeta, { recursive: true, force: true });
  });

  describe('cambios válidos', () => {
    it('revisado: guarda la huella con la fecha de hoy puesta por el back y devuelve {version}', async () => {
      const antes = await pedirVersion();

      const res = await patch({
        revisado: { 'R-01': { huella: HUELLA } },
      }).expect(200);

      expect(Object.keys(res.body)).toEqual(['version']);
      expect(leerVista()['revisado']['R-01']).toEqual({
        huella: HUELLA,
        fecha: hoy(),
      });
      expect(res.body.version).not.toBe(antes);
      expect(res.body.version).toBe(await pedirVersion());
      const { mtimeMs, size } = statSync(ruta);
      expect(res.body.version).toBe(`${mtimeMs}-${size}`);
    });

    it('revisado: la fecha es la de hoy del reloj del back (con el reloj fijado)', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2031, 0, 9, 23, 59, 0));

      await patch({ revisado: { 'CU-04': { huella: HUELLA } } }).expect(200);

      expect(leerVista()['revisado']['CU-04']).toEqual({
        huella: HUELLA,
        fecha: '2031-01-09',
      });
    });

    it('revisado: sustituye la marca anterior de la misma clave y no toca las demás', async () => {
      const antes = leerVista()['revisado'];

      await patch({ revisado: { 'CU-04': { huella: HUELLA } } }).expect(200);

      const despues = leerVista()['revisado'];
      expect(despues['CU-04']).toEqual({ huella: HUELLA, fecha: hoy() });
      const { 'CU-04': _a, ...restoAntes } = antes;
      const { 'CU-04': _d, ...restoDespues } = despues;
      expect(restoDespues).toEqual(restoAntes);
    });

    it('revisado: acepta claves de cada forma del patrón', async () => {
      const claves = [
        'seccion:Problema',
        'actor:Cliente',
        'accion:Cuenta.Crear',
        'estados:Cuenta',
        'flujo:CU-01',
        'diagrama:pantallas',
        'diagrama:entidades/Otro',
        'RN-03',
      ];
      const revisado = Object.fromEntries(
        claves.map((c) => [c, { huella: HUELLA }]),
      );

      await patch({ revisado }).expect(200);

      for (const clave of claves) {
        expect(leerVista()['revisado'][clave]).toEqual({
          huella: HUELLA,
          fecha: hoy(),
        });
      }
    });

    it('pendiente con texto: lo guarda tal cual y devuelve la versión nueva', async () => {
      const antes = await pedirVersion();

      const res = await patch({
        pendiente: {
          'Q-03': {
            huella: HUELLA,
            decision: 'corregido',
            texto: 'Mejor así',
          },
        },
      }).expect(200);

      expect(leerVista()['pendiente']['Q-03']).toEqual({
        huella: HUELLA,
        decision: 'corregido',
        texto: 'Mejor así',
      });
      expect(res.body.version).not.toBe(antes);
      expect(res.body.version).toBe(await pedirVersion());
    });

    it('pendiente sin texto: lo guarda sin la clave texto', async () => {
      await patch({
        pendiente: { 'S-03': { huella: HUELLA, decision: 'confirmado' } },
      }).expect(200);

      expect(leerVista()['pendiente']['S-03']).toEqual({
        huella: HUELLA,
        decision: 'confirmado',
      });
      expect(Object.keys(leerVista()['pendiente']['S-03'])).not.toContain(
        'texto',
      );
    });

    it.each(['confirmado', 'corregido', 'respondido'])(
      'pendiente: acepta la decisión %s',
      async (decision) => {
        await patch({
          pendiente: { 'S-05': { huella: HUELLA, decision } },
        }).expect(200);

        expect(leerVista()['pendiente']['S-05'].decision).toBe(decision);
      },
    );

    it('posiciones: reemplaza el mapa entero del diagrama (no lo fusiona)', async () => {
      const antes = await pedirVersion();
      expect(Object.keys(leerVista()['posiciones']['estados/Cuenta'])).toEqual([
        '__start',
        'Abierta',
        'Cerrada',
        '__end',
      ]);

      const res = await patch({
        posiciones: {
          'estados/Cuenta': {
            Abierta: { x: 10, y: -20 },
            __start: { x: 0, y: 0 },
          },
        },
      }).expect(200);

      expect(leerVista()['posiciones']['estados/Cuenta']).toEqual({
        Abierta: { x: 10, y: -20 },
        __start: { x: 0, y: 0 },
      });
      expect(res.body.version).not.toBe(antes);
      expect(res.body.version).toBe(await pedirVersion());
    });

    it('posiciones: no toca los otros diagramas', async () => {
      const otro =
        leerVista()['posiciones'][
          'diagramas-entidades/Cuentas y transferencias'
        ];

      await patch({
        posiciones: { 'estados/Cuenta': { Abierta: { x: 1, y: 2 } } },
      }).expect(200);

      expect(
        leerVista()['posiciones'][
          'diagramas-entidades/Cuentas y transferencias'
        ],
      ).toEqual(otro);
    });

    it('posiciones: crea un diagrama nuevo', async () => {
      await patch({
        posiciones: { 'diagramas-pantallas': { 'P-01': { x: 5, y: 6 } } },
      }).expect(200);

      expect(leerVista()['posiciones']['diagramas-pantallas']).toEqual({
        'P-01': { x: 5, y: 6 },
      });
    });

    it('varios mapas en un solo PATCH se guardan a la vez', async () => {
      await patch({
        revisado: { 'R-02': { huella: HUELLA } },
        pendiente: { 'S-02': { huella: HUELLA, decision: 'confirmado' } },
        posiciones: { 'estados/Otra': { A: { x: 1, y: 1 } } },
      }).expect(200);

      const vista = leerVista();
      expect(vista['revisado']['R-02']).toBeDefined();
      expect(vista['pendiente']['S-02']).toBeDefined();
      expect(vista['posiciones']['estados/Otra']).toEqual({
        A: { x: 1, y: 1 },
      });
    });

    it('lo que no aparece en el cuerpo no se toca, y el resto de spec.json queda igual', async () => {
      const original = JSON.parse(readFileSync(fixture, 'utf8')) as Mapa;

      await patch({ revisado: { 'R-01': { huella: HUELLA } } }).expect(200);

      const nuevo = leerJson();
      const { vista: vistaNueva, ...restoNuevo } = nuevo;
      const { vista: vistaOriginal, ...restoOriginal } = original;
      expect(restoNuevo).toEqual(restoOriginal);
      expect(Object.keys(nuevo)).toEqual(Object.keys(original));
      expect(vistaNueva['pendiente']).toEqual(vistaOriginal['pendiente']);
      expect(vistaNueva['posiciones']).toEqual(vistaOriginal['posiciones']);
    });

    it('responde con application/json', async () => {
      const res = await patch({
        revisado: { 'R-01': { huella: HUELLA } },
      }).expect(200);

      expect(res.headers['content-type']).toMatch(/application\/json/);
    });

    it('GET /api/spec.json tras el PATCH ve la vista nueva', async () => {
      await conToken(app).get('/api/spec.json').expect(200);

      await patch({
        revisado: { 'R-01': { huella: HUELLA } },
        pendiente: {
          'S-09': { huella: HUELLA, decision: 'respondido', texto: 'x' },
        },
      }).expect(200);

      const res = await conToken(app).get('/api/spec.json').expect(200);
      expect(res.body.vista).toEqual(leerVista());
      expect(res.body.vista.revisado['R-01']).toEqual({
        huella: HUELLA,
        fecha: hoy(),
      });
      expect(res.body.vista.pendiente['S-09']).toEqual({
        huella: HUELLA,
        decision: 'respondido',
        texto: 'x',
      });
    });

    it('dos PATCH seguidos dan versiones distintas y cada una es la que ve GET /api/spec/version', async () => {
      const primera = await patch({
        revisado: { 'R-01': { huella: HUELLA } },
      }).expect(200);
      expect(primera.body.version).toBe(await pedirVersion());

      const segunda = await patch({
        revisado: { 'R-02': { huella: HUELLA } },
      }).expect(200);

      expect(segunda.body.version).not.toBe(primera.body.version);
      expect(segunda.body.version).toBe(await pedirVersion());
      expect(leerVista()['revisado']['R-01']).toBeDefined();
      expect(leerVista()['revisado']['R-02']).toBeDefined();
    });

    it('PATCH simultáneos no se pisan: se guardan todos', async () => {
      const respuestas = await Promise.all(
        ['R-01', 'R-02', 'R-03', 'R-04', 'R-05'].map((clave) =>
          patch({ revisado: { [clave]: { huella: HUELLA } } }),
        ),
      );

      for (const res of respuestas) expect(res.status).toBe(200);
      for (const clave of ['R-01', 'R-02', 'R-03', 'R-04', 'R-05']) {
        expect(leerVista()['revisado'][clave]).toBeDefined();
      }
    });
  });

  describe('null borra', () => {
    it('revisado: null borra la clave y deja las demás', async () => {
      const antes = await pedirVersion();
      const otras = { ...leerVista()['revisado'] };
      delete otras['CU-04'];

      const res = await patch({ revisado: { 'CU-04': null } }).expect(200);

      expect(leerVista()['revisado']).not.toHaveProperty('CU-04');
      expect(leerVista()['revisado']).toEqual(otras);
      expect(res.body.version).not.toBe(antes);
      expect(res.body.version).toBe(await pedirVersion());
    });

    it('pendiente: null borra la clave y deja las demás', async () => {
      const otras = { ...leerVista()['pendiente'] };
      delete otras['S-01'];

      await patch({ pendiente: { 'S-01': null } }).expect(200);

      expect(leerVista()['pendiente']).not.toHaveProperty('S-01');
      expect(leerVista()['pendiente']).toEqual(otras);
    });

    it('posiciones: null borra el diagrama entero y deja los demás', async () => {
      await patch({ posiciones: { 'estados/Cuenta': null } }).expect(200);

      expect(leerVista()['posiciones']).not.toHaveProperty('estados/Cuenta');
      expect(leerVista()['posiciones']).toHaveProperty(
        'diagramas-entidades/Cuentas y transferencias',
      );
    });

    it('borrar no toca el resto de spec.json ni los otros mapas de la vista', async () => {
      const original = JSON.parse(readFileSync(fixture, 'utf8')) as Mapa;

      await patch({ revisado: { 'R-01': null, 'CU-04': null } }).expect(200);

      const nuevo = leerJson();
      const { vista: vistaNueva, ...restoNuevo } = nuevo;
      const { vista: vistaOriginal, ...restoOriginal } = original;
      expect(restoNuevo).toEqual(restoOriginal);
      expect(vistaNueva['pendiente']).toEqual(vistaOriginal['pendiente']);
      expect(vistaNueva['posiciones']).toEqual(vistaOriginal['posiciones']);
    });

    it('borrar una clave que no existe responde 200 y no cambia la vista', async () => {
      const antes = leerVista();

      await patch({ revisado: { 'R-77': null } }).expect(200);

      expect(leerVista()).toEqual(antes);
    });

    it('borrar todas las claves de un mapa lo deja como {}', async () => {
      await patch({ pendiente: { 'S-01': null, 'Q-02': null } }).expect(200);

      expect(leerVista()['pendiente']).toEqual({});
    });
  });

  describe('cuerpos inválidos: 400 con {mensajes}', () => {
    /** Responde 400 con {mensajes} de strings y no cambia el fichero. */
    async function esperar400(cuerpo: unknown): Promise<string[]> {
      const antesTexto = leerTexto();
      const versionAntes = await pedirVersion();

      const res = await patch(cuerpo).expect(400);

      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(Object.keys(res.body)).toEqual(['mensajes']);
      expect(Array.isArray(res.body.mensajes)).toBe(true);
      for (const mensaje of res.body.mensajes) {
        expect(typeof mensaje).toBe('string');
      }
      expect(leerTexto()).toBe(antesTexto);
      expect(await pedirVersion()).toBe(versionAntes);
      return res.body.mensajes;
    }

    /** Los mensajes que empiezan por la ruta dada. */
    const de = (mensajes: string[], ruta: string) =>
      mensajes.filter((m) => m.startsWith(`${ruta}:`));

    it.each([
      ['corta', 'abc'],
      ['con mayúsculas', 'ABCDEF12'],
      ['no hexadecimal', 'zzzzzzzz'],
      ['larga', 'a1b2c3d4e'],
    ])(
      'revisado: una huella %s da un mensaje con su ruta',
      async (_n, valor) => {
        const mensajes = await esperar400({
          revisado: { 'R-01': { huella: valor } },
        });

        expect(mensajes).toHaveLength(1);
        expect(de(mensajes, 'revisado.R-01.huella')).toHaveLength(1);
      },
    );

    it('revisado: una marca sin huella da 400', async () => {
      const mensajes = await esperar400({ revisado: { 'R-01': {} } });

      expect(de(mensajes, 'revisado.R-01.huella')).toHaveLength(1);
    });

    it('revisado: fecha en el cuerpo se rechaza (la pone el back)', async () => {
      const mensajes = await esperar400({
        revisado: { 'R-01': { huella: HUELLA, fecha: '2020-01-01' } },
      });

      expect(mensajes).toHaveLength(1);
      expect(mensajes[0]).toMatch(/^revisado\.R-01: /);
      expect(mensajes[0]).toMatch(/fecha/);
    });

    it('pendiente: una decisión desconocida da un mensaje con la ruta de la decisión', async () => {
      const mensajes = await esperar400({
        pendiente: { 'S-01': { huella: HUELLA, decision: 'aceptado' } },
      });

      expect(mensajes).toHaveLength(1);
      expect(de(mensajes, 'pendiente.S-01.decision')).toHaveLength(1);
    });

    it('pendiente: huella mal da un mensaje con la ruta de la huella', async () => {
      const mensajes = await esperar400({
        pendiente: { 'S-01': { huella: 'xx', decision: 'confirmado' } },
      });

      expect(de(mensajes, 'pendiente.S-01.huella')).toHaveLength(1);
    });

    it('pendiente: una clave extra dentro del pendiente da 400', async () => {
      const mensajes = await esperar400({
        pendiente: {
          'S-01': {
            huella: HUELLA,
            decision: 'confirmado',
            fecha: '2020-01-01',
          },
        },
      });

      expect(mensajes).toHaveLength(1);
      expect(mensajes[0]).toMatch(/^pendiente\.S-01: /);
    });

    it.each(['R-01', 'S-1', 'Q-001', 's-01', 'X'])(
      'pendiente: la clave %j (fuera del patrón S-nn/Q-nn) da 400',
      async (clave) => {
        const mensajes = await esperar400({
          pendiente: { [clave]: { huella: HUELLA, decision: 'confirmado' } },
        });

        expect(mensajes).toHaveLength(1);
        expect(mensajes[0].startsWith(`pendiente.${clave}: `)).toBe(true);
      },
    );

    it.each(['R-1', 'seccion:', 'diagrama:estados', 'cualquiera'])(
      'revisado: la clave %j (fuera del patrón) da 400',
      async (clave) => {
        const mensajes = await esperar400({
          revisado: { [clave]: { huella: HUELLA } },
        });

        expect(mensajes).toHaveLength(1);
        expect(mensajes[0].startsWith(`revisado.${clave}: `)).toBe(true);
      },
    );

    it.each([
      'diagramas-estados',
      'diagramas-entidades/',
      'estados',
      'estados/',
      'Cuenta',
    ])('posiciones: la clave %j (fuera del patrón) da 400', async (clave) => {
      const mensajes = await esperar400({
        posiciones: { [clave]: { A: { x: 1, y: 2 } } },
      });

      expect(mensajes).toHaveLength(1);
      expect(mensajes[0].startsWith(`posiciones.${clave}: `)).toBe(true);
    });

    it('posiciones: x o y no enteros dan un mensaje por coordenada', async () => {
      const mensajes = await esperar400({
        posiciones: { 'estados/Cuenta': { A: { x: 1.5, y: '2' } } },
      });

      expect(mensajes).toHaveLength(2);
      expect(de(mensajes, 'posiciones.estados/Cuenta.A.x')).toHaveLength(1);
      expect(de(mensajes, 'posiciones.estados/Cuenta.A.y')).toHaveLength(1);
    });

    it('posiciones: un punto sin y y con z extra da 400', async () => {
      const mensajes = await esperar400({
        posiciones: { 'estados/Cuenta': { A: { x: 1, z: 2 } } },
      });

      expect(mensajes.length).toBeGreaterThanOrEqual(1);
      for (const m of mensajes) {
        expect(m).toMatch(/^posiciones\.estados\/Cuenta\.A/);
      }
    });

    it('posiciones: un nodo null da 400 (solo se puede borrar el diagrama)', async () => {
      const mensajes = await esperar400({
        posiciones: { 'estados/Cuenta': { Abierta: null } },
      });

      expect(de(mensajes, 'posiciones.estados/Cuenta.Abierta')).toHaveLength(1);
    });

    it('una clave extra en la raíz da 400 con un mensaje', async () => {
      const mensajes = await esperar400({
        revisado: { 'R-01': { huella: HUELLA } },
        extra: 1,
      });

      expect(mensajes).toHaveLength(1);
      expect(mensajes[0]).toMatch(/extra/);
    });

    it('un cuerpo con solo una clave extra da 400', async () => {
      const mensajes = await esperar400({ vista: {} });

      expect(mensajes.length).toBeGreaterThanOrEqual(1);
      expect(mensajes.join('\n')).toMatch(/vista/);
    });

    it('el cuerpo vacío {} da 400 con un mensaje', async () => {
      const mensajes = await esperar400({});

      expect(mensajes).toHaveLength(1);
      expect(mensajes[0]).toMatch(/revisado, pendiente o posiciones/);
    });

    it('sin cuerpo da 400', async () => {
      await esperar400(undefined);
    });

    it('un array como cuerpo da 400', async () => {
      await esperar400([{ revisado: { 'R-01': { huella: HUELLA } } }]);
    });

    it('un mapa que no es un objeto da 400 con la ruta del mapa', async () => {
      for (const mapa of ['revisado', 'pendiente', 'posiciones']) {
        const mensajes = await esperar400({ [mapa]: 'texto' });

        expect(de(mensajes, mapa)).toHaveLength(1);
      }
    });

    it('un mapa null da 400', async () => {
      await esperar400({ revisado: null });
    });

    it('un cuerpo que no es JSON válido da 400 y no cambia el fichero', async () => {
      const antes = leerTexto();

      const res = await conToken(app)
        .patch('/api/vista')
        .set('Content-Type', 'application/json')
        .send('{"revisado": ')
        .expect(400);

      expect(Object.keys(res.body)).toEqual(['mensajes']);
      expect(leerTexto()).toBe(antes);
    });

    it('varios errores a la vez dan un mensaje por cada campo malo', async () => {
      const mensajes = await esperar400({
        revisado: { 'R-01': { huella: 'mal' } },
        pendiente: { 'S-01': { huella: HUELLA, decision: 'nada' } },
        posiciones: { 'estados/Cuenta': { A: { x: 1.5, y: 2 } } },
      });

      expect(mensajes).toHaveLength(3);
      expect(de(mensajes, 'revisado.R-01.huella')).toHaveLength(1);
      expect(de(mensajes, 'pendiente.S-01.decision')).toHaveLength(1);
      expect(de(mensajes, 'posiciones.estados/Cuenta.A.x')).toHaveLength(1);
    });

    it('con un cambio válido y otro inválido no se aplica ninguno', async () => {
      const mensajes = await esperar400({
        revisado: { 'R-01': { huella: HUELLA } },
        pendiente: { 'S-01': { huella: 'mal', decision: 'confirmado' } },
      });

      expect(mensajes).toHaveLength(1);
      expect(leerVista()['revisado']).not.toHaveProperty('R-01');
    });
  });

  describe('__proto__', () => {
    /** Envía el texto tal cual: `JSON.stringify` no puede crear `__proto__` como clave propia. */
    const patchTexto = (texto: string) =>
      conToken(app)
        .patch('/api/vista')
        .set('Content-Type', 'application/json')
        .send(texto);

    it('una clave __proto__ en un mapa no contamina Object.prototype ni cambia el fichero', async () => {
      const antes = leerTexto();

      const res = await patchTexto(
        '{"revisado":{"R-01":{"huella":"a1b2c3d4"},"__proto__":{"huella":"a1b2c3d4"}}}',
      );

      // El pipe de Nest quita `__proto__` del cuerpo antes de validar.
      expect(res.status).toBe(200);
      expect(({} as Mapa)['huella']).toBeUndefined();
      expect(Object.prototype).not.toHaveProperty('huella');
      expect(leerTexto()).not.toContain('__proto__');
      expect(leerVista()['revisado']['R-01']).toEqual({
        huella: HUELLA,
        fecha: hoy(),
      });
      expect(leerTexto()).not.toBe(antes);
    });

    it('un cuerpo que solo trae __proto__ no cambia el fichero (400 por vacío)', async () => {
      const antes = leerTexto();

      const res = await patchTexto(
        '{"__proto__":{"revisado":{"R-01":{"huella":"a1b2c3d4"}}}}',
      );

      expect(res.status).toBe(400);
      expect(Object.keys(res.body)).toEqual(['mensajes']);
      expect(leerTexto()).toBe(antes);
      expect(Object.prototype).not.toHaveProperty('revisado');
    });

    it('un nodo __proto__ dentro de posiciones no contamina ni rompe', async () => {
      const res = await patchTexto(
        '{"posiciones":{"estados/Cuenta":{"__proto__":{"x":1,"y":2},"Abierta":{"x":3,"y":4}}}}',
      );

      expect(res.status).toBe(200);
      expect(({} as Mapa)['x']).toBeUndefined();
      expect(Object.prototype).not.toHaveProperty('x');
      expect(leerVista()['posiciones']['estados/Cuenta']).toEqual({
        Abierta: { x: 3, y: 4 },
      });
    });

    it('un __proto__ extra en la raíz con un cambio válido no impide guardarlo', async () => {
      const res = await patchTexto(
        '{"__proto__":{"polluted":true},"revisado":{"R-01":{"huella":"a1b2c3d4"}}}',
      );

      expect(res.status).toBe(200);
      expect(({} as Mapa)['polluted']).toBeUndefined();
      expect(leerVista()['revisado']['R-01']).toBeDefined();
    });

    it('la app sigue respondiendo con normalidad después', async () => {
      await patchTexto('{"revisado":{"__proto__":{"huella":"a1b2c3d4"}}}');

      await patch({ revisado: { 'R-02': { huella: HUELLA } } }).expect(200);
      await conToken(app).get('/api/spec.json').expect(200);
    });
  });
});
