import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockedFunction,
  type MockInstance,
} from 'vitest';
import { main } from './cli.js';
import { start } from './ciclo-vida/start.js';
import { textoJson } from './common/escritura-atomica.js';
import type { SpecJson, SpecVista } from './conversion/spec.model.js';

// `start` real por defecto; un test lo sustituye para ver qué opciones recibe.
vi.mock('./ciclo-vida/start.js', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('./ciclo-vida/start.js')>();
  return { ...original, start: vi.fn(original.start) };
});

const FIXTURES = join(import.meta.dirname, '../test/fixtures/banco-cuentas');
const MD_ORO = await readFile(join(FIXTURES, 'spec.md'), 'utf8');
const JSON_ORO_TEXTO = await readFile(join(FIXTURES, 'spec.json'), 'utf8');
const JSON_ORO = JSON.parse(JSON_ORO_TEXTO) as SpecJson;

/** Un spec.md válido y mínimo (sin actores, requisitos, pantallas…). */
const MD_MINIMO = [
  '---',
  'proyecto: P',
  'modulo: M',
  '---',
  '',
  '# T',
  '',
  '## Resumen',
  '',
  'R',
  '',
  '## Problema',
  '',
  'P',
  '',
].join('\n');

/** El mismo, sin la cabecera `---`: el parser lo acepta y el schema no. */
const MD_SIN_CABECERA = MD_MINIMO.slice(MD_MINIMO.indexOf('# T'));

/** PID de un proceso que ya ha terminado. */
function pidMuerto(): number {
  const hijo = spawnSync(process.execPath, ['-e', '']);
  if (!hijo.pid) {
    throw new Error('No se pudo lanzar el proceso de prueba');
  }
  return hijo.pid;
}

/** Línea (desde 1) de la primera aparición de `texto` en `md`. */
function lineaDe(md: string, texto: string): number {
  const indice = md.indexOf(texto);
  if (indice < 0) throw new Error(`No está «${texto}» en el markdown`);
  return md.slice(0, indice).split('\n').length;
}

