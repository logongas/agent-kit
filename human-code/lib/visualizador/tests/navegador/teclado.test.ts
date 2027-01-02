/** Recorrer el mapa con el teclado en un navegador de verdad. */
import assert from 'node:assert/strict';
import { MOVIMIENTO } from '../../ajustes.ts';
import type { EstadoMapa } from '../../index.ts';
import { arbol } from '../apoyo.ts';
import { boton, figura, FONDO, probar, quieto, type Mapa } from './apoyo.ts';

declare global { interface Window { teclas: string[] } }

const API = 'front/api', FLECHAS = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];

const pulsarTecla = async (mapa: Mapa, tecla: string): Promise<void> => { await mapa.page.keyboard.press(tecla); await mapa.parado(); };
/** El nodo del contorno, comprobando que es también el que se anuncia. `null` si no hay ninguno. */
async function foco({ page }: Mapa): Promise<string | null> {
  const { contorno, anunciado } = await page.evaluate(() => {
    const activa = document.querySelector('#mapa > svg')!.getAttribute('aria-activedescendant');
    return {
      contorno: document.querySelector<SVGElement>('[data-foco]')?.dataset.foco ?? null,
      anunciado: activa === null ? null : document.getElementById(activa)?.dataset.id ?? 'no existe',
    };
  });
  assert.equal(contorno, anunciado);
  return contorno;
}
const enElMapa = ({ page }: Mapa): Promise<boolean> => page.evaluate(() => document.activeElement === document.querySelector('#mapa > svg'));
/** Entra en el mapa con Tab desde el último control de la página. */
const entrar = async (mapa: Mapa): Promise<void> => { await mapa.page.focus('#encuadrar'); await pulsarTecla(mapa, 'Tab'); };
/** Deja el foco en ese nodo: pulsar con el ratón lo olvida y, sin foco previo, la primera flecha va al seleccionado. */
async function enfocar(mapa: Mapa, id: string, campos: Partial<EstadoMapa> = {}): Promise<void> {
  await mapa.pulsar(FONDO);
  await mapa.poner({ ...campos, seleccionado: id });
  await entrar(mapa);
  await pulsarTecla(mapa, 'ArrowRight');
  assert.equal(await foco(mapa), id);
}
const esperarA = ({ page }: Mapa, id: string | null): Promise<unknown> =>
  page.waitForFunction(i => window.prueba.avisos.flatMap(a => a.accion === 'pasar' ? [a.id] : []).at(-1) === i, id);

probar('un Tab entra en el mapa y otro sale', async mapa => {
  await entrar(mapa);
  assert.ok(await enElMapa(mapa));
  assert.equal(await foco(mapa), null);
  await pulsarTecla(mapa, 'ArrowRight');
  assert.equal(await foco(mapa), 'front');
  await esperarA(mapa, 'front');
  await pulsarTecla(mapa, 'Tab');
  assert.ok(!await enElMapa(mapa));
  // Fuera no se ve, pero al volver se sigue donde estaba
  await esperarA(mapa, null);
  assert.equal(await mapa.page.locator('[data-foco], [data-ficha]').count(), 0);
  await pulsarTecla(mapa, 'Shift+Tab');
  assert.equal(await foco(mapa), 'front');

  const papeles = await mapa.page.evaluate(() => {
    const svg = document.querySelector('#mapa > svg')!;
    return [svg.getAttribute('role'), svg.getAttribute('tabindex'), !!svg.getAttribute('aria-label'), svg.querySelectorAll('[tabindex]').length];
  });
  assert.deepEqual(papeles, ['application', '0', true, 0]);
});

probar('las flechas llevan el foco a todas las figuras, con su ficha y su aviso, y sin mover nada', async mapa => {
  const sitios = async () => (await quieto(mapa)).figuras.map(([id, ...caras]) => [id, caras.slice(-3)]);
  const antes = await sitios(), ids = antes.map(([id]) => id as string), alcanzadas = new Set<string>();
  for (const id of ids) for (const flecha of FLECHAS) {
    await enfocar(mapa, id);
    await pulsarTecla(mapa, flecha);
    const ahora = (await foco(mapa))!;
    if (ahora !== id) alcanzadas.add(ahora);
    assert.equal(await mapa.page.locator('[data-ficha]').getAttribute('data-ficha'), ahora);
    if (arbol.esCarpeta(ahora)) assert.equal(await mapa.page.locator(boton('centrar', ahora)).count(), 1);
  }
  assert.deepEqual([...alcanzadas].sort(), ids.sort());
  assert.deepEqual(await sitios(), antes);
  const ultimo = await foco(mapa);
  await esperarA(mapa, ultimo);
  assert.deepEqual((await mapa.estado()).resaltado?.ids, [ultimo]);
});

