/** Pasar el ratón por encima en un navegador de verdad: qué se enciende, cuándo se avisa y que nada se mueva. */
import assert from 'node:assert/strict';
import { COLOR, MOVIMIENTO, OPACIDAD } from '../../ajustes.ts';
import { arbol } from '../apoyo.ts';
import { boton, figura, FONDO, probar, quieto, type Mapa } from './apoyo.ts';

const API = 'front/api', TERRITORIO = 'back/territorio', VISTA = 'listado-por-paginas';

const caminos = ({ page }: Mapa): Promise<string[]> =>
  page.evaluate(() => [...document.querySelectorAll('#mapa path[data-flecha]')].map(p => p.getAttribute('data-flecha') + p.getAttribute('d')!));
const fichaDe = ({ page }: Mapa): Promise<string | null> =>
  page.evaluate(() => document.querySelector<SVGElement>('[data-ficha]')?.dataset.ficha ?? null);
/** Hasta que se avisa de que el ratón está ahí. La página responde en el acto. */
const esperarA = (mapa: Mapa, id: string | null): Promise<unknown> =>
  mapa.page.waitForFunction(i => window.prueba.avisos.flatMap(a => a.accion === 'pasar' ? [a.id] : []).at(-1) === i, id);
/** Para ver que algo NO pasa. */
const dejarPasar = ({ page }: Mapa, ms: number): Promise<void> => page.evaluate(t => new Promise(listo => setTimeout(listo, t)), ms);
const pasarPor = async (mapa: Mapa, selector: string, id: string): Promise<void> => { await mapa.ir(selector); await esperarA(mapa, id); };

const figuras = ({ page }: Mapa): Promise<string[]> =>
  page.evaluate(() => [...document.querySelectorAll<SVGElement>('#mapa [data-id]')].map(g => g.dataset.id!));

/** Las piezas de la vista que tienen alguna relación con otra pieza de la vista. */
const conRelaciones = (visibles: readonly string[]): string[] =>
  visibles.filter(id => [...arbol.salen(id).map(r => r.a), ...arbol.entran(id).map(r => r.de)].some(otra => visibles.includes(otra)));

probar('al pasar por un nodo salen sus flechas y se enciende; al salir, todo queda como estaba, y nada se ha movido', async mapa => {
  await mapa.vista(VISTA);
  const { visibles } = await mapa.estado(), pieza = conRelaciones(visibles!)[0]!;
  const dibujo = await mapa.dibujo(), antes = await quieto(mapa), flechas = await caminos(mapa);
  for (const id of [pieza, 'back']) {
    await pasarPor(mapa, figura(id), id);
    assert.deepEqual(await quieto(mapa), antes, id);
    const ahora = await caminos(mapa);
    assert.ok(ahora.length > flechas.length, `${id} no enseña sus flechas`);
    assert.deepEqual(ahora.slice(0, flechas.length), flechas, `${id} cambia las que había`);
    assert.ok(await mapa.page.locator(`${figura(id)} polygon[stroke="${COLOR.encendido}"]`).count() > 0, `${id} no se enciende`);
    await mapa.apartar();
    assert.equal(await mapa.dibujo(), dibujo, id);
  }
});

probar('las flechas del ratón tampoco mueven las pedidas con `flechas`', async mapa => {
  await mapa.poner({ flechas: [{ de: [API], a: null }, { de: null, a: [API] }] });
  const flechas = await caminos(mapa), antes = await quieto(mapa);
  assert.ok(flechas.length > 0);
  await pasarPor(mapa, figura(TERRITORIO), TERRITORIO);
  const ahora = await caminos(mapa);
  assert.ok(ahora.length > flechas.length);
  assert.deepEqual(ahora.slice(0, flechas.length), flechas);
  assert.deepEqual(await quieto(mapa), antes);
});

