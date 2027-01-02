/** Los paneles de la derecha en un navegador de verdad: qué pone y quita en el mapa cada filtro. */
import assert from 'node:assert/strict';
import { leerEjemplo, leerMinimo } from '../../../grafo/tests/datos.ts';
import { boton, CON_PASOS, figura, probar, TODO, type App } from './apoyo.ts';

/** Con «Todo el código», tiene un fichero o más de cada estado del ejemplo. */
const API = 'front/api',
  PIEZA = 'front/api/municipio';

/** Los `id` de las figuras que salen dentro de una carpeta, en orden. */
const dentroDe = async (app: App, carpeta: string): Promise<string[]> =>
  (await app.sitios())
    .map(([id]) => id)
    .filter((id) => id.startsWith(`${carpeta}/`))
    .sort();

// Sin animación, que son muchos cambios
probar(
  'cada estado quita y pone sus piezas, y solo las suyas',
  async (app) => {
    const { nodos, estados } = leerEjemplo(),
      piezas = nodos.flatMap((n) => (n.clase === 'fichero' && n.padre === API ? [n] : [])),
      // «Borrado» no sale: el ejemplo no tiene ninguno
      conPiezas = estados.filter(({ id }) => piezas.some((p) => p.estado === id));
    assert.equal(conPiezas.length, 4);
    await app.pulsar(boton('abrir', API));
    for (const { id, nombre } of conPiezas) {
      const check = app.page.getByRole('checkbox', { name: nombre, exact: true }),
        alAbrir = id !== 'igual';
      for (const marcado of [!alAbrir, alAbrir]) {
        await app.accionar('checkbox', nombre);
        assert.equal(await check.isChecked(), marcado, nombre);
        const seVen = piezas.filter(({ estado }) => (estado === id ? marcado : estado !== 'igual'));
        assert.deepEqual(
          await dentroDe(app, API),
          seVen.map((p) => p.id).sort(),
          `${nombre}: ${marcado}`,
        );
      }
    }
  },
  { reducedMotion: 'reduce' },
);

probar(
  'con un grafo que tiene borrados, «Borrado» quita y pone los suyos',
  async (app) => {
    const borrada = figura('back/cliente/ClienteAntiguo');
    await app.listo();
    await app.accionar('radio', 'Antes');
    await app.pulsar(boton('abrir', 'back/cliente'));
    assert.equal(await app.cuantos(borrada), 1);
    await app.accionar('checkbox', 'Borrado');
    assert.equal(await app.cuantos(borrada), 0);
    await app.accionar('checkbox', 'Borrado');
    assert.equal(await app.cuantos(borrada), 1);
  },
  { datos: JSON.stringify(leerMinimo()) },
);

/** Pone «Antes» y vuelve a «Después». Da lo que solo sale en una de las dos, tras mirar que lo demás no se ha movido. */
async function antesYDespues(app: App): Promise<{ seVan: string[]; llegan: string[] }> {
  await app.apartar();
  const dibujo = await app.dibujo(),
    despues = new Map(await app.sitios());
  await app.accionar('radio', 'Antes');
  const antes = new Map(await app.sitios()),
    siguen = [...antes].filter(([id]) => despues.has(id));
  assert.ok(
    siguen.some(([id]) => id.split('/').length > 2),
    'no sigue ningún fichero',
  );
  for (const [id, sitio] of siguen) assert.deepEqual(sitio, despues.get(id), id);
  await app.accionar('radio', 'Después');
  assert.equal(await app.dibujo(), dibujo);
  return {
    seVan: [...despues.keys()].filter((id) => !antes.has(id)),
    llegan: [...antes.keys()].filter((id) => !despues.has(id)),
  };
}

probar('«Antes» quita lo nuevo sin mover nada de sitio', async (app) => {
  await app.pulsar(boton('abrir', API));
  const { seVan, llegan } = await antesYDespues(app);
  assert.ok(seVan.includes(PIEZA));
  assert.deepEqual(llegan, []);
});

probar(
  '«Antes» pone lo borrado sin mover nada de sitio',
  async (app) => {
    await app.listo();
    await app.pulsar(boton('abrir', 'back/cliente'));
    const { llegan } = await antesYDespues(app);
    assert.deepEqual(llegan, ['back/cliente/ClienteAntiguo']);
  },
  { datos: JSON.stringify(leerMinimo()) },
);

probar('«Lo que usa» y «Quién lo usa» cambian las flechas de lo seleccionado', async (app) => {
  await app.pulsar(boton('abrir', API));
  await app.pulsar(figura(PIEZA));
  await app.apartar();
  const usa = await app.flechas();
  assert.ok(usa.length > 0);
  assert.ok(usa.every(([de]) => de === PIEZA));

  await app.accionar('checkbox', 'Quién lo usa');
  const todas = await app.flechas();
  await app.accionar('checkbox', 'Lo que usa');
  const loUsan = await app.flechas();
  assert.ok(loUsan.length > 0);
  assert.ok(loUsan.every(([, a]) => a === PIEZA));
  assert.deepEqual(todas.map(String).sort(), [...usa, ...loUsan].map(String).sort());

  await app.accionar('checkbox', 'Quién lo usa');
  assert.deepEqual(await app.flechas(), []);
});

probar(
  'los filtros se quedan al cambiar de vista',
  async (app) => {
    const { page } = app,
      controles = () =>
        page
          .locator('hc-main-layout')
          .locator('input[type="checkbox"], input[type="radio"]')
          .evaluateAll((todos) => todos.map((c) => (c as HTMLInputElement).checked)),
      alAbrir = await controles();
    await app.elegir(CON_PASOS);
    const sinFiltrar = await app.dibujo();
    await app.accionar('checkbox', 'Receta repetida');
    await app.accionar('checkbox', 'Quién lo usa');
    await app.accionar('checkbox', 'shared/ui');
    const filtrada = await app.dibujo(),
      elegidos = await controles();
    assert.notEqual(filtrada, sinFiltrar);
    assert.notDeepEqual(elegidos, alAbrir);

    await app.elegir(TODO);
    assert.deepEqual(await controles(), elegidos);
    assert.equal(await app.cuantos(figura('front/shared/ui')), 0);
    await app.elegir(CON_PASOS);
    assert.deepEqual(await controles(), elegidos);
    assert.equal(await app.dibujo(), filtrada);

    // «Antes» deja esa vista casi vacía: aparte
    await app.accionar('radio', 'Antes');
    await app.elegir(TODO);
    assert.ok(await page.getByRole('radio', { name: 'Antes', exact: true }).isChecked());
    await app.pulsar(boton('abrir', API));
    assert.equal(await app.cuantos(figura('front/api/trabajador')), 1);
    assert.equal(await app.cuantos(figura(PIEZA)), 0);
  },
  { reducedMotion: 'reduce' },
);
