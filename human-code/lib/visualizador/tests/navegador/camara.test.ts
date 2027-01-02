/** La cámara en un navegador de verdad: arrastrar, acercar y cuándo se queda quieta. */
import assert from 'node:assert/strict';
import { MOVIMIENTO } from '../../ajustes.ts';
import type { EstadoMapa } from '../../index.ts';
import { boton, figura, FONDO, probar, type Mapa } from './apoyo.ts';

type Par = [number, number];
const API = 'front/api';

/** La cara de arriba de cada figura, en píxeles de la ventana: las esquinas del fondo, la derecha, la cercana y la izquierda. */
const caras = ({ page }: Mapa): Promise<Record<string, [Par, Par, Par, Par]>> => page.evaluate(() => {
  const { left, top } = document.querySelector('#mapa > svg')!.getBoundingClientRect();
  return Object.fromEntries([...document.querySelectorAll<SVGElement>('#mapa [data-id]')].map(g => [
    g.dataset.id!,
    // La de arriba es la última que se pinta
    [...g.querySelectorAll('polygon')].at(-1)!.getAttribute('points')!.split(' ').map(p => {
      const [x, y] = p.split(',').map(Number) as Par;
      return [x + left, y + top];
    }) as [Par, Par, Par, Par],
  ]));
});
const esquinas = async (mapa: Mapa): Promise<Record<string, Par>> =>
  Object.fromEntries(Object.entries(await caras(mapa)).map(([id, [, , cercana]]) => [id, cercana]));
const anchoDe = async (mapa: Mapa, id: string): Promise<number> => {
  const [, derecha, , izquierda] = (await caras(mapa))[id]!;
  return derecha[0] - izquierda[0];
};

/** Del ancla de cada rótulo no se sabe nada desde fuera: se mira dónde está respecto a su figura. */
async function separacion(mapa: Mapa): Promise<Record<string, string>> {
  const figuras = await esquinas(mapa);
  const rotulos = await mapa.page.evaluate(() => [...document.querySelectorAll<SVGElement>('[data-rotulo]')].map(g => {
    const { x, y } = g.querySelector('rect')!.getBoundingClientRect();
    return [g.dataset.rotulo!, x, y] as const;
  }));
  return Object.fromEntries(rotulos.map(([id, x, y]) => [id, [x - figuras[id]![0], y - figuras[id]![1]].map(Math.round).join()]));
}
const cerca = (a: Par, b: Par, menosDe: number, que = ''): void =>
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < menosDe, `${que}: está en ${a} y tenía que estar en ${b}`);

/** Aprieta donde se ve eso y lleva el ratón hasta allí, sin soltar. */
async function arrastrar(mapa: Mapa, selector: string, dx: number, dy: number): Promise<void> {
  const [x, y] = await mapa.ir(selector);
  await mapa.page.mouse.down();
  await mapa.page.mouse.move(x + dx, y + dy, { steps: 8 });
}
async function girar(mapa: Mapa, cuanto: number): Promise<void> {
  // No vale comparar todo el dibujo: cambia también con lo que hay bajo el ratón
  const figuras = () => [...document.querySelectorAll('#mapa [data-id] polygon')].map(p => p.getAttribute('points')).join();
  const antes = await mapa.page.evaluate(figuras);
  await mapa.page.mouse.wheel(0, cuanto);
  await mapa.page.waitForFunction(`(${figuras})() !== ${JSON.stringify(antes)}`);
}

probar('arrastrar lleva el mapa con el ratón, desde una pieza o desde el fondo, y no avisa', async mapa => {
  for (const selector of [figura(API), FONDO]) {
    const antes = await esquinas(mapa);
    await arrastrar(mapa, selector, 100, -40);
    await mapa.page.mouse.up();
    const ahora = await esquinas(mapa);
    for (const [id, [x, y]] of Object.entries(antes)) cerca(ahora[id]!, [x + 100, y - 40], 0.3, id);
    // Ya sin apretar, el ratón no se lleva nada
    await mapa.page.mouse.move(300, 300);
    assert.deepEqual(await esquinas(mapa), ahora);
  }
  assert.deepEqual(await mapa.avisos(), []);
});