describe('main (comando build)', () => {
  let carpeta: string;
  let rutaMd: string;
  let rutaJson: string;
  let rutaLock: string;
  let stdout: MockInstance<typeof process.stdout.write>;
  let stderr: MockInstance<typeof process.stderr.write>;

  const salida = () => stdout.mock.calls.map((c) => String(c[0])).join('');
  const errores = () => stderr.mock.calls.map((c) => String(c[0])).join('');
  const ficheros = async () => (await readdir(carpeta)).sort();
  const leerJson = async () => readFile(rutaJson, 'utf8');

  /** Un spec.json con `vista` y un spec.md aparte, en la carpeta temporal. */
  const escribirMd = (md: string) => writeFile(rutaMd, md);

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-cli-'));
    rutaMd = join(carpeta, 'spec.md');
    rutaJson = join(carpeta, 'spec.json');
    rutaLock = `${rutaJson}.lock`;
    stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(carpeta, { recursive: true, force: true });
  });

  describe('banco-cuentas', () => {
    beforeEach(async () => {
      // Copia del fixture: spec.md y su spec.json (con su vista) tal cual.
      await cp(join(FIXTURES, 'spec.md'), rutaMd);
      await cp(join(FIXTURES, 'spec.json'), rutaJson);
    });

    it('genera un spec.json con el texto exacto del fixture, conservando su vista', async () => {
      const codigo = await main(['build', '--spec', rutaJson]);

      expect(codigo).toBe(0);
      expect(await leerJson()).toBe(JSON_ORO_TEXTO);
      expect(JSON_ORO.vista).toBeDefined();
      expect(Object.keys(JSON_ORO.vista ?? {}).length).toBeGreaterThan(0);
      expect(errores()).toBe('');
    });

    it('imprime «spec.json generado» en stdout', async () => {
      await main(['build', '--spec', rutaJson]);

      expect(salida()).toBe('spec.json generado\n');
    });

    it('no deja ficheros .lock ni temporales', async () => {
      await main(['build', '--spec', rutaJson]);

      expect(await ficheros()).toEqual(['spec.json', 'spec.md']);
    });

    it('si el spec.json de la carpeta estaba mal, lo regenera (idéntico al fixture)', async () => {
      // Se parte del spec.json del fixture con otros datos distintos del markdown.
      const alterado = { ...JSON_ORO, titulo: 'Otro título', resumen: 'Otro' };
      await writeFile(rutaJson, textoJson(alterado));

      expect(await main(['build', '--spec', rutaJson])).toBe(0);

      expect(await leerJson()).toBe(JSON_ORO_TEXTO);
    });

    it('conserva ESA vista cuando el spec.json previo tiene otra distinta', async () => {
      const otraVista: SpecVista = {
        posiciones: {
          'diagramas-entidades/Cuentas y transferencias': {
            Cliente: { x: 999, y: 7 },
            Cuenta: { x: 111, y: 222 },
          },
        },
        revisado: { 'CU-04': { huella: '7a9cd5ed', fecha: '2020-01-02' } },
      };
      await writeFile(rutaJson, textoJson({ ...JSON_ORO, vista: otraVista }));

      expect(await main(['build', '--spec', rutaJson])).toBe(0);

      const generado = JSON.parse(await leerJson()) as SpecJson;
      expect(generado.vista).toEqual(otraVista);
      expect(generado.vista).not.toEqual(JSON_ORO.vista);
      // Todo lo demás sale del markdown, igual que en el fixture.
      expect({ ...generado, vista: undefined }).toEqual({
        ...JSON_ORO,
        vista: undefined,
      });
    });

    it('conserva el texto exacto del fixture cuando la vista es la del fixture aunque el resto del spec.json previo difiera', async () => {
      await writeFile(
        rutaJson,
        textoJson({ vista: JSON_ORO.vista, titulo: 'basura' }),
      );

      expect(await main(['build', '--spec', rutaJson])).toBe(0);

      expect(await leerJson()).toBe(JSON_ORO_TEXTO);
    });
  });

  describe('sin spec.json previo', () => {
    it('lo crea con `vista: {}`', async () => {
      await escribirMd(MD_MINIMO);

      const codigo = await main(['build', '--spec', rutaJson]);

      expect(codigo).toBe(0);
      const generado = JSON.parse(await leerJson()) as SpecJson;
      expect(generado.vista).toEqual({});
      expect(generado.titulo).toBe('T');
      expect(await leerJson()).toMatch(/\n {2}"vista": \{\}\n\}\n$/);
      expect(salida()).toBe('spec.json generado\n');
      expect(await ficheros()).toEqual(['spec.json', 'spec.md']);
    });

    it('con el markdown de banco-cuentas, el spec.json es el del fixture salvo la vista, que queda vacía', async () => {
      await escribirMd(MD_ORO);

      expect(await main(['build', '--spec', rutaJson])).toBe(0);

      const generado = JSON.parse(await leerJson()) as SpecJson;
      expect(generado.vista).toEqual({});
      expect({ ...generado, vista: undefined }).toEqual({
        ...JSON_ORO,
        vista: undefined,
      });
    });
  });

  describe('vista del spec.json previo que no es utilizable', () => {
    beforeEach(() => escribirMd(MD_MINIMO));

    it('con JSON roto se trata como sin vista y sale `vista: {}`', async () => {
      await writeFile(rutaJson, '{ esto no es json');

      expect(await main(['build', '--spec', rutaJson])).toBe(0);

      expect((JSON.parse(await leerJson()) as SpecJson).vista).toEqual({});
    });

    it.each([
      ['un texto', '"x"'],
      ['un número', '5'],
      ['un array', '[1]'],
      ['null', 'null'],
    ])(
      'con una `vista` que es %s se trata como sin vista',
      async (_n, valor) => {
        await writeFile(rutaJson, `{ "vista": ${valor} }`);

        expect(await main(['build', '--spec', rutaJson])).toBe(0);

        expect((JSON.parse(await leerJson()) as SpecJson).vista).toEqual({});
      },
    );

    it('con un spec.json que no es un objeto (null) se trata como sin vista', async () => {
      await writeFile(rutaJson, 'null');

      expect(await main(['build', '--spec', rutaJson])).toBe(0);

      expect((JSON.parse(await leerJson()) as SpecJson).vista).toEqual({});
    });

    it.each([
      [
        'un check de revisado que no es objeto',
        { revisado: { 'CU-01': 5 } },
        'vista/revisado/CU-01: ',
      ],
      [
        'una posición con x que no es entero',
        {
          posiciones: { 'diagramas-entidades/X': { A: { x: 'a', y: 1 } } },
        },
        'vista/posiciones/diagramas-entidades/X/A/x: ',
      ],
      ['una clave desconocida', { foo: 1 }, 'vista/foo: '],
    ])(
      'con una `vista` objeto de forma inválida (%s) no la descarta: sale 1, error `vista/...` y no escribe',
      async (_n, vista, prefijo) => {
        const previo = JSON.stringify({ vista });
        await writeFile(rutaJson, previo);

        const codigo = await main(['build', '--spec', rutaJson]);

        expect(codigo).toBe(1);
        expect(errores()).toContain(prefijo);
        expect(salida()).toBe('');
        expect(await leerJson()).toBe(previo);
        expect(await ficheros()).toEqual(['spec.json', 'spec.md']);
      },
    );
  });

  describe('errores en el markdown', () => {
    const PREVIO = `${JSON.stringify({ vista: { posiciones: {} }, marca: 'no tocar' })}\n`;
    let mtimePrevio: number;

    beforeEach(async () => {
      // El primer bloque ```actor pasa a ser de un tipo inventado.
      const roto = MD_ORO.replace('```actor', '```inventado');
      await escribirMd(roto);
      await writeFile(rutaJson, PREVIO);
      // Fecha antigua y fija: así se nota cualquier reescritura.
      const antigua = new Date('2020-01-02T03:04:05Z');
      await utimes(rutaJson, antigua, antigua);
      mtimePrevio = (await stat(rutaJson)).mtimeMs;
    });

    it('devuelve 1 y escribe en stderr `spec.md:<línea>: <mensaje>`', async () => {
      const linea = lineaDe(MD_ORO, '```actor');

      const codigo = await main(['build', '--spec', rutaJson]);

      expect(codigo).toBe(1);
      expect(errores()).toContain(
        `spec.md:${linea}: Tipo de bloque desconocido`,
      );
      expect(errores()).toContain('«inventado»');
      expect(salida()).toBe('');
    });

    it('escribe cada error en su propia línea', async () => {
      const linea = lineaDe(MD_ORO, '```actor');
      // Un segundo bloque inventado: el segundo ```actor.
      const segunda = 33;
      expect(MD_ORO.split('\n')[segunda - 1]).toBe('```actor');
      await escribirMd(MD_ORO.replaceAll('```actor', '```inventado'));

      expect(await main(['build', '--spec', rutaJson])).toBe(1);

      const lineas = errores().split('\n').filter(Boolean);
      expect(lineas).toContainEqual(
        expect.stringMatching(
          new RegExp(`^spec\\.md:${linea}: Tipo de bloque desconocido`),
        ),
      );
      expect(lineas).toContainEqual(
        expect.stringMatching(
          new RegExp(`^spec\\.md:${segunda}: Tipo de bloque desconocido`),
        ),
      );
      expect(errores().endsWith('\n')).toBe(true);
      // Ninguna cadena lleva un salto de línea dentro: cada error es una línea.
      expect(lineas.every((l) => /^spec\.md:\d+: /.test(l))).toBe(true);
    });

    it('deja el spec.json sin tocar (mismo contenido y misma fecha)', async () => {
      await main(['build', '--spec', rutaJson]);

      expect(await leerJson()).toBe(PREVIO);
      expect((await stat(rutaJson)).mtimeMs).toBe(mtimePrevio);
    });

    it('no deja ficheros .lock ni temporales', async () => {
      await main(['build', '--spec', rutaJson]);

      expect(await ficheros()).toEqual(['spec.json', 'spec.md']);
    });

    it('sin spec.json previo, no lo crea', async () => {
      await rm(rutaJson);

      expect(await main(['build', '--spec', rutaJson])).toBe(1);

      expect(await ficheros()).toEqual(['spec.md']);
    });

    it('no toma el lock: con el lock de un proceso vivo devuelve 1 enseguida', async () => {
      await writeFile(rutaLock, String(process.pid));
      const inicio = Date.now();

      const codigo = await main(['build', '--spec', rutaJson]);

      expect(codigo).toBe(1);
      expect(Date.now() - inicio).toBeLessThan(2000);
      expect(errores()).toContain('spec.md:');
      // El lock ajeno sigue ahí, sin tocar.
      expect(await readFile(rutaLock, 'utf8')).toBe(String(process.pid));
    });
  });

  describe('errores que solo ve el schema', () => {
    const PREVIO = `${JSON.stringify({ vista: {}, marca: 'no tocar' })}\n`;

    beforeEach(async () => {
      // Sin cabecera, el parser no se queja pero `meta` pierde proyecto y módulo.
      await escribirMd(MD_SIN_CABECERA);
      await writeFile(rutaJson, PREVIO);
      const antigua = new Date('2020-01-02T03:04:05Z');
      await utimes(rutaJson, antigua, antigua);
    });

    it('devuelve 1 con `ruta/json: mensaje` por línea, sin prefijo spec.md:', async () => {
      const mtimePrevio = (await stat(rutaJson)).mtimeMs;

      const codigo = await main(['build', '--spec', rutaJson]);

      expect(codigo).toBe(1);
      const lineas = errores().split('\n').filter(Boolean);
      expect(lineas).toContain('meta/proyecto: falta la clave obligatoria');
      expect(lineas).toContain('meta/modulo: falta la clave obligatoria');
      expect(lineas.some((l) => l.startsWith('spec.md:'))).toBe(false);
      expect(salida()).toBe('');
      expect(await leerJson()).toBe(PREVIO);
      expect((await stat(rutaJson)).mtimeMs).toBe(mtimePrevio);
      expect(await ficheros()).toEqual(['spec.json', 'spec.md']);
    });

    it('sin spec.json previo no lo crea', async () => {
      await rm(rutaJson);

      expect(await main(['build', '--spec', rutaJson])).toBe(1);

      expect(await ficheros()).toEqual(['spec.md']);
    });
  });

  describe('lock', () => {
    beforeEach(() => escribirMd(MD_MINIMO));

    it('con el lock de un proceso vivo espera a que se libere y entonces escribe', async () => {
      await writeFile(rutaLock, String(process.pid));
      let liberadoEn = 0;
      const temporizador = setTimeout(() => {
        liberadoEn = Date.now();
        void rm(rutaLock);
      }, 300);
      let terminadoEn = 0;
      const ejecucion = main(['build', '--spec', rutaJson]).then((c) => {
        terminadoEn = Date.now();
        return c;
      });

      try {
        await esperar(150);
        // A mitad de la espera aún no ha terminado ni escrito nada.
        expect(terminadoEn).toBe(0);
        expect(existsSync(rutaJson)).toBe(false);

        const codigo = await ejecucion;

        expect(codigo).toBe(0);
        expect(liberadoEn).toBeGreaterThan(0);
        expect(terminadoEn).toBeGreaterThanOrEqual(liberadoEn);
        expect(salida()).toBe('spec.json generado\n');
        expect((JSON.parse(await leerJson()) as SpecJson).vista).toEqual({});
        expect(await ficheros()).toEqual(['spec.json', 'spec.md']);
      } finally {
        clearTimeout(temporizador);
      }
    });

    it('con un lock huérfano (PID inexistente) sigue sin esperar y devuelve 0', async () => {
      const pid = pidMuerto();
      expect(() => process.kill(pid, 0)).toThrow(
        expect.objectContaining({ code: 'ESRCH' }),
      );
      await writeFile(rutaLock, String(pid));
      const inicio = Date.now();

      const codigo = await main(['build', '--spec', rutaJson]);

      expect(codigo).toBe(0);
      expect(Date.now() - inicio).toBeLessThan(2000);
      expect(existsSync(rutaJson)).toBe(true);
      expect(existsSync(rutaLock)).toBe(false);
      expect(salida()).toBe('spec.json generado\n');
    });

    it('relee la vista dentro del lock: la que se escribe mientras espera es la que se conserva', async () => {
      const vistaNueva: SpecVista = {
        revisado: { 'CU-01': { huella: 'aabbccdd', fecha: '2026-12-06' } },
      };
      await writeFile(rutaJson, textoJson({ vista: {} }));
      await writeFile(rutaLock, String(process.pid));
      // Mientras `main` espera el lock, otro proceso cambia la vista y lo suelta.
      const temporizador = setTimeout(() => {
        void (async () => {
          await writeFile(rutaJson, textoJson({ vista: vistaNueva }));
          await rm(rutaLock);
        })();
      }, 300);

      try {
        expect(await main(['build', '--spec', rutaJson])).toBe(0);
      } finally {
        clearTimeout(temporizador);
      }

      expect((JSON.parse(await leerJson()) as SpecJson).vista).toEqual(
        vistaNueva,
      );
    });

    it('libera el lock al acabar, también si se escribió bien', async () => {
      await main(['build', '--spec', rutaJson]);

      expect(existsSync(rutaLock)).toBe(false);
    });
  });

  describe('uso y errores de argumentos', () => {
    beforeEach(() => escribirMd(MD_MINIMO));

    it('sin argumentos: uso en stderr y 1', async () => {
      expect(await main([])).toBe(1);

      expect(errores()).toContain('Uso:');
      expect(errores()).toContain('build --spec');
      expect(salida()).toBe('');
      expect(await ficheros()).toEqual(['spec.md']);
    });

    it('subcomando desconocido: lo nombra, muestra el uso y devuelve 1', async () => {
      expect(await main(['inventado', '--spec', rutaJson])).toBe(1);

      expect(errores()).toContain('inventado');
      expect(errores()).toContain('Uso:');
      expect(salida()).toBe('');
      expect(await ficheros()).toEqual(['spec.md']);
    });

    it('build sin --spec: error y uso en stderr, 1 y nada escrito', async () => {
      expect(await main(['build'])).toBe(1);

      expect(errores()).toContain('--spec');
      expect(errores()).toContain('Uso:');
      expect(salida()).toBe('');
      expect(await ficheros()).toEqual(['spec.md']);
    });

    it('build con --spec sin valor: 1 y nada escrito', async () => {
      expect(await main(['build', '--spec'])).toBe(1);

      expect(errores()).not.toBe('');
      expect(salida()).toBe('');
      expect(await ficheros()).toEqual(['spec.md']);
    });

    it('build con una opción desconocida: 1 y nada escrito', async () => {
      expect(await main(['build', '--spec', rutaJson, '--otra'])).toBe(1);

      expect(errores()).not.toBe('');
      expect(salida()).toBe('');
      expect(await ficheros()).toEqual(['spec.md']);
    });

    it('build con un argumento suelto: 1 y nada escrito', async () => {
      expect(await main(['build', rutaJson])).toBe(1);

      expect(errores()).not.toBe('');
      expect(await ficheros()).toEqual(['spec.md']);
    });

    it('el spec.md de al lado no existe: error con su ruta, 1 y nada escrito', async () => {
      await rm(rutaMd);

      const codigo = await main(['build', '--spec', rutaJson]);

      expect(codigo).toBe(1);
      expect(errores()).toContain(rutaMd);
      expect(salida()).toBe('');
      expect(await ficheros()).toEqual([]);
    });

    it('el spec.md inexistente tampoco toca un spec.json previo', async () => {
      await rm(rutaMd);
      await writeFile(rutaJson, '{"vista":{}}\n');

      expect(await main(['build', '--spec', rutaJson])).toBe(1);

      expect(await leerJson()).toBe('{"vista":{}}\n');
      expect(await ficheros()).toEqual(['spec.json']);
    });

    it('el markdown es el .md con el mismo nombre que el .json', async () => {
      const otroJson = join(carpeta, 'otro.json');
      await rm(rutaMd);
      await writeFile(join(carpeta, 'otro.md'), MD_MINIMO);

      expect(await main(['build', '--spec', otroJson])).toBe(0);

      expect(existsSync(otroJson)).toBe(true);
      expect(existsSync(rutaJson)).toBe(false);
    });
  });

  it('importar main no lanza el comando (sólo se ejecuta como módulo principal)', () => {
    expect(typeof main).toBe('function');
    expect(stdout).not.toHaveBeenCalled();
    expect(stderr).not.toHaveBeenCalled();
  });
});

