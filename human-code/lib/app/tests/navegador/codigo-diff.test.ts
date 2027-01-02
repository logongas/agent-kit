/** Lo que se ve dentro del diálogo de código en un navegador de verdad: el diff, el texto completo y que todo cabe a lo ancho. */
import assert from 'node:assert/strict';
import type { ElementHandle } from 'playwright';
import { leerEjemplo } from '../../../grafo/tests/datos.ts';
import { abrirCarpetas, dialogo, figura, probar, textoCompleto, type App } from './apoyo.ts';

const TRABAJADOR = 'front/features/trabajador',
  DETALLE = `${TRABAJADOR}/trabajador-detalle`,
  BASE_DE_DATOS = 'back/db',
  TERRITORIO = `${BASE_DE_DATOS}/V4__territorio`;

/** El primer fichero de una pieza, que es el que sale al abrirla. */
function primero(grafo: ReturnType<typeof leerEjemplo>, id: string) {
  const nodo = grafo.nodos.find((n) => n.id === id);
  assert.ok(nodo?.clase === 'fichero', id);
  return grafo.ficheros[nodo.ficheros[0]!]!;
}
const { antes, ahora } = primero(leerEjemplo(), DETALLE);
assert.ok(antes && ahora && antes !== ahora);

async function abrirDetalle(app: App): Promise<void> {
  await abrirCarpetas(app, TRABAJADOR);
  await app.pulsarDosVeces(figura(DETALLE));
  await dialogo(app).waitFor();
}

const modo = (app: App, nombre: string) =>
  dialogo(app).getByRole('button', { name: nombre, exact: true });
const plegados = (app: App) => dialogo(app).getByRole('button', { name: /líneas iguales$/ });

/** Las líneas del diff, con su tipo, su margen y su texto, sin el signo. */
const lineas = (app: App): Promise<{ tipo: string; margen: string; texto: string }[]> =>
  dialogo(app)
    .locator('[data-tipo]')
    .evaluateAll((todas) =>
      (todas as HTMLElement[]).map((l) => ({
        tipo: l.dataset.tipo!,
        margen: l.dataset.margen!,
        texto: l.textContent!.slice(2).replace(/\n$/, ''),
      })),
    );

probar('un fichero cambiado abre con el diff, y «Completo» lo enseña entero', async (app) => {
  await abrirDetalle(app);
  assert.equal(await modo(app, 'Cambios').getAttribute('aria-pressed'), 'true');
  const delDiff = await lineas(app),
    deAhora = ahora.split('\n');
  for (const tipo of ['igual', 'nueva', 'antes', 'cambiada'])
    assert.ok(
      delDiff.some((l) => l.tipo === tipo),
      `no hay ninguna línea «${tipo}»`,
    );
  for (const { tipo, margen, texto } of delDiff)
    if (tipo === 'borrada') assert.ok(antes.split('\n').includes(texto), texto);
    else if (tipo !== 'antes') assert.equal(texto, deAhora[Number(margen) - 1], `línea ${margen}`);
  // Lo de antes, encima de lo suyo, y solo lo distinto encendido
  delDiff.forEach(({ tipo }, k) => {
    if (tipo === 'antes') assert.equal(delDiff[k + 1]?.tipo, 'cambiada');
  });
  assert.ok((await dialogo(app).locator('[data-tipo="antes"] [role="deletion"]').count()) > 0);
  assert.ok((await dialogo(app).locator('[data-tipo="cambiada"] [role="insertion"]').count()) > 0);

  await modo(app, 'Completo').click();
  await dialogo(app).locator('[data-numero]').first().waitFor();
  assert.equal(await modo(app, 'Completo').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await lineas(app), []);
  assert.equal(await textoCompleto(app), ahora);

  await modo(app, 'Cambios').click();
  await dialogo(app).locator('[data-tipo]').first().waitFor();
  assert.deepEqual(await lineas(app), delDiff);
});

probar('un tramo plegado se despliega al pulsarlo, y se vuelve a plegar', async (app) => {
  await abrirDetalle(app);
  const alAbrir = await lineas(app),
    tramo = plegados(app).first(),
    cuantas = Number.parseInt(await tramo.innerText());
  assert.ok(cuantas > 1);
  assert.equal(await tramo.getAttribute('aria-expanded'), 'false');
  await tramo.click();
  await app.parado();
  assert.equal(await tramo.getAttribute('aria-expanded'), 'true');
  assert.equal((await lineas(app)).length, alAbrir.length + cuantas);
  await tramo.click();
  await app.parado();
  assert.deepEqual(await lineas(app), alAbrir);

  // Con todos desplegados están todas las líneas de ahora, una vez y en orden
  for (const uno of await plegados(app).all()) await uno.click();
  await app.parado();
  const deAhora = (await lineas(app)).filter(({ margen }) => /^\d+$/.test(margen));
  assert.deepEqual(
    deAhora.map(({ margen }) => Number(margen)),
    deAhora.map((_, k) => k + 1),
  );
  assert.equal(deAhora.map(({ texto }) => `${texto}\n`).join(''), ahora);
});