probar('por debajo del mínimo no es arrastrar: no mueve nada y es una pulsación', async mapa => {
  const antes = await esquinas(mapa);
  await mapa.noResponder();
  await arrastrar(mapa, figura(API), MOVIMIENTO.arrastre - 1, 0);
  await mapa.page.mouse.up();
  assert.deepEqual(await esquinas(mapa), antes);
  assert.deepEqual(await mapa.avisos(), [{ accion: 'pulsar', id: API }]);
});

probar('soltar el botón principal con otro apretado también acaba el arrastre', async mapa => {
  const { mouse } = mapa.page;
  await arrastrar(mapa, FONDO, 60, 0);
  await mouse.down({ button: 'right' });
  await mouse.up();
  const antes = await esquinas(mapa);
  await mouse.move(300, 300);
  await mouse.up({ button: 'right' });
  assert.deepEqual(await esquinas(mapa), antes);
  assert.deepEqual(await mapa.avisos(), []);
});

probar('al arrastrar, los rótulos van con su pieza, y se recolocan al soltar', async mapa => {
  const antes = await separacion(mapa);
  assert.ok(Object.keys(antes).length > 5);
  // Hasta que parte del mapa se sale por la izquierda
  await arrastrar(mapa, FONDO, -450, 0);
  const durante = await separacion(mapa);
  assert.deepEqual(Object.keys(durante), Object.keys(antes));
  for (const [id, lejos] of Object.entries(durante)) {
    const [a, b] = [lejos, antes[id]!].map(t => t.split(',').map(Number) as Par) as [Par, Par];
    cerca(a, b, 2, id);
  }
  await mapa.page.mouse.up();
  assert.notDeepEqual(await separacion(mapa), durante);
});

probar('la rueda acerca y aleja con el punto bajo el cursor quieto, y la página no se desplaza', async mapa => {
  const { page } = mapa;
  await page.evaluate(() => { document.documentElement.style.paddingBottom = '3000px'; });
  const raton: Par = [420, 380];
  await page.mouse.move(...raton);
  for (const giro of [-300, 500]) {
    const antes = await esquinas(mapa);
    await girar(mapa, giro);
    const ahora = await esquinas(mapa), veces = Math.exp(-giro * MOVIMIENTO.rueda);
    for (const [id, [x, y]] of Object.entries(antes)) {
      cerca(ahora[id]!, [raton[0] + (x - raton[0]) * veces, raton[1] + (y - raton[1]) * veces], 0.5, id);
    }
  }
  await page.evaluate(() => new Promise(listo => setTimeout(listo, 200))); // lo que tardaría en verse un desplazamiento
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  assert.deepEqual(await mapa.avisos(), []);
});

probar('con la cámara movida, abrir y cerrar una carpeta deja su esquina en el mismo sitio, a la misma escala', async mapa => {
  await arrastrar(mapa, FONDO, 70, 30);
  await mapa.page.mouse.up();
  await mapa.ir(figura(API));
  await girar(mapa, -200);
  const antes = await esquinas(mapa), lado = await anchoDe(mapa, 'back/territorio');
  for (const accion of ['abrir', 'cerrar', 'abrir']) {
    await mapa.pulsar(boton(accion, API));
    cerca((await esquinas(mapa))[API]!, antes[API]!, 1, accion);
    assert.ok(Math.abs(await anchoDe(mapa, 'back/territorio') - lado) < 0.3, accion);
  }
});

probar('si lo último que se pulsó ya no está, la cámara no se toca', async mapa => {
  await arrastrar(mapa, FONDO, 70, 30);
  await mapa.page.mouse.up();
  await mapa.pulsar(boton('abrir', API));
  // La esquina derecha de la primera raíz es el origen del suelo: abierta o cerrada, solo la mueve la cámara
  const { abiertas } = await mapa.estado(), derecha = async () => (await caras(mapa)).front![1], antes = await derecha();
  await mapa.poner({ abiertas: abiertas.filter(id => !id.startsWith('front')) });
  assert.ok(!(API in await esquinas(mapa)));
  cerca(await derecha(), antes, 0.3);
});

probar('sin mover la cámara, abrir una carpeta vuelve a encajar', async mapa => {
  const antes = await anchoDe(mapa, 'back/territorio');
  await mapa.pulsar(boton('abrir', API));
  assert.ok(Math.abs(await anchoDe(mapa, 'back/territorio') - antes) > 1);
});

