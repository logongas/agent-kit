/** Ocultar carpetas en un navegador de verdad: desde el panel y desde el mapa, en todas las vistas y al recargar. */
import assert from 'node:assert/strict';
import { leerEjemplo } from '../../../grafo/tests/datos.ts';
import { boton, CON_PASOS, figura, probar, TODO, type App } from './apoyo.ts';

const API = 'front/api',
  NOMBRE = 'api';
const marcada = ({ page }: App, nombre: string): Promise<boolean> =>
  page.getByRole('checkbox', { name: nombre, exact: true }).isChecked();

// Sin animación: se recorren todas las vistas tres veces
probar(
  'marcar una carpeta la quita de todas las vistas, también al recargar, y desmarcarla la devuelve',
  async (app) => {
    const { page } = app,
      vistas = [TODO, ...leerEjemplo().vistas.map((v) => v.nombre)],
      alAbrir = await app.dibujo();
    const conLaCarpeta = async (): Promise<string[]> => {
      const salen: string[] = [];
      for (const vista of vistas) {
        await app.elegir(vista);
        const suyo = `:is(${figura(API)}, [data-id^="${API}/"], [data-rotulo^="${API}/"])`;
        if ((await app.cuantos(suyo)) > 0) salen.push(vista);
      }
      await app.elegir(TODO);
      return salen;
    };
    assert.ok((await conLaCarpeta()).length > 1);

    await app.accionar('checkbox', NOMBRE);
    assert.deepEqual(await conLaCarpeta(), []);

    await page.reload();
    await app.listo();
    assert.ok(await marcada(app, NOMBRE));
    assert.deepEqual(await conLaCarpeta(), []);

    await app.accionar('checkbox', NOMBRE);
    assert.equal(await app.dibujo(), alAbrir);
    await page.reload();
    await app.listo();
    assert.equal(await app.dibujo(), alAbrir);
  },
  { reducedMotion: 'reduce' },
);

probar(
  'el (✕) del mapa quita la carpeta y la marca en el panel, desplegado hasta ella',
  async (app) => {
    const carpeta = 'front/features/territorio/municipio',
      enElPanel = app.page.getByRole('treeitem', { name: 'municipio', exact: true });
    await app.elegir(CON_PASOS);
    assert.equal(await app.cuantos(figura(carpeta)), 1);
    assert.equal(await enElPanel.count(), 0);

    // Su (✕) solo sale en la seleccionada o con el ratón encima
    await app.pulsar(figura(carpeta));
    await app.pulsar(boton('esconder', carpeta));
    assert.equal(await app.cuantos(`:is(${figura(carpeta)}, [data-id^="${carpeta}/"])`), 0);
    assert.ok(await enElPanel.isVisible());
    assert.ok(await marcada(app, 'municipio'));

    await app.accionar('checkbox', 'municipio');
    assert.equal(await app.cuantos(figura(carpeta)), 1);
  },
);
