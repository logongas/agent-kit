/** Lo que comparten los tests de navegador de la app: la página compilada, abierta en Chromium con file://, y cómo se lee y se toca. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  chromium,
  type Browser,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from 'playwright';
// De su `apoyo.ts` no se importa nada: al cargarlo arranca otro Chromium y genera su página de prueba
import { puntoLibre } from '../../../visualizador/tests/navegador/punto-libre.ts';

const rutaDe = (relativa: string): string => fileURLToPath(new URL(relativa, import.meta.url));
const EJEMPLO = rutaDe('../../../../example'),
  PLANTILLA = rutaDe('../../../plantilla.html');

/** Lo que se pulsa en el mapa: una figura, un botón de una carpeta o el fondo. */
export const figura = (id: string): string => `[data-id="${id}"]`;
export const boton = (accion: string, carpeta: string): string =>
  `[data-accion="${accion}"][data-carpeta="${carpeta}"]`;
export const FONDO = 'hc-visor svg';

/** Opciones del menú: la fija y, del ejemplo, una vista con pasos. */
export const TODO = 'Todo el código',
  CON_PASOS = 'Listado por páginas';

export interface App {
  page: Page;
  /** Los errores de la consola y lo pedido por la red. Lo que quede aquí al acabar hace fallar el test. */
  errores: string[];
  /** Todo lo que hay pintado en el mapa. */
  dibujo(): Promise<string>;
  /** Cuántos elementos del mapa hay así. */
  cuantos(selector: string): Promise<number>;
  /** Cada figura del mapa, con su `id` y su sitio en la ventana. */
  sitios(): Promise<[id: string, sitio: [number, number]][]>;
  /** De dónde a dónde va cada flecha. */
  flechas(): Promise<[de: string, a: string][]>;
  /** Espera a que haya salido el mapa. Con el ejemplo ya está hecho: hace falta con `datos` o al recargar. */
  listo(): Promise<void>;
  /** Espera a que la app haya respondido y el mapa esté quieto. Ya lo hace todo lo que sigue. */
  parado(): Promise<void>;
  /** Pulsa una opción del menú. */
  elegir(vista: string): Promise<void>;
  /** Pulsa un control de fuera del mapa, por su nombre. */
  accionar(rol: 'checkbox' | 'radio' | 'button', nombre: string): Promise<void>;
  /** Con el ratón de verdad: ir adonde se ve ese elemento del mapa, apretar y soltar. */
  pulsar(selector: string): Promise<void>;
  /** Igual, con un doble clic. */
  pulsarDosVeces(selector: string): Promise<void>;
  /** Lleva el mapa con el ratón, desde el fondo. */
  arrastrar(dx: number, dy: number): Promise<void>;
  /** Saca el ratón del mapa y espera a que no quede nada encendido por él. */
  apartar(): Promise<void>;
}

interface Opciones extends BrowserContextOptions {
  /** Lo que lleva la página en el hueco de los datos. Sin decirlo, el ejemplo, metido por `construir.py`. */
  datos?: string;
}

/** Abre una carpeta del mapa y, antes, las que la llevan dentro que estén cerradas. */
export async function abrirCarpetas(app: App, carpeta: string): Promise<void> {
  const partes = carpeta.split('/');
  for (let k = 1; k <= partes.length; k++) {
    const abrir = boton('abrir', partes.slice(0, k).join('/'));
    if ((await app.cuantos(abrir)) > 0) await app.pulsar(abrir);
  }
}

/** El diálogo de código. */
export const dialogo = (app: App): Locator => app.page.getByRole('dialog');

/** El texto del fichero que enseña el diálogo entero, sin el diff. */
export const textoCompleto = async (app: App): Promise<string> =>
  (await dialogo(app).locator('[data-numero]').allTextContents()).join('');

let carpeta: string,
  navegador: Browser | undefined,
  ejemplo: string | undefined,
  paginas = 0;
before(async () => {
  carpeta = mkdtempSync(join(tmpdir(), 'human-code-'));
  navegador = await chromium.launch();
});
after(async () => {
  await navegador?.close();
  rmSync(carpeta, { recursive: true, force: true });
});