/** Desde aquí, apunta las teclas que llegan a `document`. */
const escuchar = ({ page }: Mapa): Promise<void> => page.evaluate(() => {
  window.teclas = [];
  document.addEventListener('keydown', ev => window.teclas.push(ev.key));
});
const teclas = ({ page }: Mapa): Promise<string[]> => page.evaluate(() => window.teclas);

probar('cada tecla da su aviso: en una carpeta, todas; en una pieza no hay nada que abrir ni centrar, y (−) cierra su carpeta', async mapa => {
  const { page } = mapa, pieza = 'front/api/sesion', abiertas = ['back', 'front', API];
  // La página apunta los avisos pero no hace nada, para que el estado no cambie entre tecla y tecla
  const avisosEn = async (id: string) => {
    await enfocar(mapa, id, { abiertas, encuadre: 'todo' });
    const poner = await page.evaluateHandle(() => window.prueba.poner), antes = (await mapa.avisos()).length;
    await mapa.noResponder();
    for (const tecla of ['Enter', '+', '-', 'c', 'Delete']) await pulsarTecla(mapa, tecla);
    await page.evaluate(p => { window.prueba.poner = p; }, poner);
    return (await mapa.avisos()).slice(antes);
  };
  assert.deepEqual(await avisosEn(API), (['pulsar', 'cerrar', 'centrar', 'esconder'] as const).map(accion => ({ accion, id: API })));
  assert.deepEqual(await avisosEn('front/util'), [
    { accion: 'pulsar', id: 'front/util' }, { accion: 'abrir', id: 'front/util' }, { accion: 'cerrar', id: 'front' },
    { accion: 'centrar', id: 'front/util' }, { accion: 'esconder', id: 'front/util' },
  ]);
  assert.deepEqual(await avisosEn(pieza), [{ accion: 'pulsar', id: pieza }, { accion: 'cerrar', id: API }, { accion: 'esconder', id: pieza }]);
});

probar('las teclas del mapa no llegan a la página; Escape, las demás y las que van con Ctrl, Alt o Meta, sí, y no hacen nada', async mapa => {
  await enfocar(mapa, API);
  await escuchar(mapa);
  const antes = (await mapa.avisos()).length;
  const conOtra = ['Control', 'Alt', 'Meta'].map(otra => `${otra}+ArrowUp`);
  for (const tecla of ['Escape', 'x', '/', ...conOtra, 'Control+c', 'Alt+Delete']) await pulsarTecla(mapa, tecla);
  const llegan = await teclas(mapa);
  assert.deepEqual(llegan, ['Escape', 'x', '/', 'Control', 'ArrowUp', 'Alt', 'ArrowUp', 'Meta', 'ArrowUp', 'Control', 'c', 'Alt', 'Delete']);
  assert.equal(await foco(mapa), API);
  assert.equal((await mapa.avisos()).length, antes);
  for (const tecla of [...FLECHAS, 'Enter', '+', '-', 'c', 'Delete']) await pulsarTecla(mapa, tecla);
  assert.deepEqual(await teclas(mapa), llegan);
  // Ni hacen lo suyo en el navegador, como desplazar la página
  const anuladas = await mapa.page.evaluate(() => ['ArrowDown', 'Escape'].map(key => {
    const ev = new KeyboardEvent('keydown', { key, cancelable: true });
    document.querySelector('#mapa > svg')!.dispatchEvent(ev);
    return ev.defaultPrevented;
  }));
  assert.deepEqual(anuladas, [true, false]);
});

probar('al cerrar la carpeta en la que está, el foco pasa a ella; y una pieza que se esconde se lo da a la suya', async mapa => {
  const abiertas = ['back', 'front', API];
  await enfocar(mapa, 'front/api/sesion', { abiertas });
  await pulsarTecla(mapa, '-');
  assert.deepEqual((await mapa.estado()).abiertas, ['back', 'front']);
  assert.equal(await foco(mapa), API);
  await esperarA(mapa, API);
  // Y no vuelve a la pieza al abrirla otra vez
  await pulsarTecla(mapa, '+');
  assert.equal(await foco(mapa), API);

  await enfocar(mapa, 'front/api/sesion', { abiertas });
  await pulsarTecla(mapa, 'Delete');
  assert.equal(await foco(mapa), API);
  // Con una tecla apretada no se va escondiendo una cosa tras otra
  const antes = (await mapa.avisos()).length;
  await mapa.page.keyboard.down('Delete');
  await mapa.page.keyboard.down('Delete');
  await mapa.page.keyboard.up('Delete');
  assert.equal((await mapa.avisos()).length, antes + 1);
});