probar('con el ratón quieto sobre una carpeta con muchas flechas hay un solo aviso, aunque le pase una por debajo', async mapa => {
  const { page } = mapa;
  // `front`, abierta: sus flechas salen de los bordes y cruzan el mapa
  await page.evaluate(() => {
    const { poner } = window.prueba;
    window.prueba.poner = campos => poner({ ...campos, ...campos.resaltado && { resaltado: { ...campos.resaltado, flechas: [{ de: null, a: null }] } } });
  });
  await pasarPor(mapa, figura('front'), 'front');
  // Un punto del suelo por el que pase alguna
  const punto = await page.evaluate(() => {
    for (const p of document.querySelectorAll<SVGPathElement>('#mapa path[data-flecha]')) for (let t = 0; t < p.getTotalLength(); t += 4) {
      const { x, y } = new DOMPoint(p.getPointAtLength(t).x, p.getPointAtLength(t).y).matrixTransform(p.getScreenCTM()!);
      const pila = document.elementsFromPoint(x, y).map(e => e.closest<SVGElement>('[data-flecha], [data-id], [data-rotulo], [data-accion]'));
      if (pila[0]?.dataset.flecha && pila.find(e => !e?.dataset.flecha)?.dataset.id === 'front') return [x, y] as const;
    }
    return null;
  });
  assert.ok(punto, 'ninguna flecha pasa por el suelo de front');
  await mapa.apartar();
  const antes = await mapa.pasadas();
  await page.mouse.move(...punto);
  await dejarPasar(mapa, 1500);
  assert.deepEqual((await mapa.pasadas()).slice(antes.length), ['front']);
  assert.equal(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-flecha]'), punto), true, 'la flecha, o su número, sigue debajo');
  // Y pulsar ahí es pulsar la flecha
  await page.mouse.down();
  await page.mouse.up();
  assert.equal((await mapa.avisos()).at(-1)?.accion, 'pulsar-flecha');
});

probar('la ficha y los botones salen al momento, antes que el aviso, y se van al salir', async mapa => {
  await mapa.noResponder();
  const { page } = mapa, punto = await mapa.ir(figura(API));
  await mapa.apartar();
  // Dentro de la página y de una vez: entre un `evaluate` y otro podría pasar ya la espera
  const alMomento = await page.evaluate(([clientX, clientY]) => {
    const avisos = window.prueba.avisos.length, svg = document.querySelector('#mapa > svg')!;
    svg.dispatchEvent(new PointerEvent('pointermove', { clientX, clientY, isPrimary: true }));
    return {
      ficha: document.querySelector<SVGElement>('[data-ficha]')?.dataset.ficha, avisos: window.prueba.avisos.length - avisos,
      botones: [...document.querySelectorAll<SVGElement>('[data-carpeta="front/api"]')].map(b => b.dataset.accion),
    };
  }, punto);
  assert.deepEqual(alMomento, { ficha: API, avisos: 0, botones: ['abrir', 'centrar', 'esconder'] });
  await esperarA(mapa, API);

  // (◎) y (✕) son de su carpeta: al ir a ellos no se sale de ella
  const antes = (await mapa.pasadas()).length;
  await mapa.ir(boton('centrar', API));
  await dejarPasar(mapa, 3 * MOVIMIENTO.espera);
  assert.equal((await mapa.pasadas()).length, antes);
  await mapa.pulsar(boton('esconder', API));
  assert.deepEqual(await mapa.avisos(), [{ accion: 'esconder', id: API }]);

  await mapa.page.mouse.move(1, 1);
  assert.equal(await fichaDe(mapa), null);
  assert.equal(await page.locator('[data-accion="centrar"]').count(), 0);
});

probar('la ficha no tapa el número de ninguna flecha, ni de las pedidas ni de las del ratón, y no salta cuando salen', async mapa => {
  const { page } = mapa;
  const sitios = () => page.evaluate(() => {
    const cajas = (selector: string) => [...document.querySelectorAll(`#mapa ${selector}`)].map(e => e.getBoundingClientRect());
    const [f] = cajas('[data-ficha]'), pildoras = cajas('g[data-flecha]');
    return {
      ficha: f && [f.x, f.y], pildoras: pildoras.length,
      tapadas: pildoras.filter(p => f && f.left < p.right && p.left < f.right && f.top < p.bottom && p.top < f.bottom).length,
    };
  });
  for (const flechas of [[], [{ de: null, a: null }]]) {
    await mapa.poner({ flechas });
    let vistas = 0;
    for (const id of await figuras(mapa)) {
      await mapa.ir(figura(id));
      const antes = await sitios();
      await esperarA(mapa, id);
      const despues = await sitios();
      assert.deepEqual([despues.ficha, despues.tapadas], [antes.ficha, 0], id);
      vistas += despues.pildoras;
      await mapa.apartar();
    }
    assert.ok(vistas > 10, `solo ${vistas}`);
  }
});

