/** El mapa dentro de la app, en un navegador de verdad: el menú, lo que hace cada clic y la cámara. */
import assert from 'node:assert/strict';
import { leerEjemplo } from '../../../grafo/tests/datos.ts';
import { boton, CON_PASOS, figura, FONDO, probar, TODO, type App } from './apoyo.ts';

const API = 'front/api',
  PIEZA = 'front/api/municipio';

/** Dónde está una figura en la ventana. */
const sitioDe = async (app: App, id: string): Promise<[number, number]> =>
  new Map(await app.sitios()).get(id)!;

// Sin animación, que son muchas: aquí solo importa cómo queda
probar(
  'cada vista del menú cambia el mapa y su opción queda marcada',
  async (app) => {
    const { page } = app,
      alAbrir = await app.dibujo(),
      vistas = leerEjemplo().vistas.map((v) => v.nombre);
    assert.ok(vistas.length > 0);
    assert.deepEqual(await page.locator('hc-menu-lateral button').allInnerTexts(), [
      TODO,
      ...vistas,
    ]);
    const deQuien = new Map([[alAbrir, TODO]]);
    for (const vista of vistas) {
      await app.elegir(vista);
      assert.deepEqual(
        await page.locator('hc-menu-lateral [aria-pressed="true"]').allInnerTexts(),
        [vista],
      );
      assert.ok((await app.cuantos('[data-id]')) > 0, `${vista} sale vacía`);
      const dibujo = await app.dibujo();
      assert.equal(deQuien.get(dibujo), undefined, `${vista} enseña lo mismo que otra`);
      deQuien.set(dibujo, vista);
    }
    await app.elegir(TODO);
    assert.equal(await app.dibujo(), alAbrir);
  },
  { reducedMotion: 'reduce' },
);

probar('(+) abre una carpeta y (−) la cierra', async (app) => {
  const dentro = `[data-id^="${API}/"]`,
    alAbrir = await app.dibujo();
  assert.equal(await app.cuantos(dentro), 0);
  await app.pulsar(boton('abrir', API));
  assert.ok((await app.cuantos(dentro)) > 0);
  await app.pulsar(boton('cerrar', API));
  await app.apartar();
  assert.equal(await app.dibujo(), alAbrir);
});

probar(
  'pulsar una pieza saca sus flechas, que siguen al apartar el ratón, y pulsar el fondo las quita',
  async (app) => {
    await app.pulsar(boton('abrir', API));
    await app.apartar();
    assert.deepEqual(await app.flechas(), []);
    await app.pulsar(figura(PIEZA));
    await app.apartar();
    const suyas = await app.flechas();
    assert.ok(suyas.length > 0);
    assert.deepEqual(
      suyas.filter(([de]) => de !== PIEZA),
      [],
    );
    await app.pulsar(FONDO);
    await app.apartar();
    assert.deepEqual(await app.flechas(), []);
  },
);

probar('pulsar el número de un paso lo marca, y el fondo lo desmarca', async (app) => {
  await app.elegir(CON_PASOS);
  assert.equal(await app.cuantos('[data-actual]'), 0);
  await app.pulsar(`[data-rotulo="${PIEZA}"][data-paso]`);
  await app.apartar();
  assert.equal(await app.cuantos('[data-actual]'), 1);
  assert.equal(await app.cuantos(`[data-rotulo="${PIEZA}"] [data-actual]`), 1);
  await app.pulsar(FONDO);
  await app.apartar();
  assert.equal(await app.cuantos('[data-actual]'), 0);
});

probar('con la cámara movida, cambiar de vista la encaja', async (app) => {
  await app.elegir(CON_PASOS);
  const encajada = await app.dibujo();
  await app.elegir(TODO);
  const [x, y] = await sitioDe(app, 'front');
  await app.arrastrar(150, -60);
  const [x2, y2] = await sitioDe(app, 'front');
  assert.ok(
    Math.hypot(x2 - x - 150, y2 - y + 60) < 1,
    `el arrastre la ha llevado de ${[x, y]} a ${[x2, y2]}`,
  );
  await app.elegir(CON_PASOS);
  assert.equal(await app.dibujo(), encajada);
});
