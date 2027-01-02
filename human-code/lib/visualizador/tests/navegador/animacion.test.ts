/** El paso de un estado a otro en un navegador de verdad: que se vea, que no salte y que no estorbe. */
import assert from 'node:assert/strict';
import { MOVIMIENTO } from '../../ajustes.ts';
import type { EstadoMapa } from '../../index.ts';
import { figura, FONDO, probar, quieto, type Mapa } from './apoyo.ts';

type Par = [number, number];
/** Lo que hay pintado en un momento: la esquina cercana de cada figura y cuántas cosas que no son figuras. */
interface Foto { ms: number; animando: boolean; esquinas: Record<string, Par>; otras: number }
declare global { interface Window { fotos: Foto[]; animaciones: number; observador?: MutationObserver; hacerFoto(): Foto } }

const API = 'front/api', TERRITORIO = 'back/territorio';

/** Desde aquí, una foto cada vez que se repinta, sin perder ninguna. */
const grabar = ({ page }: Mapa): Promise<void> => page.evaluate(() => {
  const svg = document.querySelector<SVGElement>('#mapa > svg')!;
  window.fotos = [];
  window.animaciones = 0;
  window.hacerFoto = () => ({
    ms: performance.now(), animando: 'animando' in svg.dataset,
    esquinas: Object.fromEntries([...svg.querySelectorAll<SVGElement>('[data-id]')].map(g => [
      g.dataset.id!, [...g.querySelectorAll('polygon')].at(-1)!.getAttribute('points')!.split(' ')[2]!.split(',').map(Number) as [number, number],
    ])),
    otras: svg.querySelectorAll('text, path, rect, circle').length,
  });
  window.observador?.disconnect(); // se puede volver a empezar
  window.observador = new MutationObserver(cambios => {
    if (cambios.some(c => c.type === 'childList')) window.fotos.push(window.hacerFoto());
    // Solo cuenta cuando aparece
    window.animaciones += cambios.filter(c => c.type === 'attributes' && c.oldValue === null).length;
  });
  window.observador.observe(svg, { childList: true, attributes: true, attributeFilter: ['data-animando'], attributeOldValue: true });
});
const fotos = ({ page }: Mapa): Promise<Foto[]> => page.evaluate(() => window.fotos);
const intermedias = async (mapa: Mapa): Promise<Foto[]> => (await fotos(mapa)).filter(f => f.animando);
const lejos = (a: Par, b: Par): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Lanza un estado sin esperar a que acabe la animación. */
const lanzar = ({ page }: Mapa, campos: Partial<EstadoMapa>): Promise<void> => page.evaluate(c => window.prueba.poner(c), campos);
const conAbierta = async (mapa: Mapa, id: string): Promise<Partial<EstadoMapa>> => ({ abiertas: [...(await mapa.estado()).abiertas, id] });

probar('al abrir una carpeta hay fotogramas intermedios, solo con figuras, y acaba como si se hubiera abierto sin animar', async mapa => {
  await mapa.apartar();
  const antes = await mapa.page.evaluate(() => document.querySelectorAll('#mapa [data-id]').length);
  await grabar(mapa);
  await lanzar(mapa, await conAbierta(mapa, API));
  await mapa.parado();
  const todas = await fotos(mapa), medio = todas.filter(f => f.animando), final = todas.at(-1)!;
  assert.ok(medio.length >= 3, `solo ${medio.length} intermedios`);
  for (const f of medio) assert.equal(f.otras, 0);
  assert.ok(final.otras > 0 && !final.animando);
  assert.ok(Object.keys(final.esquinas).length > antes);
  assert.ok(final.ms - medio[0]!.ms >= MOVIMIENTO.ms - 50, `ha durado ${final.ms - medio[0]!.ms} ms`);
  // De verdad por el medio: ni donde estaba ni donde acaba
  const [primera] = medio, a = primera!.esquinas[TERRITORIO]!, b = final.esquinas[TERRITORIO]!;
  assert.ok(medio.some(f => lejos(f.esquinas[TERRITORIO]!, a) > 1 && lejos(f.esquinas[TERRITORIO]!, b) > 1));

  const animado = await mapa.dibujo();
  await recienAbierta(mapa, await mapa.estado());
  assert.equal(await mapa.dibujo(), animado);
});

