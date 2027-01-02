/** El diálogo de código en un navegador de verdad: cómo se abre y se cierra, y sus pestañas. */
import assert from 'node:assert/strict';
import { leerEjemplo } from '../../../grafo/tests/datos.ts';
import { abrirCarpetas, boton, dialogo, figura, probar, textoCompleto, type App } from './apoyo.ts';

const API = 'front/api',
  PIEZA = `${API}/municipio`,
  SERVICIOS = 'back/territorio/domain/service',
  SERVICIO = `${SERVICIOS}/MunicipioService`,
  SERVICIO_IMPL = `${SERVICIOS}/impl/MunicipioServiceImpl`,
  LISTADOS = 'front/features/territorio/municipio',
  LISTADO = `${LISTADOS}/municipio-listado`;

const { nodos, ficheros } = leerEjemplo();
const ficherosDe = (id: string): string[] => {
  const nodo = nodos.find((n) => n.id === id);
  assert.ok(nodo?.clase === 'fichero', id);
  return nodo.ficheros;
};
const nombreDe = (ruta: string): string => ruta.split('/').at(-1)!;

probar('el primer clic selecciona y el segundo abre el código', async (app) => {
  await app.pulsar(boton('abrir', API));
  await app.pulsar(figura(PIEZA));
  // Lo que queda sin el ratón encima es de lo seleccionado
  await app.apartar();
  const suyas = await app.flechas();
  assert.ok(suyas.length > 0);
  assert.ok(suyas.every(([de]) => de === PIEZA));
  assert.equal(await dialogo(app).count(), 0);

  await app.pulsar(figura(PIEZA));
  await dialogo(app).waitFor();
  const nodo = nodos.find((n) => n.id === PIEZA)!;
  assert.equal(await dialogo(app).getByRole('heading').innerText(), nodo.nombre);
});

probar('el doble clic abre el código, una sola vez', async (app) => {
  await app.pulsar(boton('abrir', API));
  await app.pulsarDosVeces(figura(PIEZA));
  await dialogo(app).waitFor();
  assert.equal(await dialogo(app).count(), 1);
  await app.page.keyboard.press('Escape');
  await dialogo(app).waitFor({ state: 'detached' });
});

const MODOS_DE_CERRAR: Record<string, (app: App) => Promise<void>> = {
  'con la ✕': (app) => dialogo(app).getByRole('button', { name: 'Cerrar', exact: true }).click(),
  'pulsando fuera': (app) => app.page.mouse.click(5, 450),
  'con Escape': (app) => app.page.keyboard.press('Escape'),
};
for (const [como, cerrar] of Object.entries(MODOS_DE_CERRAR))
  probar(`se cierra ${como}, y el mapa sigue igual`, async (app) => {
    await app.pulsar(boton('abrir', API));
    await app.pulsar(figura(PIEZA));
    await app.apartar();
    const mapa = await app.dibujo();
    await app.pulsar(figura(PIEZA));
    await dialogo(app).waitFor();
    // Pulsar dentro no lo cierra
    await dialogo(app).getByRole('heading').click();
    await app.parado();
    assert.equal(await dialogo(app).count(), 1);

    await cerrar(app);
    await dialogo(app).waitFor({ state: 'detached' });
    // El foco vuelve al mapa: falla solo si no llega
    await app.page.waitForFunction(() => document.activeElement?.closest('hc-visor'));
    // Con su marco solo si se ha cerrado con el teclado
    assert.equal(
      await app.page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle),
      como === 'con Escape' ? 'solid' : 'none',
    );
    await app.apartar();
    assert.equal(await app.dibujo(), mapa);
    // Y sigue respondiendo: la pieza aún es la seleccionada, así que basta un clic
    await app.pulsar(figura(PIEZA));
    await dialogo(app).waitFor();
  });

/** Pasa por todas las pestañas y mira que cada una enseña su fichero. Da lo que pone en cada una. */
async function recorrerPestanas(app: App, rutas: string[]): Promise<string[]> {
  const pestanas = dialogo(app).getByRole('tab');
  await dialogo(app).waitFor();
  assert.equal(await pestanas.count(), rutas.length);
  for (const [k, ruta] of rutas.entries()) {
    // La primera ya está abierta
    if (k > 0) await pestanas.nth(k).click();
    await dialogo(app).getByText(ruta, { exact: true }).waitFor();
    assert.deepEqual(
      await pestanas.evaluateAll((todas) => todas.map((p) => p.getAttribute('aria-selected'))),
      rutas.map((_, i) => String(i === k)),
    );
    assert.equal(await textoCompleto(app), ficheros[ruta]!.ahora);
  }
  return (await pestanas.allInnerTexts()).map((texto) => texto.trim().replace(/\s+/g, ' '));
}

probar('un componente tiene una pestaña por fichero, sin los tests', async (app) => {
  const rutas = ficherosDe(LISTADO);
  assert.equal(rutas.length, 2);
  await abrirCarpetas(app, LISTADOS);
  await app.pulsarDosVeces(figura(LISTADO));
  assert.deepEqual(await recorrerPestanas(app, rutas), rutas.map(nombreDe));
});

probar('una interfaz tiene la suya y la de su implementación', async (app) => {
  await abrirCarpetas(app, SERVICIOS);
  await app.pulsarDosVeces(figura(SERVICIO));
  assert.deepEqual(
    await recorrerPestanas(app, [...ficherosDe(SERVICIO), ...ficherosDe(SERVICIO_IMPL)]),
    ['MunicipioService interfaz', 'MunicipioServiceImpl implementación'],
  );
});