/** Devuelve el `start` simulado a su implementación real. */
async function restaurarStart(mock: MockedFunction<typeof start>) {
  mock.mockReset();
  const original = await vi.importActual<
    typeof import('./ciclo-vida/start.js')
  >('./ciclo-vida/start.js');
  mock.mockImplementation(original.start);
}

describe('main (comando start: uso y argumentos erróneos)', () => {
  let carpeta: string;
  let rutaJson: string;
  let stdout: MockInstance<typeof process.stdout.write>;
  let stderr: MockInstance<typeof process.stderr.write>;

  const salida = () => stdout.mock.calls.map((c) => String(c[0])).join('');
  const errores = () => stderr.mock.calls.map((c) => String(c[0])).join('');

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-cli-start-'));
    rutaJson = join(carpeta, 'spec.json');
    stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(carpeta, { recursive: true, force: true });
  });

  it('el uso explica el comando start con --spec, --panel (opcional), --port, --front y --token', async () => {
    expect(await main([])).toBe(1);

    expect(errores()).toContain('start --spec');
    expect(errores()).toContain('[--panel <id>]');
    expect(errores()).toContain('--port');
    expect(errores()).toContain('--front');
    expect(errores()).toContain('--token');
  });

  it('start sin --spec: error y uso, 1 y nada escrito', async () => {
    expect(await main(['start', '--panel', 'p'])).toBe(1);

    expect(errores()).toContain('--spec');
    expect(errores()).toContain('Uso:');
    expect(salida()).toBe('');
    expect(await readdir(carpeta)).toEqual([]);
  });

  it('start sin --panel no es un error: el panel es opcional y se pasa a start sin él', async () => {
    const mock = vi.mocked(start);
    mock.mockResolvedValue(0);

    try {
      expect(await main(['start', '--spec', rutaJson])).toBe(0);

      expect(mock).toHaveBeenCalledTimes(1);
      expect(mock.mock.lastCall?.[0].spec).toBe(rutaJson);
      expect(mock.mock.lastCall?.[0].panel).toBeUndefined();
      expect(errores()).toBe('');
    } finally {
      await restaurarStart(mock);
    }
  });

  it('start pasa --panel, --port, --front y --token a start tal como se dan', async () => {
    const mock = vi.mocked(start);
    mock.mockResolvedValue(0);

    try {
      expect(
        await main([
          'start',
          '--spec',
          rutaJson,
          '--panel',
          'w1:p1',
          '--port',
          '4567',
          '--front',
          'mi/front',
          '--token',
          'mi-token',
        ]),
      ).toBe(0);

      expect(mock).toHaveBeenLastCalledWith({
        spec: rutaJson,
        panel: 'w1:p1',
        port: '4567',
        front: 'mi/front',
        token: 'mi-token',
      });
    } finally {
      await restaurarStart(mock);
    }
  });

  it('start sin argumentos: 1 y uso', async () => {
    expect(await main(['start'])).toBe(1);

    expect(errores()).toContain('Uso:');
    expect(salida()).toBe('');
  });

  it.each([
    ['--spec sin valor', ['start', '--spec']],
    ['--panel sin valor', ['start', '--spec', 'x.json', '--panel']],
    [
      'una opción desconocida',
      ['start', '--spec', 'x.json', '--panel', 'p', '--otra'],
    ],
    ['un argumento suelto', ['start', 'x.json', '--panel', 'p']],
  ])('start con %s: 1, error y nada escrito', async (_caso, argv) => {
    expect(await main(argv)).toBe(1);

    expect(errores()).not.toBe('');
    expect(salida()).toBe('');
    expect(await readdir(carpeta)).toEqual([]);
  });

  it.each(['abc', '0', '65536', '-1', '3.5', '', '3000x'])(
    'start con --port «%s» no válido: error que nombra --port, 1 y nada escrito',
    async (port) => {
      const codigo = await main([
        'start',
        '--spec',
        rutaJson,
        '--panel',
        'p',
        '--port',
        port,
      ]);

      expect(codigo).toBe(1);
      expect(errores()).toContain('--port');
      expect(salida()).toBe('');
      expect(await readdir(carpeta)).toEqual([]);
    },
  );

  it('un estado de un servidor muerto no impide ver el error siguiente (se borra)', async () => {
    const muerto = spawnSync(process.execPath, ['-e', '']).pid;
    await writeFile(
      join(carpeta, '.human-markdown.json'),
      JSON.stringify({
        pid: muerto,
        port: 1,
        url: 'http://127.0.0.1:1/',
      }),
    );

    const codigo = await main([
      'start',
      '--spec',
      rutaJson,
      '--panel',
      'p',
      '--port',
      'abc',
    ]);

    expect(codigo).toBe(1);
    expect(errores()).toContain('--port');
    expect(await readdir(carpeta)).toEqual([]);
  });

  it('start pasa el --token a start si se da, y no lo pasa si falta', async () => {
    const mock = vi.mocked(start);
    mock.mockResolvedValue(0);

    try {
      expect(
        await main([
          'start',
          '--spec',
          rutaJson,
          '--panel',
          'p',
          '--token',
          'mi-token',
        ]),
      ).toBe(0);
      expect(mock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          spec: rutaJson,
          panel: 'p',
          token: 'mi-token',
        }),
      );

      expect(await main(['start', '--spec', rutaJson, '--panel', 'p'])).toBe(0);
      expect(mock.mock.lastCall?.[0].token).toBeUndefined();
    } finally {
      await restaurarStart(mock);
    }
  });

  it('start con el servidor ya arrancado (PID vivo): «Ya está arrancado» con su URL, 1 y estado intacto', async () => {
    const estado = JSON.stringify({
      pid: process.pid,
      port: 4,
      url: 'http://127.0.0.1:4/',
    });
    await writeFile(join(carpeta, '.human-markdown.json'), estado);

    const codigo = await main(['start', '--spec', rutaJson, '--panel', 'p']);

    expect(codigo).toBe(1);
    expect(errores()).toContain('Ya está arrancado');
    expect(errores()).toContain('http://127.0.0.1:4/');
    expect(salida()).toBe('');
    expect(await readFile(join(carpeta, '.human-markdown.json'), 'utf8')).toBe(
      estado,
    );
  });

  it('start con un spec.json que no existe: pide `build`, 1 y nada escrito', async () => {
    // Sin --port, no se llega a lanzar nada: falla en la comprobación del spec.
    const codigo = await main(['start', '--spec', rutaJson, '--panel', 'p']);

    expect(codigo).toBe(1);
    expect(errores()).toContain('build');
    expect(errores()).toContain(rutaJson);
    expect(salida()).toBe('');
    expect(await readdir(carpeta)).toEqual([]);
  });
});