/** Recarga la página de forma que lo primero que pinta es ya ese estado. */
async function recienAbierta({ page }: Mapa, estado: EstadoMapa): Promise<void> {
  await page.addInitScript(e => {
    let prueba: Window['prueba'];
    Object.defineProperty(window, 'prueba', { get: () => prueba, set: p => { prueba = p; prueba.estado = e; } });
  }, estado);
  await page.reload();
}

/** Corre en la página: espera a que la animación vaya por la mitad. Falla si no la hay. */
const A_MEDIAS = `new Promise((listo, mal) => {
  const empieza = performance.now(), mirar = () => {
    if (!document.querySelector('[data-animando]')) return mal(new Error('No se está animando'));
    performance.now() - empieza > ${MOVIMIENTO.ms * 0.4} ? listo() : requestAnimationFrame(mirar);
  };
  mirar();
})`;

/** Lanza un estado y, a mitad de la animación, hace eso. Devuelve cómo estaba el mapa justo antes y justo después. */
async function aMedias(mapa: Mapa, campos: Partial<EstadoMapa>, hacer: string): Promise<{ antes: Foto; despues: Foto }> {
  return mapa.page.evaluate(`(async () => {
    window.prueba.poner(${JSON.stringify(campos)});
    await ${A_MEDIAS};
    const antes = window.hacerFoto();
    ${hacer};
    return { antes, despues: window.hacerFoto() };
  })()`);
}

probar('un cambio a mitad de la animación parte de lo que se ve, sin salto', async mapa => {
  const inicial = await mapa.estado();
  await grabar(mapa);
  const { antes, despues } = await aMedias(mapa, { ...await conAbierta(mapa, API), encuadre: ['front'] },
    `window.prueba.poner(${JSON.stringify({ abiertas: inicial.abiertas, encuadre: ['back'] })})`);
  await mapa.parado();
  const todas = await fotos(mapa), final = todas.at(-1)!, ids = Object.keys(final.esquinas);
  assert.ok(ids.some(id => lejos(antes.esquinas[id]!, final.esquinas[id]!) > 100), 'el segundo cambio no mueve casi nada');
  assert.ok(despues.animando);
  for (const id of ids) assert.ok(lejos(antes.esquinas[id]!, despues.esquinas[id]!) < 0.3, `${id} salta al cambiar`);
  // Ni después: entre dos fotogramas no se avanza más de lo que toca en ese tiempo
  const siguientes = todas.filter(f => f.ms > despues.ms);
  assert.ok(siguientes.length >= 3);
  let previa = despues;
  for (const f of siguientes) {
    for (const id of ids) {
      const maximo = 2.5 * lejos(despues.esquinas[id]!, final.esquinas[id]!) * (f.ms - previa.ms + 20) / MOVIMIENTO.ms + 1;
      assert.ok(lejos(previa.esquinas[id]!, f.esquinas[id]!) <= maximo, `${id} salta a los ${f.ms - despues.ms} ms`);
    }
    previa = f;
  }
});

probar('con prefers-reduced-motion no hay ningún fotograma intermedio', async mapa => {
  await grabar(mapa);
  const abierta = await conAbierta(mapa, API);
  const alMomento = await mapa.page.evaluate(c => {
    window.prueba.poner(c);
    return [document.querySelectorAll('[data-animando]').length, document.querySelectorAll('[data-id^="front/api/"]').length];
  }, abierta);
  assert.equal(alMomento[0], 0);
  assert.ok(alMomento[1]! > 0);
  await lanzar(mapa, { encuadre: ['back'] });
  assert.equal((await fotos(mapa)).length, 2);
  assert.equal(await mapa.page.evaluate(() => window.animaciones), 0);
}, { reducedMotion: 'reduce' });

