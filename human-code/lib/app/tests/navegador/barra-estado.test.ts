/** La barra de estado en un navegador de verdad: «Ver todo» y la frase del paso marcado. */
import assert from 'node:assert/strict';
import { leerEjemplo } from '../../../grafo/tests/datos.ts';
import { boton, CON_PASOS, figura, FONDO, probar } from './apoyo.ts';

const API = 'front/api',
  PIEZA = 'front/api/municipio';

probar('«Ver todo» vuelve a enseñar el mapa entero tras arrastrarlo', async (app) => {
  const alAbrir = await app.dibujo();
  await app.arrastrar(150, -60);
  await app.apartar();
  assert.notEqual(await app.dibujo(), alAbrir);
  await app.accionar('button', 'Ver todo');
  assert.equal(await app.dibujo(), alAbrir);
});

probar('«Ver todo» vuelve a enseñar el mapa entero tras centrar una carpeta', async (app) => {
  // (◎) también la selecciona y la abre, y eso se queda: se deja así de antemano, para que solo cambie la cámara
  await app.pulsar(figura(API));
  await app.apartar();
  const entero = await app.dibujo();
  await app.pulsar(boton('centrar', API));
  await app.apartar();
  assert.notEqual(await app.dibujo(), entero);
  await app.accionar('button', 'Ver todo');
  assert.equal(await app.dibujo(), entero);
});

probar(
  'pulsar el número de un paso saca su frase en la barra, y el fondo la quita',
  async (app) => {
    const { pasos } = leerEjemplo().vistas.find((v) => v.nombre === CON_PASOS)!,
      paso = pasos.findIndex(({ a }) => a === PIEZA),
      frase = app.page.locator('.c-barra-estado__paso');
    assert.ok(paso >= 0);
    await app.elegir(CON_PASOS);
    assert.equal(await frase.count(), 0);
    await app.pulsar(`[data-rotulo="${PIEZA}"][data-paso]`);
    assert.equal(await frase.innerText(), `Paso ${paso + 1}: ${pasos[paso]!.frase}`);
    await app.pulsar(FONDO);
    assert.equal(await frase.count(), 0);
  },
);
