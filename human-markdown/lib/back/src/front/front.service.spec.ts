import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ArranqueConfig } from '../config/arranque.config.js';
import {
  COMANDO_COMPILAR_FRONT,
  FrontService,
  META_TOKEN,
} from './front.service.js';

const INDEX = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
  </head>
  <body></body>
</html>
`;

describe('FrontService', () => {
  let carpeta: string;
  let front: string;

  const servicio = (token = 'abc123', carpetaFront = front) =>
    new FrontService(
      new ArranqueConfig('/tmp/spec.json', 'w1:p1', 3000, token, carpetaFront),
    );

  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'hm-front-'));
    front = join(carpeta, 'browser');
    mkdirSync(join(front, 'assets'), { recursive: true });
    writeFileSync(join(front, 'index.html'), INDEX);
    writeFileSync(join(front, 'main.js'), 'main');
    writeFileSync(join(front, 'assets', 'logo con espacio.svg'), '<svg/>');
    writeFileSync(join(front, '.oculto'), 'secreto');
    writeFileSync(join(carpeta, 'fuera.txt'), 'fuera');
  });

  afterEach(() => {
    rmSync(carpeta, { recursive: true, force: true });
  });

  describe('indexConToken', () => {
    it('añade el meta con el token justo después de abrir el head', async () => {
      const html = await servicio('abc123').indexConToken();

      expect(html).toBe(
        INDEX.replace(
          '<head>',
          `<head>\n    <meta name="${META_TOKEN}" content="abc123">`,
        ),
      );
    });

    it('escapa el token para que no pueda salirse del atributo', async () => {
      const html = await servicio(`"><script>x</script>&'`).indexConToken();

      expect(html).toContain(
        `content="&quot;&gt;&lt;script&gt;x&lt;/script&gt;&amp;&#39;"`,
      );
      expect(html).not.toContain('<script>');
    });

    it('no interpreta los patrones de reemplazo ($&) del token', async () => {
      const html = await servicio('a$&b$1').indexConToken();

      expect(html).toContain('content="a$&amp;b$1"');
    });

    it('acepta un head con atributos y en mayúsculas', async () => {
      writeFileSync(
        join(front, 'index.html'),
        '<HTML><HEAD lang="es"><title>x</title></HEAD></HTML>',
      );

      const html = await servicio('t').indexConToken();

      expect(html).toBe(
        `<HTML><HEAD lang="es">\n    <meta name="hm-token" content="t"><title>x</title></HEAD></HTML>`,
      );
    });

    it('sin head, pone el meta al principio', async () => {
      writeFileSync(join(front, 'index.html'), '<p>hola</p>');

      expect(await servicio('t').indexConToken()).toBe(
        '<meta name="hm-token" content="t">\n<p>hola</p>',
      );
    });

    it('relee el fichero cada vez (ng build --watch lo cambia)', async () => {
      const s = servicio();
      await s.indexConToken();
      writeFileSync(join(front, 'index.html'), '<head></head>nuevo');

      expect(await s.indexConToken()).toContain('nuevo');
    });

    it('es undefined si no hay carpeta del front o no hay index.html', async () => {
      expect(
        await servicio('t', join(carpeta, 'no-existe')).indexConToken(),
      ).toBeUndefined();
      rmSync(join(front, 'index.html'));
      expect(await servicio().indexConToken()).toBeUndefined();
    });
  });

  describe('ficheroEstatico', () => {
    it.each([
      ['/main.js', 'main.js'],
      [
        '/assets/logo%20con%20espacio.svg',
        join('assets', 'logo con espacio.svg'),
      ],
      [
        '//assets//logo%20con%20espacio.svg',
        join('assets', 'logo con espacio.svg'),
      ],
    ])('devuelve el fichero de %s', async (url, esperado) => {
      expect(await servicio().ficheroEstatico(url)).toBe(esperado);
    });

    it.each([
      ['la raíz', '/'],
      ['un fichero que no existe', '/no-existe.js'],
      ['una carpeta', '/assets'],
      ['la ruta de una página del router', '/datos/entidades'],
      ['el index.html', '/index.html'],
      ['el index.html con otra forma', '//./index.html'],
      ['un fichero oculto', '/.oculto'],
      ['una carpeta oculta', '/.git/config'],
      ['.. sin codificar', '/../fuera.txt'],
      ['.. codificado', '/%2e%2e/fuera.txt'],
      ['.. codificado con la barra', '/assets/..%2f..%2ffuera.txt'],
      ['una barra invertida', '/..%5cfuera.txt'],
      ['un byte nulo', '/main.js%00.txt'],
      ['una codificación incorrecta', '/%E0%A4%A'],
    ])('no sirve %s', async (_nombre, url) => {
      expect(await servicio().ficheroEstatico(url)).toBeUndefined();
    });

    it('no encuentra nada si la carpeta del front no existe', async () => {
      expect(
        await servicio('t', join(carpeta, 'no-existe')).ficheroEstatico(
          '/main.js',
        ),
      ).toBeUndefined();
    });
  });

  describe('paginaSinFront', () => {
    it('dice cómo compilar el front y dónde lo busca', () => {
      const pagina = servicio('t', '/ruta/<x>/browser').paginaSinFront();

      expect(pagina).toContain(COMANDO_COMPILAR_FRONT);
      expect(pagina).toContain('/ruta/&lt;x&gt;/browser');
    });
  });
});