probar('solo se anima lo que mueve algo: ni la primera pintada, ni el ratón, ni la versión, ni el tamaño de la ventana', async mapa => {
  const { page } = mapa;
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-animando]').length), 0);
  await grabar(mapa);
  const { abiertas } = await mapa.estado();
  await mapa.ir(figura(API));
  await page.waitForFunction(() => window.prueba.estado.resaltado !== null);
  await mapa.apartar();
  await lanzar(mapa, { version: 'antes' });
  await lanzar(mapa, { version: 'ahora', seleccionado: API, flechas: [{ de: null, a: null }], apagados: ['back'] });
  // Otra lista, pero con lo mismo dentro; y todas las piezas, que es como `null`
  await lanzar(mapa, { abiertas: [...abiertas].reverse(), visibles: null });
  await page.evaluate(() => window.prueba.visualizador.encuadrar());
  const antes = (await fotos(mapa)).length;
  await page.setViewportSize({ width: 800, height: 600 });
  await page.waitForFunction(n => window.fotos.length > n, antes);
  assert.equal(await page.evaluate(() => window.animaciones), 0);
  assert.deepEqual(await intermedias(mapa), []);
});

probar('`mostrar` y `encuadrar()` seguidos son una sola animación, y encuadrar() solo también se anima', async mapa => {
  const { page } = mapa, alAbrir = await quieto(mapa);
  const mover = async (): Promise<void> => {
    await mapa.ir(FONDO);
    await page.mouse.down();
    await page.mouse.move(700, 300, { steps: 4 });
    await page.mouse.up();
    await mapa.apartar();
    assert.notDeepEqual(await quieto(mapa), alAbrir);
  };
  await mover();
  await grabar(mapa);
  await page.evaluate(() => window.prueba.visualizador.encuadrar());
  await mapa.parado();
  assert.ok((await intermedias(mapa)).length >= 3);
  assert.deepEqual(await quieto(mapa), alAbrir);

  await mover();
  await grabar(mapa);
  await page.evaluate(c => { window.prueba.poner(c); window.prueba.visualizador.encuadrar(); }, await conAbierta(mapa, API));
  await mapa.parado();
  const todas = await fotos(mapa), final = todas.at(-1)!, a = todas[0]!.esquinas[TERRITORIO]!;
  assert.equal(await page.evaluate(() => window.animaciones), 1);
  // Va derecho: nunca se aleja de donde acaba
  const camino = todas.map(f => lejos(f.esquinas[TERRITORIO]!, final.esquinas[TERRITORIO]!));
  assert.ok(lejos(a, final.esquinas[TERRITORIO]!) > 20);
  camino.slice(1).forEach((d, k) => assert.ok(d <= camino[k]! + 0.3, `${camino.map(Math.round)}`));
});

/** Corre en la página. Como el ratón, pero de una vez, para que dé tiempo antes de que acabe la animación. */
const RATON = `Element.prototype.setPointerCapture = () => {}; // no admite punteros inventados
  const mandar = (tipo, x, y, buttons) => document.querySelector('#mapa > svg').dispatchEvent(
    new PointerEvent(tipo, { clientX: x, clientY: y, isPrimary: true, button: tipo === 'pointermove' ? -1 : 0, buttons }));`;

probar('pulsar durante la animación avisa de lo que hay debajo en ese momento', async mapa => {
  await mapa.noResponder();
  const abierta = { ...await mapa.estado(), ...await conAbierta(mapa, API) };
  await grabar(mapa);
  const { debajo, animando } = await mapa.page.evaluate(`(async () => {
    window.prueba.visualizador.mostrar(${JSON.stringify(abierta)});
    await ${A_MEDIAS};
    ${RATON}
    const { left, top } = document.querySelector('#mapa > svg').getBoundingClientRect(), [x, y] = window.hacerFoto().esquinas['${TERRITORIO}'];
    const punto = [left + x, top + y - 4], debajo = document.elementFromPoint(...punto).closest('[data-id]').dataset.id;
    mandar('pointerdown', ...punto, 1);
    mandar('pointerup', ...punto, 0);
    return { debajo, animando: window.hacerFoto().animando };
  })()`) as { debajo: string; animando: boolean };
  assert.ok(animando);
  assert.equal(debajo, TERRITORIO);
  assert.deepEqual(await mapa.avisos(), [{ accion: 'pulsar', id: TERRITORIO }]);
});

