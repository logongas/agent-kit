import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MockInstance } from 'vitest';
import { main } from '../cli.js';
import { textoJson } from '../common/escritura-atomica.js';
import { ArranqueConfig } from '../config/arranque.config.js';
import { SpecValidatorService } from '../conversion/spec-validator.service.js';
import { SpecFileService } from '../spec/spec-file.service.js';
import { fechaHoy, VistaService, type CambiosVista } from './vista.service.js';

const FIXTURES = join(import.meta.dirname, '../../test/fixtures/banco-cuentas');
const JSON_ORO_TEXTO = await readFile(join(FIXTURES, 'spec.json'), 'utf8');
const JSON_ORO = JSON.parse(JSON_ORO_TEXTO) as Record<string, unknown>;

type Mapa = Record<string, unknown>;

/** Una huella válida para el schema (8 hex). */
const huella = (n: number): string => n.toString(16).padStart(8, '0');

describe('VistaService', () => {
  let carpeta: string;
  let ruta: string;
  let specFile: SpecFileService;
  let servicio: VistaService;

  const leerTexto = () => readFile(ruta, 'utf8');
  const leerJson = async () => JSON.parse(await leerTexto()) as Mapa;
  const leerVista = async () => (await leerJson())['vista'] as Mapa;
  const ficheros = async () => (await readdir(carpeta)).sort();
  const escribirJson = (valor: unknown) => writeFile(ruta, textoJson(valor));

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-vista-'));
    ruta = join(carpeta, 'spec.json');
    const config = new ArranqueConfig(ruta, 'w1:p1', 3000, 'token', '/tmp/f');
    specFile = new SpecFileService(config);
    servicio = new VistaService(config, specFile);
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    await rm(carpeta, { recursive: true, force: true });
  });

  describe('revisado', () => {
    beforeEach(() => {
      // Solo se falsea `Date`: el lock y el sistema de ficheros necesitan los timers reales.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 11, 7, 10, 30, 0));
    });

    it('guarda { huella, fecha: hoy } en una vista que ya existía', async () => {
      await escribirJson({ titulo: 'T', vista: { revisado: {} } });

      await servicio.aplicar({ revisado: { 'CU-04': { huella: 'aaaaaaaa' } } });

      expect(await leerVista()).toEqual({
        revisado: { 'CU-04': { huella: 'aaaaaaaa', fecha: '2026-12-07' } },
      });
    });

    it('la fecha la pone el back aunque quien llama mande otra', async () => {
      await escribirJson({ vista: {} });
      const cambios = {
        revisado: { 'CU-04': { huella: 'aaaaaaaa', fecha: '1999-01-01' } },
      } as CambiosVista;

      await servicio.aplicar(cambios);

      expect(((await leerVista())['revisado'] as Mapa)['CU-04']).toEqual({
        huella: 'aaaaaaaa',
        fecha: '2026-12-07',
      });
    });

    it('al volver a marcar una clave sustituye su huella y su fecha', async () => {
      await escribirJson({
        vista: {
          revisado: { 'CU-04': { huella: 'aaaaaaaa', fecha: '2020-01-02' } },
        },
      });

      await servicio.aplicar({ revisado: { 'CU-04': { huella: 'bbbbbbbb' } } });

      expect(((await leerVista())['revisado'] as Mapa)['CU-04']).toEqual({
        huella: 'bbbbbbbb',
        fecha: '2026-12-07',
      });
    });

    it('null borra la clave y deja las demás', async () => {
      await escribirJson({
        vista: {
          revisado: {
            'CU-04': { huella: 'aaaaaaaa', fecha: '2020-01-02' },
            'P-04': { huella: 'bbbbbbbb', fecha: '2020-01-03' },
          },
        },
      });

      await servicio.aplicar({ revisado: { 'CU-04': null } });

      expect((await leerVista())['revisado']).toEqual({
        'P-04': { huella: 'bbbbbbbb', fecha: '2020-01-03' },
      });
    });

    it('guarda y borra varias claves en la misma llamada', async () => {
      await escribirJson({
        vista: {
          revisado: { 'R-01': { huella: 'aaaaaaaa', fecha: '2020-01-02' } },
        },
      });

      await servicio.aplicar({
        revisado: {
          'R-01': null,
          'R-02': { huella: 'bbbbbbbb' },
          'R-03': { huella: 'cccccccc' },
        },
      });

      expect((await leerVista())['revisado']).toEqual({
        'R-02': { huella: 'bbbbbbbb', fecha: '2026-12-07' },
        'R-03': { huella: 'cccccccc', fecha: '2026-12-07' },
      });
    });

    it('la fecha es la local con mes y día de dos cifras', async () => {
      vi.setSystemTime(new Date(2027, 0, 5, 0, 0, 1));
      await escribirJson({ vista: {} });

      await servicio.aplicar({ revisado: { 'R-01': { huella: 'aaaaaaaa' } } });

      expect(((await leerVista())['revisado'] as Mapa)['R-01']).toEqual({
        huella: 'aaaaaaaa',
        fecha: '2027-01-05',
      });
    });

    it('fechaHoy() da AAAA-MM-DD de hoy, también a final de año y de día', () => {
      expect(fechaHoy()).toBe('2026-12-07');

      vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59));
      expect(fechaHoy()).toBe('2026-12-31');

      vi.setSystemTime(new Date(2028, 1, 29, 0, 0, 0));
      expect(fechaHoy()).toBe('2028-02-29');
    });
  });

  describe('pendiente', () => {
    it('guarda la decisión tal cual, con y sin texto', async () => {
      await escribirJson({ vista: {} });

      await servicio.aplicar({
        pendiente: {
          'S-01': { huella: 'aaaaaaaa', decision: 'confirmado' },
          'Q-02': {
            huella: 'bbbbbbbb',
            decision: 'respondido',
            texto: 'No se reabre',
          },
        },
      });

      expect((await leerVista())['pendiente']).toEqual({
        'S-01': { huella: 'aaaaaaaa', decision: 'confirmado' },
        'Q-02': {
          huella: 'bbbbbbbb',
          decision: 'respondido',
          texto: 'No se reabre',
        },
      });
    });

    it('al decidir otra vez sustituye la entrada entera (no queda el texto anterior)', async () => {
      await escribirJson({
        vista: {
          pendiente: {
            'S-01': {
              huella: 'aaaaaaaa',
              decision: 'corregido',
              texto: 'viejo',
            },
          },
        },
      });

      await servicio.aplicar({
        pendiente: { 'S-01': { huella: 'bbbbbbbb', decision: 'confirmado' } },
      });

      expect((await leerVista())['pendiente']).toEqual({
        'S-01': { huella: 'bbbbbbbb', decision: 'confirmado' },
      });
    });

    it('null borra la entrada y deja las demás', async () => {
      await escribirJson({
        vista: {
          pendiente: {
            'S-01': { huella: 'aaaaaaaa', decision: 'confirmado' },
            'Q-02': { huella: 'bbbbbbbb', decision: 'respondido', texto: 'x' },
          },
        },
      });

      await servicio.aplicar({ pendiente: { 'S-01': null } });

      expect((await leerVista())['pendiente']).toEqual({
        'Q-02': { huella: 'bbbbbbbb', decision: 'respondido', texto: 'x' },
      });
    });
  });

  describe('posiciones', () => {
    const inicial = {
      'estados/Cuenta': {
        Abierta: { x: 1, y: 2 },
        Cerrada: { x: 3, y: 4 },
      },
      'diagramas-entidades': { Cliente: { x: 10, y: 20 } },
    };

    it('guarda las posiciones de un diagrama nuevo', async () => {
      await escribirJson({ vista: {} });

      await servicio.aplicar({
        posiciones: { 'estados/Cuenta': { Abierta: { x: 1, y: 2 } } },
      });

      expect((await leerVista())['posiciones']).toEqual({
        'estados/Cuenta': { Abierta: { x: 1, y: 2 } },
      });
    });

    it('reemplaza el mapa entero de ese diagrama (no lo fusiona nodo a nodo) y no toca los otros', async () => {
      await escribirJson({ vista: { posiciones: inicial } });

      await servicio.aplicar({
        posiciones: { 'estados/Cuenta': { Abierta: { x: 50, y: 60 } } },
      });

      expect((await leerVista())['posiciones']).toEqual({
        'estados/Cuenta': { Abierta: { x: 50, y: 60 } },
        'diagramas-entidades': { Cliente: { x: 10, y: 20 } },
      });
    });

    it('null borra el diagrama y deja los demás', async () => {
      await escribirJson({ vista: { posiciones: inicial } });

      await servicio.aplicar({ posiciones: { 'estados/Cuenta': null } });

      expect((await leerVista())['posiciones']).toEqual({
        'diagramas-entidades': { Cliente: { x: 10, y: 20 } },
      });
    });
  });

  describe('lo que se conserva', () => {
    it('no toca lo que no viene en cambios (los otros mapas, sus claves y otros campos de vista)', async () => {
      const vista = {
        posiciones: { 'estados/Cuenta': { A: { x: 1, y: 2 } } },
        revisado: { 'R-01': { huella: 'aaaaaaaa', fecha: '2020-01-02' } },
        pendiente: { 'S-01': { huella: 'bbbbbbbb', decision: 'confirmado' } },
        otro: { cosa: 1 },
      };
      await escribirJson({ titulo: 'T', vista });

      await servicio.aplicar({
        pendiente: { 'Q-01': { huella: 'cccccccc', decision: 'confirmado' } },
      });

      expect(await leerVista()).toEqual({
        ...vista,
        pendiente: {
          'S-01': { huella: 'bbbbbbbb', decision: 'confirmado' },
          'Q-01': { huella: 'cccccccc', decision: 'confirmado' },
        },
      });
    });

    it('el resto del JSON queda igual, con el mismo orden de claves y la vista la última', async () => {
      await writeFile(ruta, JSON_ORO_TEXTO);

      await servicio.aplicar({
        revisado: { 'seccion:Resumen': { huella: huella(1) } },
        pendiente: { 'S-09': { huella: huella(2), decision: 'confirmado' } },
        posiciones: { 'estados/Cuenta': { Abierta: { x: 7, y: 8 } } },
      });

      const despues = await leerJson();
      expect(Object.keys(despues)).toEqual(Object.keys(JSON_ORO));
      expect(Object.keys(despues).at(-1)).toBe('vista');
      expect({ ...despues, vista: undefined }).toEqual({
        ...JSON_ORO,
        vista: undefined,
      });
      expect((await leerTexto()).endsWith('\n')).toBe(true);
    });

    it('el resto del JSON queda igual aunque la vista esté en medio (no cambia de sitio)', async () => {
      await escribirJson({ a: 1, vista: {}, z: [1, 2, { b: null }] });

      await servicio.aplicar({
        revisado: { 'R-01': { huella: 'aaaaaaaa' } },
      });

      const despues = await leerJson();
      expect(Object.keys(despues)).toEqual(['a', 'vista', 'z']);
      expect(despues['z']).toEqual([1, 2, { b: null }]);
    });

    it('con cambios vacíos reescribe el fichero sin alterar su contenido', async () => {
      await writeFile(ruta, JSON_ORO_TEXTO);

      const { version } = await servicio.aplicar({});

      expect(await leerTexto()).toBe(JSON_ORO_TEXTO);
      const { mtimeMs, size } = await stat(ruta);
      expect(version).toBe(`${mtimeMs}-${size}`);
    });

    it('con cambios vacíos y sin vista la crea vacía, como última clave', async () => {
      await escribirJson({ titulo: 'T' });

      await servicio.aplicar({});

      const despues = await leerJson();
      expect(despues).toEqual({ titulo: 'T', vista: {} });
      expect(Object.keys(despues)).toEqual(['titulo', 'vista']);
    });

    it('con mapas undefined no los crea', async () => {
      await escribirJson({ vista: {} });

      await servicio.aplicar({
        revisado: undefined,
        pendiente: undefined,
        posiciones: undefined,
      });

      expect(await leerVista()).toEqual({});
    });
  });

  describe('vista que falta o no es utilizable', () => {
    it('sin vista, la crea y queda como última clave', async () => {
      await escribirJson({ formato: 'x', titulo: 'T', resumen: 'R' });

      await servicio.aplicar({
        posiciones: { 'estados/Cuenta': { A: { x: 1, y: 2 } } },
      });

      const despues = await leerJson();
      expect(Object.keys(despues)).toEqual([
        'formato',
        'titulo',
        'resumen',
        'vista',
      ]);
      expect(despues['vista']).toEqual({
        posiciones: { 'estados/Cuenta': { A: { x: 1, y: 2 } } },
      });
    });

    it.each([
      ['null', null],
      ['un array', []],
      ['un texto', 'hola'],
      ['un número', 42],
      ['un booleano', true],
    ])('una vista que es %s se trata como vacía', async (_nombre, valor) => {
      await escribirJson({ titulo: 'T', vista: valor });

      await servicio.aplicar({ revisado: { 'R-01': { huella: 'aaaaaaaa' } } });

      expect(Object.keys(await leerVista())).toEqual(['revisado']);
      expect(((await leerVista())['revisado'] as Mapa)['R-01']).toMatchObject({
        huella: 'aaaaaaaa',
      });
    });

    it.each([
      ['null', null],
      ['un array', [1, 2]],
      ['un texto', 'hola'],
      ['un número', 42],
    ])('un mapa que es %s se trata como vacío', async (_nombre, valor) => {
      await escribirJson({
        vista: {
          revisado: valor,
          pendiente: valor,
          posiciones: valor,
        },
      });

      await servicio.aplicar({
        revisado: { 'R-01': { huella: 'aaaaaaaa' } },
        pendiente: { 'S-01': { huella: 'bbbbbbbb', decision: 'confirmado' } },
        posiciones: { 'estados/Cuenta': { A: { x: 1, y: 2 } } },
      });

      const vista = await leerVista();
      expect(Object.keys(vista['revisado'] as Mapa)).toEqual(['R-01']);
      expect(vista['pendiente']).toEqual({
        'S-01': { huella: 'bbbbbbbb', decision: 'confirmado' },
      });
      expect(vista['posiciones']).toEqual({
        'estados/Cuenta': { A: { x: 1, y: 2 } },
      });
    });

    it('un mapa que no es objeto y solo se borra queda como {}', async () => {
      await escribirJson({ vista: { revisado: [1, 2] } });

      await servicio.aplicar({ revisado: { 'R-01': null } });

      expect((await leerVista())['revisado']).toEqual({});
    });
  });

  describe('borrados', () => {
    it('null sobre una clave que no existe no falla ni cambia nada', async () => {
      const vista = {
        posiciones: { 'estados/Cuenta': { A: { x: 1, y: 2 } } },
        revisado: { 'R-01': { huella: 'aaaaaaaa', fecha: '2020-01-02' } },
        pendiente: { 'S-01': { huella: 'bbbbbbbb', decision: 'confirmado' } },
      };
      await escribirJson({ vista });

      await expect(
        servicio.aplicar({
          revisado: { 'R-99': null },
          pendiente: { 'Q-99': null },
          posiciones: { 'estados/NoExiste': null },
        }),
      ).resolves.toHaveProperty('version');

      expect(await leerVista()).toEqual(vista);
    });

    it('null sobre una clave que no existe, en un spec sin vista, no falla ni crea la clave', async () => {
      await escribirJson({ titulo: 'T' });

      await servicio.aplicar({ revisado: { 'R-99': null } });

      const vista = await leerVista();
      expect(vista['revisado'] ?? {}).toEqual({});
    });

    it('borrar la última entrada de cada mapa deja {}', async () => {
      await escribirJson({
        vista: {
          posiciones: { 'estados/Cuenta': { A: { x: 1, y: 2 } } },
          revisado: { 'R-01': { huella: 'aaaaaaaa', fecha: '2020-01-02' } },
          pendiente: { 'S-01': { huella: 'bbbbbbbb', decision: 'confirmado' } },
        },
      });

      await servicio.aplicar({
        revisado: { 'R-01': null },
        pendiente: { 'S-01': null },
        posiciones: { 'estados/Cuenta': null },
      });

      expect(await leerVista()).toEqual({
        posiciones: {},
        revisado: {},
        pendiente: {},
      });
      expect(await leerTexto()).toMatch(/"revisado": \{\}/);
    });
  });

  describe('claves que son nombres del prototipo', () => {
    // JSON.parse crea `__proto__` como propiedad propia, como en el cuerpo de una petición.
    const conProto = (texto: string) => JSON.parse(texto) as never;

    it('guarda una clave __proto__ como propiedad propia, sin cambiar el prototipo del mapa', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 11, 7, 10, 30, 0));
      await escribirJson({ vista: { revisado: { 'R-01': { huella: 'a' } } } });

      await servicio.aplicar({
        revisado: conProto('{"__proto__":{"huella":"aaaaaaaa"}}'),
        pendiente: conProto(
          '{"__proto__":{"huella":"bbbbbbbb","decision":"confirmado"}}',
        ),
        posiciones: conProto('{"__proto__":{"A":{"x":1,"y":2}}}'),
      });

      const texto = await leerTexto();
      const vista = (JSON.parse(texto) as Mapa)['vista'] as Record<
        string,
        Mapa
      >;
      expect(texto.match(/"__proto__"/g)).toHaveLength(3);
      expect(Object.keys(vista['revisado']!)).toEqual(['R-01', '__proto__']);
      expect(
        Object.getOwnPropertyDescriptor(vista['revisado'], '__proto__')?.value,
      ).toEqual({ huella: 'aaaaaaaa', fecha: '2026-12-07' });
      expect(
        Object.getOwnPropertyDescriptor(vista['pendiente'], '__proto__')?.value,
      ).toEqual({ huella: 'bbbbbbbb', decision: 'confirmado' });
      expect(
        Object.getOwnPropertyDescriptor(vista['posiciones'], '__proto__')
          ?.value,
      ).toEqual({ A: { x: 1, y: 2 } });
      expect(Object.getPrototypeOf(vista['revisado'])).toBe(Object.prototype);
      expect(({} as Mapa)['huella']).toBeUndefined();
    });

    it('un __proto__ que ya estaba en el fichero se puede sustituir y borrar', async () => {
      await escribirJson({
        vista: {
          revisado: JSON.parse(
            '{"R-01":{"huella":"a","fecha":"2020-01-02"},"__proto__":{"huella":"cccccccc","fecha":"2020-01-02"}}',
          ),
        },
      });

      await servicio.aplicar({
        revisado: conProto('{"__proto__":{"huella":"dddddddd"}}'),
      });
      const sustituido = (await leerVista())['revisado'] as Mapa;
      expect(Object.keys(sustituido)).toEqual(['R-01', '__proto__']);
      expect(
        Object.getOwnPropertyDescriptor(sustituido, '__proto__')?.value,
      ).toMatchObject({ huella: 'dddddddd' });

      await servicio.aplicar({ revisado: conProto('{"__proto__":null}') });
      const borrado = (await leerVista())['revisado'] as Mapa;
      expect(Object.keys(borrado)).toEqual(['R-01']);
      expect(Object.getPrototypeOf(borrado)).toBe(Object.prototype);
    });

    it('guardar __proto__ no contamina Object.prototype ni deja claves en otros mapas', async () => {
      await escribirJson({ vista: {} });

      await servicio.aplicar({
        posiciones: conProto('{"estados/A":{"__proto__":{"x":1,"y":2}}}'),
      });

      const posiciones = (await leerVista())['posiciones'] as Mapa;
      expect(Object.keys(posiciones)).toEqual(['estados/A']);
      expect(
        Object.getOwnPropertyDescriptor(posiciones['estados/A'], '__proto__')
          ?.value,
      ).toEqual({ x: 1, y: 2 });
      expect(({} as Mapa)['x']).toBeUndefined();
    });
  });

  describe('versión', () => {
    it('la versión devuelta es <mtimeMs>-<size> del fichero escrito', async () => {
      await escribirJson({ vista: {} });

      const { version } = await servicio.aplicar({
        revisado: { 'R-01': { huella: 'aaaaaaaa' } },
      });

      const { mtimeMs, size } = await stat(ruta);
      expect(version).toBe(`${mtimeMs}-${size}`);
    });

    it('es la misma que da SpecFileService.leer() y cambia respecto a la anterior', async () => {
      await escribirJson({ vista: {} });
      const antes = (await specFile.leer()).version;

      const { version } = await servicio.aplicar({
        revisado: { 'R-01': { huella: 'aaaaaaaa' } },
      });

      expect(version).not.toBe(antes);
      expect((await specFile.leer()).version).toBe(version);
      expect(await specFile.version()).toBe(version);
    });

    it('cada aplicar seguido da una versión que coincide con el fichero de ese momento', async () => {
      await escribirJson({ vista: {} });

      for (let i = 1; i <= 5; i++) {
        const { version } = await servicio.aplicar({
          revisado: { [`R-0${i}`]: { huella: huella(i) } },
        });
        const { mtimeMs, size } = await stat(ruta);
        expect(version).toBe(`${mtimeMs}-${size}`);
      }
    });
  });

  describe('caché de SpecFileService', () => {
    it('tras aplicar, leer() ve lo nuevo aunque ya estuviera cacheado el contenido anterior', async () => {
      await escribirJson({ vista: {} });
      const antes = await specFile.leer();
      expect(antes.json['vista']).toEqual({});

      await servicio.aplicar({
        pendiente: { 'S-01': { huella: 'aaaaaaaa', decision: 'confirmado' } },
      });

      const despues = await specFile.leer();
      expect(despues.json['vista']).toEqual({
        pendiente: { 'S-01': { huella: 'aaaaaaaa', decision: 'confirmado' } },
      });
      expect(despues.json).toEqual(await leerJson());
    });

    it('invalida la caché al escribir', async () => {
      await escribirJson({ vista: {} });
      const invalidar = vi.spyOn(specFile, 'invalidar');

      await servicio.aplicar({ revisado: { 'R-01': { huella: 'aaaaaaaa' } } });

      expect(invalidar).toHaveBeenCalledTimes(1);
    });

    it('no usa la caché para fusionar: parte de lo que hay en el disco', async () => {
      await escribirJson({ vista: { revisado: {} } });
      await specFile.leer();
      // Otro proceso (p. ej. `build`) cambia el fichero sin pasar por el servicio.
      await escribirJson({
        titulo: 'nuevo',
        vista: {
          pendiente: { 'S-01': { huella: 'aaaaaaaa', decision: 'confirmado' } },
        },
      });

      await servicio.aplicar({ revisado: { 'R-01': { huella: 'bbbbbbbb' } } });

      const despues = await leerJson();
      expect(despues['titulo']).toBe('nuevo');
      expect((despues['vista'] as Mapa)['pendiente']).toEqual({
        'S-01': { huella: 'aaaaaaaa', decision: 'confirmado' },
      });
    });
  });

  describe('spec.json no utilizable en el disco', () => {
    it.each([
      ['JSON roto', '{"vista": {'],
      ['vacío', ''],
      ['un array', '[]'],
      ['null', 'null'],
      ['un número', '42'],
      ['un texto', '"hola"'],
    ])('con %s rechaza, no escribe y libera el lock', async (_n, texto) => {
      await writeFile(ruta, texto);

      await expect(
        servicio.aplicar({ revisado: { 'R-01': { huella: 'aaaaaaaa' } } }),
      ).rejects.toThrow(/vista/);

      expect(await leerTexto()).toBe(texto);
      expect(await ficheros()).toEqual(['spec.json']);
    });

    it('el mensaje de error nombra el fichero', async () => {
      await writeFile(ruta, '[]');

      await expect(servicio.aplicar({})).rejects.toThrow(ruta);
    });

    it('tras el rechazo el lock está libre: un aplicar posterior con el fichero arreglado funciona', async () => {
      await writeFile(ruta, '{ roto');
      await expect(servicio.aplicar({})).rejects.toThrow();

      await escribirJson({ vista: {} });
      await servicio.aplicar({ revisado: { 'R-01': { huella: 'aaaaaaaa' } } });

      expect(Object.keys((await leerVista())['revisado'] as Mapa)).toEqual([
        'R-01',
      ]);
    });

    it('si no existe spec.json rechaza y no lo crea', async () => {
      await expect(
        servicio.aplicar({ revisado: { 'R-01': { huella: 'aaaaaaaa' } } }),
      ).rejects.toThrow();

      expect(await ficheros()).toEqual([]);
    });
  });

  describe('no deja restos', () => {
    it('tras aplicar solo queda spec.json (ni .lock ni temporales)', async () => {
      await escribirJson({ vista: {} });

      await servicio.aplicar({ revisado: { 'R-01': { huella: 'aaaaaaaa' } } });

      expect(await ficheros()).toEqual(['spec.json']);
    });
  });

  describe('con el schema', () => {
    it('el spec.json del fixture con la vista modificada sigue siendo válido', async () => {
      await writeFile(ruta, JSON_ORO_TEXTO);
      const validador = new SpecValidatorService();
      expect(validador.validar(JSON_ORO)).toEqual([]);

      await servicio.aplicar({
        revisado: {
          'seccion:Resumen': { huella: huella(1) },
          'CU-04': null,
        },
        pendiente: {
          'S-09': { huella: huella(2), decision: 'corregido', texto: 'ok' },
          'Q-02': null,
        },
        posiciones: {
          'estados/Cuenta': { Abierta: { x: 5, y: 6 } },
          'diagramas-entidades/Cuentas y transferencias': null,
        },
      });

      expect(validador.validar(await leerJson())).toEqual([]);
    });

    it('una vista creada de cero (spec sin vista) es válida', async () => {
      const { vista: _vista, ...sinVista } = JSON_ORO;
      await escribirJson(sinVista);

      await servicio.aplicar({
        revisado: { 'R-01': { huella: huella(1) } },
        pendiente: { 'Q-01': { huella: huella(2), decision: 'confirmado' } },
        posiciones: { 'diagramas-pantallas': { 'P-01': { x: 0, y: 0 } } },
      });

      expect(new SpecValidatorService().validar(await leerJson())).toEqual([]);
    });
  });

  describe('concurrencia', () => {
    const LLAMADAS = 30;
    const BUILDS = 3;
    let stdout: MockInstance<typeof process.stdout.write>;
    let stderr: MockInstance<typeof process.stderr.write>;

    beforeEach(async () => {
      stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
      stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      // spec.json (con su vista) y el spec.md del que sale, juntos.
      await cp(join(FIXTURES, 'spec.md'), join(carpeta, 'spec.md'));
      await cp(join(FIXTURES, 'spec.json'), ruta);
    });

    /** Los cambios de la llamada `i`: una clave nueva en cada mapa. */
    function cambiosDe(i: number): CambiosVista {
      const n = String(i).padStart(2, '0');
      return {
        revisado: { [`entidad:E${n}`]: { huella: huella(i) } },
        pendiente: {
          [`S-${n}`]: { huella: huella(i), decision: 'confirmado', texto: n },
        },
        posiciones: { [`estados/E${n}`]: { N: { x: i, y: i * 2 } } },
      };
    }

    it('muchos aplicar y varios build a la vez: no se pierde ningún cambio y el JSON es válido', async () => {
      const original = JSON_ORO['vista'] as Mapa;
      // Claves de las llamadas: S-10..S-39 no chocan con las del fixture.
      const numeros = Array.from({ length: LLAMADAS }, (_, k) => k + 10);

      // Los build se reparten entre las llamadas a aplicar.
      const tareas: Promise<unknown>[] = [];
      numeros.forEach((i, k) => {
        tareas.push(servicio.aplicar(cambiosDe(i)));
        if (k % Math.floor(LLAMADAS / BUILDS) === 0) {
          tareas.push(
            main(['build', '--spec', ruta]).then((codigo) => {
              expect(codigo).toBe(0);
            }),
          );
        }
      });
      const resultados = await Promise.all(tareas);

      // Todas las llamadas a aplicar acabaron con una versión.
      const versiones = resultados.filter(
        (r): r is { version: string } =>
          typeof r === 'object' && r !== null && 'version' in r,
      );
      expect(versiones).toHaveLength(LLAMADAS);

      // JSON válido, con el objeto entero.
      const texto = await leerTexto();
      const final = JSON.parse(texto) as Mapa;
      const vista = final['vista'] as {
        revisado: Mapa;
        pendiente: Mapa;
        posiciones: Mapa;
      };

      // Ningún cambio se pierde...
      for (const i of numeros) {
        const n = String(i);
        expect(vista.revisado[`entidad:E${n}`]).toMatchObject({
          huella: huella(i),
        });
        expect(vista.pendiente[`S-${n}`]).toEqual({
          huella: huella(i),
          decision: 'confirmado',
          texto: n,
        });
        expect(vista.posiciones[`estados/E${n}`]).toEqual({
          N: { x: i, y: i * 2 },
        });
      }
      // ...ni lo que había antes en la vista.
      expect(vista.revisado).toMatchObject(original['revisado'] as Mapa);
      expect(vista.pendiente).toMatchObject(original['pendiente'] as Mapa);
      expect(vista.posiciones).toMatchObject(original['posiciones'] as Mapa);
      expect(Object.keys(vista.revisado)).toHaveLength(
        Object.keys(original['revisado'] as Mapa).length + LLAMADAS,
      );

      // Y lo que regenera build sigue igual que en el fixture.
      expect({ ...final, vista: undefined }).toEqual({
        ...JSON_ORO,
        vista: undefined,
      });
      expect(Object.keys(final).at(-1)).toBe('vista');
      expect(texto.endsWith('\n')).toBe(true);

      // Sin restos de lock ni temporales, y el resultado cumple el schema.
      expect(await ficheros()).toEqual(['spec.json', 'spec.md']);
      expect(new SpecValidatorService().validar(final)).toEqual([]);
      expect(stderr).not.toHaveBeenCalled();
      expect(stdout).toHaveBeenCalled();

      // La última versión devuelta es la del fichero final.
      expect((await specFile.leer()).json).toEqual(final);
    }, 30_000);

    it('muchos aplicar a la vez sobre la misma clave dejan una de las versiones enviadas, entera', async () => {
      const valores = Array.from({ length: LLAMADAS }, (_, i) => huella(i));

      await Promise.all(
        valores.map((h) =>
          servicio.aplicar({
            pendiente: { 'S-01': { huella: h, decision: 'confirmado' } },
          }),
        ),
      );

      const pendiente = (await leerVista())['pendiente'] as Mapa;
      expect(Object.keys(pendiente)).toContain('S-01');
      const guardada = pendiente['S-01'] as { huella: string };
      expect(valores).toContain(guardada.huella);
      expect(await ficheros()).toEqual(['spec.json', 'spec.md']);
    }, 30_000);
  });
});
