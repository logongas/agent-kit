/** El mapa en un navegador de verdad: pintar, encajar, pulsar y avisar. */
import assert from 'node:assert/strict';
import { COLOR } from '../../ajustes.ts';
import type { Punto } from '../../tipos.ts';
import { comparando, grafo } from '../apoyo.ts';
import { boton, figura, FONDO, probar, quieto, type Mapa } from './apoyo.ts';

const cuantos = ({ page }: Mapa, selector: string): Promise<number> => page.locator(selector).count();

probar('al abrir se ven front y back, sin ninguna flecha', async mapa => {
  for (const id of ['front', 'back']) {
    assert.equal(await cuantos(mapa, figura(id)), 1, id);
    assert.ok(await cuantos(mapa, `[data-id^="${id}/"]`) > 0, `dentro de ${id}`);
  }
  assert.equal(await cuantos(mapa, '[data-flecha]'), 0);
  assert.deepEqual(mapa.advertencias, []);
});

probar('(+) abre una carpeta y (−) la cierra, con un aviso cada uno', async mapa => {
  const id = 'front/api', dentro = `[data-id^="${id}/"]`, alAbrir = await mapa.dibujo();
  assert.equal(await cuantos(mapa, dentro), 0);

  await mapa.pulsar(boton('abrir', id));
  assert.deepEqual(await mapa.avisos(), [{ accion: 'abrir', id }]);
  assert.ok(await cuantos(mapa, dentro) > 0);

  await mapa.pulsar(boton('cerrar', id));
  assert.deepEqual(await mapa.avisos(), [{ accion: 'abrir', id }, { accion: 'cerrar', id }]);
  await mapa.apartar();
  assert.equal(await mapa.dibujo(), alAbrir);
});

probar('`mostrar` es síncrono: al volver, ya está pintado', async mapa => {
  const hay = await mapa.page.evaluate(() => {
    const { visualizador, estado } = window.prueba, cuantas = () => document.querySelectorAll('#mapa [data-flecha]').length, antes = cuantas();
    visualizador.mostrar({ ...estado, flechas: [{ de: null, a: null }] });
    return [antes, cuantas()];
  });
  assert.ok(hay[0] === 0 && hay[1]! > 0, String(hay));
});

probar('si nadie responde al aviso, el mapa no cambia', async mapa => {
  const antes = await mapa.dibujo();
  await mapa.noResponder();
  await mapa.pulsar(boton('abrir', 'front/api'));
  await mapa.pulsar(boton('cerrar', 'front'));
  await mapa.pulsar(figura('front/api'));
  assert.deepEqual(await mapa.avisos(), [
    { accion: 'abrir', id: 'front/api' }, { accion: 'cerrar', id: 'front' }, { accion: 'pulsar', id: 'front/api' },
  ]);
  await mapa.apartar();
  assert.equal(await mapa.dibujo(), antes);
});

// Con `click` no llegaría: el elemento en el que se aprieta ya no existe al soltar
probar('pulsar avisa aunque se repinte con el botón apretado', async mapa => {
  const { page } = mapa, id = 'front/api';
  await mapa.ir(figura(id));
  const apretado = await page.$(figura(id));
  await page.mouse.down();
  await mapa.poner({ apagados: ['back'] });
  assert.equal(await apretado!.evaluate(nodo => nodo.isConnected), false, 'tiene que haberse repintado');
  await page.mouse.up();
  assert.deepEqual(await mapa.avisos(), [{ accion: 'pulsar', id }]);
});

probar('apretar en una pieza y soltar en otro sitio no avisa', async mapa => {
  for (const destino of [figura('back'), FONDO]) {
    await mapa.ir(figura('front/api'));
    await mapa.page.mouse.down();
    await mapa.ir(destino);
    await mapa.page.mouse.up();
    assert.deepEqual(await mapa.avisos(), [], destino);
  }
  // Tampoco si, sin mover el ratón, lo que cambia de sitio es el mapa
  await mapa.ir(figura('front/api'));
  await mapa.page.mouse.down();
  await mapa.poner({ encuadre: ['back'] });
  await mapa.page.mouse.up();
  assert.deepEqual(await mapa.avisos(), []);
});