probar('el foco sobrevive a un `mostrar`, y se ve aunque su nodo esté apagado', async mapa => {
  await enfocar(mapa, API);
  await mapa.poner({ abiertas: ['back', 'front', 'back/territorio'], apagados: ['front', 'back'], seleccionado: 'back', resaltado: null });
  assert.ok(await enElMapa(mapa));
  assert.equal(await foco(mapa), API);
  assert.equal(await mapa.page.locator(figura(API)).getAttribute('opacity'), '1');
  await pulsarTecla(mapa, 'Enter');
  assert.deepEqual((await mapa.avisos()).at(-1), { accion: 'pulsar', id: API });
});

probar('si el foco va a algo fuera de la ventana, la cámara se mueve lo justo; si ya se veía, nada', async mapa => {
  const { page } = mapa, { x, y, width, height } = (await page.locator('#mapa').boundingBox())!;
  const esquina = async () => (await quieto(mapa)).figuras.find(([id]) => id === 'back')!.at(-1);
  await enfocar(mapa, API, { encuadre: [API] });
  const fuera = async (id: string): Promise<boolean> => {
    const caja = (await page.locator(figura(id)).locator('polygon').last().boundingBox())!;
    return caja.x < x || caja.y < y || caja.x + caja.width > x + width || caja.y + caja.height > y + height;
  };
  let movidas = 0;
  for (const flecha of ['ArrowLeft', 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowRight']) {
    const previa = await esquina();
    await pulsarTecla(mapa, flecha);
    const id = (await foco(mapa))!;
    if (await esquina() !== previa) movidas++;
    if (!['front', 'back'].includes(id)) assert.ok(!await fuera(id), `${id} no se ve`);
  }
  assert.ok(movidas > 0);
});

probar('con la cámara movida, abrir y cerrar con el teclado deja quieta la esquina de la carpeta', async mapa => {
  const { page } = mapa, esquina = () => page.evaluate(id => [...document.querySelectorAll(`[data-id="${id}"] polygon`)].at(-1)!.getAttribute('points')!.split(' ')[2]!.split(',').map(Number), API);
  await mapa.ir(FONDO);
  await page.mouse.wheel(0, -200);
  await enfocar(mapa, API);
  const antes = await esquina();
  for (const tecla of ['+', '-']) {
    await pulsarTecla(mapa, tecla);
    const ahora = await esquina();
    assert.ok(Math.hypot(ahora[0]! - antes[0]!, ahora[1]! - antes[1]!) < 1, `${tecla}: de ${antes} a ${ahora}`);
  }
});

probar('manda lo último que se usa: el ratón quieto no le quita la ficha al foco, y al moverlo es suya', async mapa => {
  await enfocar(mapa, API);
  const ficha = () => mapa.page.locator('[data-ficha]').getAttribute('data-ficha');
  await mapa.ir(figura('back/territorio'));
  assert.equal(await ficha(), 'back/territorio');
  assert.equal(await foco(mapa), API);
  await esperarA(mapa, 'back/territorio');
  await pulsarTecla(mapa, 'ArrowLeft');
  const id = await foco(mapa);
  await esperarA(mapa, id);
  await mapa.page.evaluate(ms => new Promise(listo => setTimeout(listo, ms)), 3 * MOVIMIENTO.espera);
  assert.equal(await ficha(), id);
  assert.equal((await mapa.pasadas()).at(-1), id);
  // Pulsar con el ratón olvida el foco
  await mapa.pulsar(figura('back/territorio'));
  assert.equal(await foco(mapa), null);
});

probar('al entrar con Tab se marca el mapa entero; al pulsar con el ratón, no', async mapa => {
  const marco = () => mapa.page.evaluate(() => getComputedStyle(document.querySelector('#mapa > svg')!).outlineStyle);
  await mapa.pulsar(FONDO);
  assert.ok(await enElMapa(mapa));
  assert.equal(await marco(), 'none');
  await entrar(mapa);
  assert.equal(await marco(), 'solid');
  await pulsarTecla(mapa, 'Tab');
  assert.equal(await marco(), 'none');
});