describe('main (comando stop)', () => {
  let carpeta: string;
  let rutaJson: string;
  let stdout: MockInstance<typeof process.stdout.write>;
  let stderr: MockInstance<typeof process.stderr.write>;

  const salida = () => stdout.mock.calls.map((c) => String(c[0])).join('');
  const errores = () => stderr.mock.calls.map((c) => String(c[0])).join('');

  beforeEach(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 'hm-cli-stop-'));
    rutaJson = join(carpeta, 'spec.json');
    stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(carpeta, { recursive: true, force: true });
  });

  it('el uso explica el comando stop con --spec', async () => {
    expect(await main([])).toBe(1);

    expect(errores()).toContain('stop --spec');
  });

  it('stop sin --spec: error y uso, 1', async () => {
    expect(await main(['stop'])).toBe(1);

    expect(errores()).toContain('--spec');
    expect(errores()).toContain('Uso:');
    expect(salida()).toBe('');
  });

  it.each([
    ['--spec sin valor', ['stop', '--spec']],
    ['una opción desconocida', ['stop', '--spec', 'x.json', '--otra']],
    ['un argumento suelto', ['stop', 'x.json']],
    ['--panel (que es de start)', ['stop', '--spec', 'x.json', '--panel', 'p']],
  ])('stop con %s: 1, error y nada escrito', async (_caso, argv) => {
    expect(await main(argv)).toBe(1);

    expect(errores()).not.toBe('');
    expect(salida()).toBe('');
    expect(await readdir(carpeta)).toEqual([]);
  });

  it('stop sin servidor arrancado: «no estaba arrancado» y 0', async () => {
    expect(await main(['stop', '--spec', rutaJson])).toBe(0);

    expect(salida()).toContain('no estaba arrancado');
    expect(errores()).toBe('');
    expect(await readdir(carpeta)).toEqual([]);
  });

  it('stop con un estado de un servidor muerto: lo borra, «parado» y 0', async () => {
    const muerto = spawnSync(process.execPath, ['-e', '']).pid;
    await writeFile(
      join(carpeta, '.human-markdown.json'),
      JSON.stringify({
        pid: muerto,
        port: 1,
        url: 'http://127.0.0.1:1/',
      }),
    );

    expect(await main(['stop', '--spec', rutaJson])).toBe(0);

    expect(salida()).toContain('parado');
    expect(await readdir(carpeta)).toEqual([]);
  });
});