probar('encuadrar() y cambiar de encuadre olvidan lo que movió la persona', async mapa => {
  const alAbrir = await mapa.dibujo();
  const mover = async (): Promise<void> => {
    await arrastrar(mapa, FONDO, 120, 60);
    await mapa.page.mouse.up();
    await girar(mapa, -200);
    assert.notEqual(await mapa.dibujo(), alAbrir);
  };
  await mover();
  await mapa.poner({}); // el mismo estado no la devuelve
  assert.notEqual(await mapa.dibujo(), alAbrir);
  await mapa.page.evaluate(() => window.prueba.visualizador.encuadrar());
  await mapa.parado();
  await mapa.apartar();
  assert.equal(await mapa.dibujo(), alAbrir);

  await mapa.poner({ encuadre: ['back'] });
  const enBack = await mapa.dibujo();
  await mover();
  await mapa.poner({ encuadre: 'todo' });
  await mapa.apartar();
  assert.equal(await mapa.dibujo(), alAbrir);
  await mapa.poner({ encuadre: ['back'] });
  assert.equal(await mapa.dibujo(), enBack);
});

probar('cambiar de versión no mueve nada, ni con la cámara movida', async mapa => {
  const comprobar = async (): Promise<void> => {
    const ahora = await esquinas(mapa);
    await mapa.poner({ version: 'antes' });
    const antes = await esquinas(mapa), comunes = Object.keys(antes).filter(id => id in ahora);
    assert.ok(comunes.length > 3);
    for (const id of comunes) assert.deepEqual(antes[id], ahora[id], id);
    await mapa.poner({ version: 'ahora' });
    assert.deepEqual(await esquinas(mapa), ahora);
  };
  await comprobar();
  await mapa.pulsar(figura(API));
  await arrastrar(mapa, FONDO, 90, 50);
  await mapa.page.mouse.up();
  await girar(mapa, -150);
  await comprobar();
});

// --- El mapa compacto: de al lado del código, y de vuelta ---

const GRANDE = [736, 532], PEQUENO = [435, 301], MUNICIPIO = 'front/api/municipio';

/** Cambia a la vez el estado y el tamaño del mapa, en el orden que se diga, y espera al aviso de tamaño. Devuelve cuántas animaciones ha habido. */
async function cambiar(mapa: Mapa, [ancho, alto]: number[], campos: Partial<EstadoMapa>, antesElTamano = true): Promise<number> {
  return mapa.page.evaluate(async ({ ancho, alto, campos, antesElTamano }) => {
    const svg = document.querySelector('#mapa > svg')!, fotograma = () => new Promise(requestAnimationFrame);
    let animaciones = 0;
    const observador = new MutationObserver(cambios => { animaciones += cambios.filter(c => c.oldValue === null).length; });
    observador.observe(svg, { attributes: true, attributeFilter: ['data-animando'], attributeOldValue: true });
    const medir = () => { document.getElementById('mapa')!.style.cssText = `flex: none; width: ${ancho}px; height: ${alto}px`; };
    if (antesElTamano) medir();
    window.prueba.poner(campos);
    if (!antesElTamano) medir();
    // El aviso de tamaño llega en el fotograma siguiente
    await fotograma();
    await fotograma();
    while (svg.hasAttribute('data-animando')) await fotograma();
    observador.disconnect();
    return animaciones;
  }, { ancho: ancho!, alto: alto!, campos, antesElTamano });
}
const entrar = (mapa: Mapa, campos: Partial<EstadoMapa> = {}, antesElTamano = true) => cambiar(mapa, PEQUENO, { compacto: true, ...campos }, antesElTamano);
const salir = (mapa: Mapa, campos: Partial<EstadoMapa> = {}, antesElTamano = true) => cambiar(mapa, GRANDE, { compacto: false, ...campos }, antesElTamano);

/** El mapa grande, arrastrado y acercado. */
async function movido(mapa: Mapa): Promise<Record<string, Par>> {
  await cambiar(mapa, GRANDE, {});
  await arrastrar(mapa, FONDO, 80, -30);
  await mapa.page.mouse.up();
  await girar(mapa, -200);
  return esquinas(mapa);
}
/** Donde quedan las figuras si se encaja. */
async function encajado(mapa: Mapa): Promise<Record<string, Par>> {
  await mapa.page.evaluate(() => window.prueba.visualizador.encuadrar());
  await mapa.parado();
  return esquinas(mapa);
}