probar('pulsar el fondo avisa con null', async mapa => {
  await mapa.pulsar(figura('front/api'));
  assert.equal((await mapa.estado()).seleccionado, 'front/api');
  await mapa.pulsar(FONDO);
  assert.deepEqual((await mapa.avisos()).at(-1), { accion: 'pulsar', id: null });
  assert.equal((await mapa.estado()).seleccionado, null);
});

probar('pulsar un rótulo con varios pasos avisa del primero o, si el actual es uno de ellos, del siguiente', async mapa => {
  await mapa.vista('listado-por-paginas');
  const { abiertas } = await mapa.estado(), rotulo = '[data-rotulo="back"]';
  await mapa.poner({ abiertas: abiertas.filter(id => !id.startsWith('back')) });
  assert.match(await mapa.page.locator(rotulo).innerHTML(), />3–8</);
  await mapa.pulsar(rotulo);
  assert.deepEqual(await mapa.avisos(), [{ accion: 'pulsar-paso', paso: 2 }]);
  await mapa.poner({ pasoActual: 3 });
  await mapa.pulsar(rotulo);
  assert.deepEqual((await mapa.avisos()).slice(1), [{ accion: 'pulsar-paso', paso: 4 }]);
});

probar('pulsar un rótulo sin número es pulsar su pieza; la ficha de `resaltado` no mueve nada', async mapa => {
  const id = 'back/territorio', antes = await quieto(mapa);
  await mapa.poner({ resaltado: { ids: [id], flechas: [] } });
  assert.match(await mapa.page.locator('[data-ficha]').innerHTML(), />45 de 45 cambiadas</);
  assert.deepEqual(await quieto(mapa), antes);
  await mapa.poner({ resaltado: null });
  await mapa.pulsar(`[data-rotulo="${id}"]`);
  assert.deepEqual(await mapa.avisos(), [{ accion: 'pulsar', id }]);
});

probar('un id inventado no rompe nada y se dice en la consola', async mapa => {
  const antes = await mapa.dibujo(), { abiertas } = await mapa.estado(), id = 'no/existe';
  await mapa.poner({ abiertas: [...abiertas, id], seleccionado: id, apagados: [id], rotulos: { [id]: 'Nada' } });
  assert.equal(await mapa.dibujo(), antes);
  assert.equal(mapa.advertencias.length, 1);
  assert.match(mapa.advertencias[0]!, /no\/existe/);
});

probar('pasar a «Antes» ni mueve ni anima nada, y pulsar un contorno es pulsar lo que hay detrás', async mapa => {
  const { page } = mapa, id = 'back/territorio', ahora = new Map((await quieto(mapa)).figuras.map(([id, ...caras]) => [id, caras]));
  const animado = await page.evaluate(() => { window.prueba.poner({ version: 'antes' }); return document.querySelector('#mapa > svg')!.hasAttribute('data-animando'); });
  assert.equal(animado, false);
  const { figuras } = await quieto(mapa);
  assert.ok(figuras.length > 5 && figuras.length < ahora.size);
  for (const [id, ...caras] of figuras) assert.deepEqual(caras, ahora.get(id), id!);

  assert.equal(await cuantos(mapa, figura(id)), 0);
  const [a, b, c] = await page.evaluate(id => {
    const contorno = document.querySelector<SVGPolygonElement>(`[data-contorno="${id}"]`)!, { left, top } = contorno.ownerSVGElement!.getBoundingClientRect();
    return [...contorno.points].map(p => [p.x + left, p.y + top] as const);
  }, id) as [Punto, Punto, Punto];
  const entre = (p: Punto, q: Punto, t: number): Punto => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  // El centro, y también su borde, que es lo único pintado: en varios puntos, porque va a trazos
  for (const [px, py] of [entre(a, c, 0.5), ...[0.44, 0.47, 0.5, 0.53, 0.56].map(t => entre(a, b, t))]) {
    await page.mouse.move(px, py);
    await page.mouse.down();
    await page.mouse.up();
  }
  assert.deepEqual(await mapa.avisos(), Array(6).fill({ accion: 'pulsar', id: 'back' }));
});