probar('cruzar deprisa varias piezas no avisa de cada una', async mapa => {
  const { page } = mapa, cruzadas = await page.evaluate(() => {
    const svg = document.querySelector('#mapa > svg')!, { left, top, width, height } = svg.getBoundingClientRect(), fichas = new Set<string>();
    for (let k = 0; k <= 60; k++) {
      svg.dispatchEvent(new PointerEvent('pointermove', { clientX: left + width * k / 60, clientY: top + height / 2, isPrimary: true }));
      const ficha = document.querySelector<SVGElement>('[data-ficha]')?.dataset.ficha;
      if (ficha) fichas.add(ficha);
    }
    return fichas.size;
  });
  assert.ok(cruzadas >= 3, `solo se han cruzado ${cruzadas}`);
  await dejarPasar(mapa, 3 * MOVIMIENTO.espera);
  assert.ok((await mapa.pasadas()).length <= 2, `${await mapa.pasadas()}`);

  // Y con el ratón de verdad
  const antes = (await mapa.pasadas()).length, { x, y, width, height } = (await page.locator('#mapa').boundingBox())!;
  await page.mouse.move(x + 2, y + height / 2);
  await page.mouse.move(x + width - 2, y + height / 2, { steps: 12 });
  await dejarPasar(mapa, 3 * MOVIMIENTO.espera);
  assert.ok((await mapa.pasadas()).length - antes <= 2, `${await mapa.pasadas()}`);
});

probar('en una vista, los pasos se atenúan solo mientras se pasa por un nodo que enseña flechas', async mapa => {
  await mapa.vista(VISTA);
  const { visibles, pasos } = await mapa.estado();
  const tenues = () => mapa.page.locator(`#mapa path[marker-end][opacity="${OPACIDAD.pasos}"]`).count();
  const pieza = conRelaciones(visibles!)[0]!;
  assert.equal(await tenues(), 0);
  await pasarPor(mapa, figura(pieza), pieza);
  assert.ok(await tenues() >= pasos.length - 1);
  await mapa.apartar();
  assert.equal(await tenues(), 0);
  // Sin ninguna flecha que enseñar, se enciende igual y los pasos siguen como estaban
  await mapa.poner({ resaltado: { ids: [pieza], flechas: [{ de: [pieza], a: [pieza] }] } });
  assert.equal(await tenues(), 0);
});

probar('mientras se arrastra no se avisa, ni de lo que estaba pendiente ni si la app repinta; al soltar, de lo que queda debajo', async mapa => {
  const punto = await mapa.ir(figura(API));
  await mapa.apartar();
  const antes = (await mapa.pasadas()).length;
  // Dentro de la página y de una vez, para que el arrastre empiece antes de que acabe la espera
  await mapa.page.evaluate(([x, y]) => {
    Element.prototype.setPointerCapture = () => {}; // no admite punteros inventados
    const mandar = (tipo: string, lejos: number, buttons: number) => document.querySelector('#mapa > svg')!.dispatchEvent(
      new PointerEvent(tipo, { clientX: x + lejos, clientY: y + lejos, isPrimary: true, button: tipo === 'pointermove' ? -1 : 0, buttons }));
    mandar('pointermove', 0, 0);
    mandar('pointerdown', 0, 1);
    mandar('pointermove', 30, 1);
    Object.assign(window, { soltar: () => mandar('pointerup', 30, 0) });
  }, punto);
  await dejarPasar(mapa, 3 * MOVIMIENTO.espera);
  await mapa.poner({ apagados: ['back'] });
  await dejarPasar(mapa, 3 * MOVIMIENTO.espera);
  assert.equal((await mapa.pasadas()).length, antes);
  await mapa.page.evaluate('soltar()');
  await esperarA(mapa, API);
});

probar('si el mapa cambia bajo el ratón quieto, se avisa de lo que hay ahora', async mapa => {
  await pasarPor(mapa, figura(API), API);
  await mapa.poner({ visibles: arbol.piezas(TERRITORIO), encuadre: [TERRITORIO] });
  await mapa.page.waitForFunction(i => window.prueba.avisos.flatMap(a => a.accion === 'pasar' ? [a.id] : []).at(-1) !== i, API);
  const ahora = (await mapa.pasadas()).at(-1)!;
  assert.equal(await fichaDe(mapa), ahora);
});

probar('el fondo no es un nodo, y destruir con un aviso pendiente lo olvida', async mapa => {
  await mapa.ir(FONDO);
  await dejarPasar(mapa, 3 * MOVIMIENTO.espera);
  assert.deepEqual(await mapa.pasadas(), []);
  const punto = await mapa.ir(figura(API));
  await mapa.apartar();
  const antes = (await mapa.pasadas()).length;
  await mapa.page.evaluate(([clientX, clientY]) => {
    document.querySelector('#mapa > svg')!.dispatchEvent(new PointerEvent('pointermove', { clientX, clientY, isPrimary: true }));
    window.prueba.visualizador.destruir();
  }, punto);
  await dejarPasar(mapa, 3 * MOVIMIENTO.espera);
  assert.equal((await mapa.pasadas()).length, antes);
});