probar('en «Antes» sale el texto de antes, sin diff', async (app) => {
  await app.accionar('radio', 'Antes');
  await abrirDetalle(app);
  assert.equal(await textoCompleto(app), antes);
  assert.deepEqual(await lineas(app), []);
  assert.equal(await modo(app, 'Cambios').count(), 0);
});

/** Lo que se sale a lo ancho de donde está el código, y cuántas líneas se han partido. */
const anchura = (app: App): Promise<{ deMas: number; seSalen: string[]; partidas: number }> =>
  dialogo(app)
    .getByRole('region')
    .evaluate((region) => {
      // Las tandas que no se ven no se miden
      for (const e of region.querySelectorAll<HTMLElement>('*'))
        e.style.contentVisibility = 'visible';
      const borde = region.getBoundingClientRect().left + region.clientLeft + region.clientWidth;
      const seSalen: string[] = [];
      let partidas = 0;
      for (const linea of region.querySelectorAll('[data-tipo], [data-numero]')) {
        const texto = document.createRange();
        texto.selectNodeContents(linea);
        const trozos = [...texto.getClientRects()].filter((r) => r.width > 0);
        if (trozos.some((r) => r.right > borde + 0.5)) seSalen.push(linea.textContent!);
        if (new Set(trozos.map((r) => Math.round(r.top))).size > 1) partidas++;
      }
      return { deMas: region.scrollWidth - region.clientWidth, seSalen, partidas };
    });
async function cabeALoAncho(app: App): Promise<void> {
  const { partidas, ...loDemas } = await anchura(app);
  assert.deepEqual(loDemas, { deMas: 0, seSalen: [] });
  assert.ok(partidas > 0, 'ninguna línea es tan larga como para partirse');
}

probar(
  'V4__territorio.sql, con miles de líneas, se abre y se llega hasta la última',
  async (app) => {
    const texto = primero(leerEjemplo(), TERRITORIO).ahora!,
      suyas = texto.trimEnd().split('\n'),
      region = dialogo(app).getByRole('region'),
      linea = (numero: number) => region.locator(`[data-numero="${numero}"]`),
      seVe = (elemento: ElementHandle<Element> | null) =>
        app.page.waitForFunction((l) => {
          const { top, bottom } = l!.getBoundingClientRect(),
            { top: arriba, bottom: abajo } = l!.closest('[role="region"]')!.getBoundingClientRect();
          return bottom > top && top >= arriba && bottom <= abajo;
        }, elemento);
    assert.ok(suyas.length > 8000);
    await abrirCarpetas(app, BASE_DE_DATOS);
    await app.pulsarDosVeces(figura(TERRITORIO));
    // Con margen: aquí importa que se abra, no lo que tarda en cada equipo
    await linea(1).waitFor({ timeout: 60_000 });
    await seVe(await linea(1).elementHandle());
    assert.equal(await linea(1).textContent(), `${suyas[0]}\n`);
    // Se busca antes de pulsar: entre tantas líneas tarda, y Chromium cancela el desplazamiento que empieza entonces
    const ultima = await linea(suyas.length).elementHandle();
    await region.focus();
    await app.page.keyboard.press('End');
    await seVe(ultima);
    assert.equal(await linea(suyas.length).textContent(), `${suyas.at(-1)}\n`);
    assert.equal(await region.locator('[data-numero]').count(), suyas.length);
  },
);

/** El ejemplo, con una línea sin ningún espacio por el que partirla, distinta en cada versión. */
const conLineaLarguisima = leerEjemplo();
{
  const fichero = primero(conLineaLarguisima, DETALLE);
  fichero.antes += `// ${'a'.repeat(1500)}\n`;
  fichero.ahora += `// ${'b'.repeat(1500)}\n`;
}
probar(
  'ninguna línea obliga a desplazarse en horizontal, ni en el diff ni en el texto completo',
  async (app) => {
    await app.listo();
    await abrirDetalle(app);
    for (const uno of await plegados(app).all()) await uno.click();
    await app.parado();
    await cabeALoAncho(app);
    await modo(app, 'Completo').click();
    await dialogo(app).locator('[data-numero]').first().waitFor();
    await cabeALoAncho(app);
  },
  {
    datos: JSON.stringify(conLineaLarguisima).replaceAll('<', '\\u003c'),
    viewport: { width: 1280, height: 800 },
  },
);