probar('en «Antes», las flechas del teclado no llegan a lo que aún no existía, aunque esté seleccionado', async mapa => {
  await mapa.poner({ version: 'antes', seleccionado: 'back/territorio' });
  await mapa.page.locator(FONDO).focus();
  const conFoco = () => mapa.page.evaluate(() => document.querySelector<SVGElement>('[data-foco]')?.dataset.foco ?? null);
  const pasados = new Set<string | null>();
  await mapa.page.keyboard.press('ArrowDown');
  assert.equal(await conFoco(), 'back', 'empieza por la carpeta que lo contiene');
  for (const tecla of ['ArrowDown', 'ArrowLeft', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowRight']) {
    await mapa.page.keyboard.press(tecla);
    pasados.add(await conFoco());
  }
  assert.ok(pasados.size > 2 && !pasados.has(null) && !pasados.has('back/territorio'), [...pasados].join());
});

probar('al cambiar el tamaño de la ventana, el mapa se vuelve a encajar', async mapa => {
  await comprobarEncajado(mapa);
  for (const [width, height] of [[600, 420], [1500, 1000]] as const) {
    const antes = await mapa.dibujo();
    await mapa.page.setViewportSize({ width, height });
    await mapa.page.waitForFunction(d => document.getElementById('mapa')!.innerHTML !== d, antes);
    await comprobarEncajado(mapa);
  }
});

probar('destruir deja vacío el contenedor y ya no avisa', async mapa => {
  await mapa.ir(figura('front/api'));
  await mapa.page.evaluate(() => window.prueba.visualizador.destruir());
  assert.equal(await mapa.dibujo(), '');
  await mapa.page.mouse.down();
  await mapa.page.mouse.up();
  await mapa.page.setViewportSize({ width: 600, height: 420 });
  assert.deepEqual(await mapa.avisos(), []);
  assert.equal(await mapa.dibujo(), '');
});

/** Ninguna figura se sale, y a lo ancho o a lo alto se aprovecha el sitio. */
async function comprobarEncajado({ page }: Mapa): Promise<void> {
  const { ancho, alto, x1, y1, x2, y2 } = await page.evaluate(() => {
    const svg = document.querySelector('#mapa > svg')!, marco = svg.getBoundingClientRect();
    const r = [...svg.querySelectorAll('[data-id]')].map(f => f.getBoundingClientRect());
    return {
      ancho: marco.width, alto: marco.height,
      x1: Math.min(...r.map(c => c.left)) - marco.left, x2: Math.max(...r.map(c => c.right)) - marco.left,
      y1: Math.min(...r.map(c => c.top)) - marco.top, y2: Math.max(...r.map(c => c.bottom)) - marco.top,
    };
  });
  const medidas = JSON.stringify({ ancho, alto, x1, y1, x2, y2 });
  assert.ok(x1 >= 0 && y1 >= 0 && x2 <= ancho && y2 <= alto, `se sale: ${medidas}`);
  assert.ok(Math.max((x2 - x1) / ancho, (y2 - y1) / alto) > 0.7, `queda pequeño: ${medidas}`);
}

// Con la letra de verdad, que no mide lo que la de los otros tests
for (const [ancho, alto] of [[736, 532], [624, 714]] as const) {
  probar(`a ${ancho}×${alto}, en todas las vistas y en cada paso, ningún rótulo tapa nada ni falta un paso o una marca`, async mapa => {
    await ponerTamano(mapa, ancho, alto);
    assert.equal(grafo.vistas.length, 13);
    for (const { id, pasos } of grafo.vistas) {
      await mapa.vista(id);
      for (const pasoActual of [null, ...pasos.keys()]) {
        await mapa.poner({ pasoActual });
        const { rotulos, botones, puntas } = await mapa.page.evaluate(leerRotulos, [COLOR.paso, COLOR.actual]), donde = `${id}, paso ${pasoActual}`;
        assert.ok(rotulos.length > 5 && botones.length > 0, donde);
        // El primer paso no siempre lleva flecha
        assert.ok(puntas.length >= pasos.length - 1, `${donde}: ${puntas.length} puntas`);
        rotulos.forEach((r, k) => {
          for (const otro of [...rotulos.slice(k + 1), ...botones, ...puntas])
            assert.ok(r.x + r.w <= otro.x || otro.x + otro.w <= r.x || r.y + r.h <= otro.y || otro.y + otro.h <= r.y, `${donde}: ${r.nombre} pisa ${otro.nombre}`);
          assert.ok(r.letra <= r.w, `${donde}: el texto de ${r.nombre} no cabe en su rótulo`);
        });
        const textos = new Map(rotulos.map(r => [r.nombre, r.textos]));
        pasos.forEach(({ a }, k) => assert.ok(numerosDe(textos.get(a)?.[0] ?? '').includes(k + 1), `${donde}: falta el ${k + 1}`));
        for (const [nodo, marca] of Object.entries((await mapa.estado()).marcas)) assert.ok(textos.get(nodo)?.includes(marca), `${donde}: falta ${marca}`);
      }
    }
  });
}

probar('el control de comparar añade el otro camino y abre sus carpetas; al quitarlo, el mapa vuelve a ser el de antes', async mapa => {
  const { page } = mapa, vista = 'listado-por-paginas', { visibles } = grafo.vistas.find(v => v.id === vista)!.comparar!;
  await mapa.vista(vista);
  await mapa.apartar();
  const antes = await mapa.dibujo();
  await page.check('#comparar');
  await mapa.parado();
  const { abiertas, visibles: seVen, extra } = await mapa.estado(), pedido = comparando(vista);
  assert.deepEqual([abiertas.toSorted(), seVen!.toSorted(), extra], [pedido.abiertas.toSorted(), pedido.visibles!.toSorted(), pedido.extra]);
  for (const id of visibles) assert.equal(await cuantos(mapa, `${figura(id)} polygon[fill="${COLOR.comparar}"]`), 1, id);
  await page.uncheck('#comparar');
  await mapa.apartar();
  assert.equal(await mapa.dibujo(), antes);
});

/** «1 · 3–5» son 1, 3, 4 y 5. */
const numerosDe = (texto: string): number[] => texto.split(' · ').flatMap(t => {
  const [desde = 0, hasta = desde] = t.split('–').map(Number);
  return Array.from({ length: hasta - desde + 1 }, (_, k) => desde + k);
});

/** El mapa, sin la barra de arriba, mide eso. */
async function ponerTamano({ page }: Mapa, ancho: number, alto: number): Promise<void> {
  const mide = () => page.evaluate(() => { const { width, height } = document.getElementById('mapa')!.getBoundingClientRect(); return [width, height]; });
  await page.setViewportSize({ width: ancho, height: alto });
  await page.setViewportSize({ width: ancho, height: alto + Math.round(alto - (await mide())[1]!) });
  const [w, h] = await mide();
  assert.ok(w === ancho && Math.abs(h! - alto) < 1, `mide ${w}×${h}`);
  // Hasta que el mapa se entera
  await page.evaluate(() => new Promise(listo => requestAnimationFrame(() => requestAnimationFrame(listo))));
}

/** Corre en la página. Las cajas de los rótulos, los botones y las puntas de los pasos, como han quedado pintados. */
function leerRotulos(coloresDePaso: string[]) {
  const caja = (nombre: string, e: Element) => { const { x, y, width: w, height: h } = e.getBoundingClientRect(); return { nombre, x, y, w, h }; };
  return {
    rotulos: [...document.querySelectorAll<SVGElement>('[data-rotulo]')].map(g => {
      const letras = [...g.querySelectorAll('text')].map(t => t.getBoundingClientRect());
      return {
        ...caja(g.dataset.rotulo!, g.querySelector('rect')!), textos: [...g.querySelectorAll('text')].map(t => t.textContent!),
        letra: Math.max(...letras.map(l => l.right)) - Math.min(...letras.map(l => l.left)),
      };
    }),
    botones: [...document.querySelectorAll<SVGElement>('[data-accion]')].map(b => caja(`un botón de ${b.dataset.carpeta}`, b.querySelector('circle')!)),
    // De la punta solo se mira un poco alrededor de donde acaba el camino. Cada flecha está pintada dos veces
    puntas: [...new Set([...document.querySelectorAll<SVGPathElement>('path[marker-end]')]
      .filter(p => coloresDePaso.some(c => p.getAttribute('marker-end')!.includes(c.slice(1)))).map(p => p.getAttribute('d')!))].map(d => {
        const [x, y] = d.match(/[-\d.]+,[-\d.]+$/)![0].split(',').map(Number) as [number, number];
        const marco = document.querySelector('#mapa > svg')!.getBoundingClientRect();
        return { nombre: 'la punta de un paso', x: marco.x + x - 1, y: marco.y + y - 1, w: 2, h: 2 };
      }),
  };
}