probar('arrastrar durante la animación lleva el mapa sin salto, y acaba corrido lo mismo', async mapa => {
  const inicial = await mapa.estado(), abierta = await conAbierta(mapa, API);
  await grabar(mapa);
  await lanzar(mapa, abierta);
  await mapa.parado();
  const sinArrastrar = (await fotos(mapa)).at(-1)!;
  await mapa.poner({ abiertas: inicial.abiertas });
  const { antes, despues } = await aMedias(mapa, abierta, `${RATON}
    mandar('pointerdown', 400, 400, 1);
    mandar('pointermove', 460, 430, 1);
    mandar('pointerup', 460, 430, 0)`);
  await mapa.parado();
  const final = (await fotos(mapa)).at(-1)!;
  assert.ok(despues.animando);
  for (const id of Object.keys(final.esquinas)) {
    const [x, y] = sinArrastrar.esquinas[id]!;
    assert.ok(lejos(final.esquinas[id]!, [x + 60, y + 30]) < 0.3, id);
  }
  // Lo que tarda el propio arrastre también cuenta: por eso el margen
  const [x, y] = antes.esquinas[TERRITORIO]!;
  assert.ok(lejos(despues.esquinas[TERRITORIO]!, [x + 60, y + 30]) < 30);
});

probar('al acabar se mira qué ha quedado bajo el ratón, y no antes', async mapa => {
  const punto = await mapa.ir(figura(API));
  await mapa.page.waitForFunction(() => window.prueba.estado.resaltado !== null);
  const antes = (await mapa.pasadas()).length;
  // Nada más empezar el ratón se va a otro sitio y vuelve: daría tiempo a avisar antes de que acabe
  await mapa.page.evaluate(`(() => {
    ${RATON}
    const { poner } = window.prueba;
    window.avisadoAMedias = false;
    window.prueba.poner = campos => { window.avisadoAMedias ||= !!document.querySelector('[data-animando]'); poner(campos); };
    poner({ encuadre: ['${TERRITORIO}'] });
    const { left, top } = document.querySelector('#mapa > svg').getBoundingClientRect();
    mandar('pointermove', left + 1, top + 1, 0);
    setTimeout(() => mandar('pointermove', ${punto}, 0), ${1.5 * MOVIMIENTO.espera});
  })()`);
  await mapa.page.waitForFunction(n => window.prueba.avisos.filter(a => a.accion === 'pasar').length > n, antes);
  const debajo = await mapa.page.evaluate(([x, y]) => document.elementsFromPoint(x, y)
    .map(e => e.closest<SVGElement>('[data-id], [data-rotulo], [data-carpeta]')?.dataset).map(d => d?.id ?? d?.rotulo ?? d?.carpeta).find(Boolean) ?? null, punto);
  assert.equal((await mapa.pasadas()).at(-1), debajo);
  assert.equal(await mapa.page.evaluate('window.avisadoAMedias'), false);
});

probar('destruir a mitad no deja nada en marcha', async mapa => {
  const abierta = await conAbierta(mapa, API);
  const pendientes = await mapa.page.evaluate(`(async () => {
    const svg = document.querySelector('#mapa > svg'), avisos = window.prueba.avisos.length;
    window.prueba.poner(${JSON.stringify(abierta)});
    await ${A_MEDIAS};
    window.prueba.visualizador.destruir();
    const dibujo = svg.innerHTML, pedir = window.requestAnimationFrame;
    let pedidos = 0;
    window.requestAnimationFrame = f => { pedidos++; return pedir(f); };
    await new Promise(listo => setTimeout(listo, ${2 * MOVIMIENTO.ms}));
    return { pedidos, cambia: svg.innerHTML !== dibujo, avisos: window.prueba.avisos.length - avisos };
  })()`);
  assert.deepEqual(pendientes, { pedidos: 0, cambia: false, avisos: 0 });
  assert.equal(await mapa.dibujo(), '');
});
