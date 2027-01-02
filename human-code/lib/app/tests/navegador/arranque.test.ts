/** La página compilada en un navegador de verdad: abre con file:// y, si no puede enseñar el mapa, dice por qué. */
import assert from 'node:assert/strict';
import { FORMATO } from '../../../grafo/index.ts';
import { figura, probar, type App } from './apoyo.ts';

/** La página tiene un solo aviso, a la vista, y nada más. */
async function soloDice({ page }: App, mensaje: RegExp): Promise<void> {
  const aviso = page.getByRole('alert');
  await aviso.waitFor();
  assert.match(await aviso.innerText(), mensaje);
  assert.equal((await page.locator('body').innerText()).trim(), (await aviso.innerText()).trim());
}

probar('abre con «Todo el código»: salen front y back, sin ninguna flecha', async (app) => {
  const { page } = app;
  assert.match(await page.locator('hc-cabecera').innerText(), /Rama 23/);
  assert.deepEqual(await page.locator('hc-menu-lateral [aria-pressed="true"]').allInnerTexts(), [
    'Todo el código',
  ]);
  for (const id of ['front', 'back']) {
    assert.equal(await app.cuantos(figura(id)), 1, id);
    assert.ok((await app.cuantos(`[data-id^="${id}/"]`)) > 0, `dentro de ${id}`);
  }
  assert.equal(await app.cuantos('[data-flecha]'), 0);
});

probar('sin datos, dice que es la plantilla', (app) => soloDice(app, /no lleva datos/), {
  datos: '/*DATOS*/',
});

probar(
  'con otro formato, dice cuál tienen los datos y cuál lee la página',
  (app) => soloDice(app, new RegExp(`formato ${FORMATO + 1} .* lee el ${FORMATO}\\b`)),
  { datos: JSON.stringify({ formato: FORMATO + 1 }) },
);

// Un grafo que se deja leer, pero al que le falta lo que pinta la página
probar(
  'si falla al arrancar, lo dice en lugar de quedarse en blanco, y el error va a la consola',
  async (app) => {
    await soloDice(app, /no ha podido arrancar/);
    assert.ok(app.errores.splice(0).length > 0);
  },
  { datos: JSON.stringify({ formato: FORMATO, nodos: [], relaciones: [] }) },
);
