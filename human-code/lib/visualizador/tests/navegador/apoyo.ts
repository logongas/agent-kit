/** Lo que comparten los tests de navegador: la página de prueba abierta en Chromium y cómo se lee y se toca. */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import type { Aviso, EstadoMapa } from '../../index.ts';
import { grafo } from '../apoyo.ts';
import { hacerPrueba } from '../prueba.ts';
import { puntoLibre } from './punto-libre.ts';

/** Lo que se pulsa: una figura, un botón de una carpeta o el fondo. */
export const figura = (id: string): string => `[data-id="${id}"]`;
export const boton = (accion: string, carpeta: string): string => `[data-accion="${accion}"][data-carpeta="${carpeta}"]`;
export const FONDO = '#mapa > svg';

export interface Mapa {
  page: Page;
  /** Los `console.warn` que han salido. */
  advertencias: string[];
  /** Todo lo que hay pintado. */
  dibujo(): Promise<string>;
  estado(): Promise<EstadoMapa>;
  /** Todos menos los de `pasar`, que salen con solo mover el ratón. */
  avisos(): Promise<Aviso[]>;
  /** Los `id` de los avisos de `pasar`. */
  pasadas(): Promise<(string | null)[]>;
  /** Espera a que acabe la animación, si la hay. Ya lo hacen `poner`, `vista`, `ir`, `pulsar` y `apartar`. */
  parado(): Promise<void>;
  poner(campos: Partial<EstadoMapa>): Promise<void>;
  /** Elige una vista en la página. */
  vista(id: string): Promise<void>;
  /** La página recibe los avisos, pero no cambia el estado. */
  noResponder(): Promise<void>;
  /** Deja el ratón donde se ve ese elemento, sin nada encima, y dice dónde ha sido. */
  ir(selector: string): Promise<[number, number]>;
  /** Saca el ratón del mapa y espera a que no quede nada encendido. */
  apartar(): Promise<void>;
  /** Con el ratón de verdad: ir, apretar y soltar. */
  pulsar(selector: string): Promise<void>;
}

let carpeta: string, navegador: Browser | undefined;
before(async () => {
  carpeta = mkdtempSync(join(tmpdir(), 'human-code-'));
  hacerPrueba(grafo, join(carpeta, 'prueba.html'));
  navegador = await chromium.launch();
});
after(async () => {
  await navegador?.close();
  rmSync(carpeta, { recursive: true, force: true });
});

/** Un test con la página recién abierta. Falla también si la consola da un error o si se pide algo por la red. */
export function probar(nombre: string, cuerpo: (mapa: Mapa) => Promise<void>, opciones: BrowserContextOptions = {}): void {
  test(nombre, async () => {
    const page = await navegador!.newPage({ viewport: { width: 1012, height: 814 }, ...opciones });
    try {
      page.setDefaultTimeout(5000);
      const url = pathToFileURL(join(carpeta, 'prueba.html')).href;
      const errores: string[] = [], advertencias: string[] = [];
      page.on('pageerror', e => errores.push(String(e)));
      page.on('console', m => {
        if (m.type() === 'error') errores.push(m.text());
        if (m.type() === 'warning') advertencias.push(m.text());
      });
      page.on('request', r => { if (r.url() !== url) errores.push(`Pide ${r.url()}`); });
      await page.goto(url);
      await cuerpo(mapaDe(page, advertencias));
      assert.deepEqual(errores, []);
    } finally {
      await page.close();
    }
  });
}

function mapaDe(page: Page, advertencias: string[]): Mapa {
  const parado = async (): Promise<void> => { await page.waitForFunction(() => !document.querySelector('[data-animando]')); };
  const ir = async (selector: string): Promise<[number, number]> => {
    await parado();
    const punto = await page.evaluate(puntoLibre, selector);
    await page.mouse.move(...punto);
    return punto;
  };
  return {
    page, advertencias, ir, parado,
    dibujo: () => page.evaluate(() => document.getElementById('mapa')!.innerHTML),
    estado: () => page.evaluate(() => window.prueba.estado),
    avisos: () => page.evaluate(() => window.prueba.avisos.filter(a => a.accion !== 'pasar')),
    pasadas: () => page.evaluate(() => window.prueba.avisos.flatMap(a => a.accion === 'pasar' ? [a.id] : [])),
    async apartar() {
      await parado();
      await page.mouse.move(1, 1);
      await page.waitForFunction(() => (window.prueba.avisos.flatMap(a => a.accion === 'pasar' ? [a.id] : []).at(-1) ?? null) === null);
    },
    async poner(campos) {
      await page.evaluate(c => window.prueba.poner(c), campos);
      await parado();
    },
    async vista(id) {
      await page.selectOption('#vista', id);
      await parado();
    },
    noResponder: () => page.evaluate(() => { window.prueba.poner = () => {}; }),
    async pulsar(selector) {
      await ir(selector);
      await page.mouse.down();
      await page.mouse.up();
      await parado();
    },
  };
}

/** Todo lo que no puede cambiar al pasar: dónde están las figuras y los rótulos enteros. */
export const quieto = ({ page }: Mapa) => page.evaluate(() => {
  const todos = (selector: string) => [...document.querySelectorAll<SVGElement>(`#mapa ${selector}`)];
  return {
    figuras: todos('[data-id]').map(g => [g.dataset.id, ...[...g.querySelectorAll('polygon')].map(p => p.getAttribute('points'))]),
    rotulos: todos('[data-rotulo], [data-guia]').map(g => g.outerHTML),
  };
});