for (const antesElTamano of [true, false]) {
  const cuando = antesElTamano ? 'con el tamaño ya cambiado' : 'con el tamaño cambiado después de `mostrar`';

  probar(`entrar en compacto y salir devuelve la cámara de la persona, con una sola animación cada vez, ${cuando}`, async mapa => {
    const antes = await movido(mapa), { encuadre } = await mapa.estado();
    assert.equal(await entrar(mapa, {}, antesElTamano), 1);
    const dentro = await esquinas(mapa);
    assert.notDeepEqual(dentro, antes);
    assert.deepEqual(await encajado(mapa), dentro, 'dentro tiene que estar encajado');

    // encuadrar() olvida la guardada: se empieza otra vez
    await salir(mapa, {}, antesElTamano);
    const alSalir = await esquinas(mapa);
    assert.deepEqual(await encajado(mapa), alSalir);
    const otra = await movido(mapa);
    assert.equal(await entrar(mapa, { encuadre: [API] }, antesElTamano), 1);
    await mapa.poner({ encuadre: ['back'] });
    assert.equal(await salir(mapa, { encuadre }, antesElTamano), 1);
    assert.deepEqual(await esquinas(mapa), otra);
    // Y sigue siendo la de la persona
    await mapa.poner({});
    assert.deepEqual(await esquinas(mapa), otra);
  });

  probar(`si al salir de compacto el mapa no es el de antes, o nadie había movido la cámara, encaja, ${cuando}`, async mapa => {
    await cambiar(mapa, GRANDE, {});
    const alAbrir = await esquinas(mapa), { abiertas } = await mapa.estado();
    await entrar(mapa, {}, antesElTamano);
    // Lo que se mueva dentro no sale de ahí
    await arrastrar(mapa, FONDO, 40, 20);
    await mapa.page.mouse.up();
    await salir(mapa, {}, antesElTamano);
    assert.deepEqual(await esquinas(mapa), alAbrir);
    // Y sigue sin ser de nadie: al abrir algo, encaja
    await mapa.poner({ abiertas: [...abiertas, API] });
    const conApi = await esquinas(mapa);
    assert.deepEqual(await encajado(mapa), conApi);
    await mapa.poner({ abiertas });

    await movido(mapa);
    await entrar(mapa, {}, antesElTamano);
    await mapa.poner({ abiertas: [...abiertas, API] });
    await salir(mapa, {}, antesElTamano);
    const fuera = await esquinas(mapa);
    assert.deepEqual(await encajado(mapa), fuera);

    await mapa.poner({ abiertas });
    await movido(mapa);
    await entrar(mapa, {}, antesElTamano);
    await salir(mapa, { encuadre: ['back'] }, antesElTamano);
    const enBack = await esquinas(mapa);
    assert.deepEqual(await encajado(mapa), enBack);

    // Abrir y volver a cerrar deja el mapa como estaba, aunque se cierre al salir lo último que se pulsó
    await mapa.poner({ encuadre: 'todo' });
    const deNuevo = await movido(mapa);
    await entrar(mapa, {}, antesElTamano);
    await mapa.pulsar(figura(API));
    assert.ok((await mapa.estado()).abiertas.includes(API));
    await salir(mapa, { abiertas }, antesElTamano);
    assert.deepEqual(await esquinas(mapa), deNuevo);
  });
}

probar('en compacto hay como mucho dos rótulos y ningún botón, sale la ficha y se puede pulsar', async mapa => {
  const cuantos = (selector: string) => mapa.page.evaluate(s => document.querySelectorAll(`#mapa ${s}`).length, selector);
  await mapa.vista('listado-por-paginas');
  assert.ok(await cuantos('[data-rotulo]') > 2 && await cuantos('[data-accion]') > 0);
  await entrar(mapa, { seleccionado: MUNICIPIO, pasoActual: 3, encuadre: ['back/territorio/controller'] });
  assert.equal(await cuantos('[data-rotulo]'), 2);
  await mapa.noResponder();
  await mapa.pulsar(figura('back/territorio/controller'));
  assert.deepEqual([await cuantos('[data-ficha]'), await cuantos('[data-accion]')], [1, 0]);
  assert.deepEqual(await mapa.avisos(), [{ accion: 'pulsar', id: 'back/territorio/controller' }]);
});