/** Se construye una vez, con el primer test que lo pide. */
function construirEjemplo(): string {
  if (ejemplo) return ejemplo;
  const salida = join(carpeta, 'ejemplo.html');
  execFileSync('python3', ['-B', rutaDe('../../../escaner/construir.py'), EJEMPLO, salida], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  return (ejemplo = salida);
}

function paginaCon(datos: string): string {
  const salida = join(carpeta, `datos-${++paginas}.html`);
  writeFileSync(
    salida,
    readFileSync(PLANTILLA, 'utf8').replace('/*DATOS*/', () => datos),
  );
  return salida;
}

/** Un test con la página recién abierta. Falla también si la consola da un error o si se pide algo por la red. */
export function probar(
  nombre: string,
  cuerpo: (app: App) => Promise<void>,
  { datos, ...opciones }: Opciones = {},
): void {
  test(nombre, async () => {
    const url = pathToFileURL(datos === undefined ? construirEjemplo() : paginaCon(datos)).href;
    const page = await navegador!.newPage({ viewport: { width: 1600, height: 900 }, ...opciones });
    try {
      page.setDefaultTimeout(10_000);
      const errores: string[] = [];
      page.on('pageerror', (e) => errores.push(String(e)));
      page.on('console', (m) => {
        if (m.type() === 'error') errores.push(m.text());
      });
      page.on('request', (r) => {
        if (r.url() !== url) errores.push(`Pide ${r.url()}`);
      });
      await page.goto(url);
      const app = appDe(page, errores);
      if (datos === undefined) await app.listo();
      await cuerpo(app);
      assert.deepEqual(errores, []);
    } finally {
      await page.close();
    }
  });
}

function appDe(page: Page, errores: string[]): App {
  const parado = async (): Promise<void> => {
    // Angular responde, como muy tarde, en el fotograma siguiente: antes de él, la animación aún no ha empezado
    await page.evaluate(
      () => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo))),
    );
    await page.waitForFunction(() => !document.querySelector('[data-animando]'));
  };
  const ir = async (selector: string): Promise<[number, number]> => {
    await parado();
    const punto = await page.evaluate(puntoLibre, selector);
    await page.mouse.move(...punto);
    return punto;
  };
  return {
    page,
    errores,
    parado,
    dibujo: () => page.evaluate(() => document.querySelector('hc-visor svg')!.innerHTML),
    cuantos: (selector) => page.locator(`hc-visor ${selector}`).count(),
    sitios: () =>
      page.evaluate(() =>
        [...document.querySelectorAll<SVGElement>('hc-visor [data-id]')].map((f) => {
          const { x, y } = f.getBoundingClientRect();
          return [f.dataset.id!, [x, y]];
        }),
      ),
    flechas: () =>
      page.evaluate(() =>
        [...document.querySelectorAll<SVGElement>('hc-visor path[data-flecha]')].map((f) =>
          JSON.parse(f.dataset.flecha!),
        ),
      ),
    async listo() {
      await page.waitForSelector('hc-visor [data-id]');
      await parado();
    },
    async elegir(vista) {
      await page
        .getByRole('navigation', { name: 'Vistas' })
        .getByRole('button', { name: vista, exact: true })
        .click();
      await parado();
    },
    async accionar(rol, nombre) {
      await page.getByRole(rol, { name: nombre, exact: true }).click();
      await parado();
    },
    async pulsar(selector) {
      await ir(selector);
      await page.mouse.down();
      await page.mouse.up();
      await parado();
    },
    async pulsarDosVeces(selector) {
      await page.mouse.dblclick(...(await ir(selector)));
      await parado();
    },
    async arrastrar(dx, dy) {
      const [x, y] = await ir(FONDO);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 4 });
      await page.mouse.up();
      await parado();
    },
    async apartar() {
      await page.mouse.move(1, 1);
      await parado();
      // La ficha sale con lo que hay bajo el ratón y es lo último que se va
      await page.waitForFunction(() => !document.querySelector('hc-visor [data-ficha]'));
    },
  };
}
