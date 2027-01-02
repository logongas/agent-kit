/** Las interfaces de Java y sus implementaciones en un navegador de verdad: juntas al abrir y separadas con el check. */
import assert from 'node:assert/strict';
import { leerEjemplo } from '../../../grafo/tests/datos.ts';
import { boton, figura, probar, type App } from './apoyo.ts';

const CHECK = 'Implementaciones',
  SERVICIOS = 'back/territorio/domain/service',
  SERVICIO = `${SERVICIOS}/MunicipioService`,
  IMPL = `${SERVICIOS}/impl`,
  SERVICIO_IMPL = `${IMPL}/MunicipioServiceImpl`,
  CONTROLADORES = 'back/territorio/controller';

const { nodos, relaciones, estados, vistas } = leerEjemplo();
/** Cada implementación, con sus interfaces. */
const interfaces = new Map<string, string[]>();
for (const { clase, de, a } of relaciones)
  if (clase === 'implementa') interfaces.set(de, [...(interfaces.get(de) ?? []), a]);

const queSalen = async (app: App): Promise<string[]> => (await app.sitios()).map(([id]) => id);

/** Abre una carpeta tras otra. */
async function abrir(app: App, ...carpetas: string[]): Promise<void> {
  for (const carpeta of carpetas) await app.pulsar(boton('abrir', carpeta));
  await app.apartar();
}

// Sin animación, que se abren muchas carpetas
probar(
  'al abrir no sale ninguna implementación, y el check saca todas',
  async (app) => {
    const check = app.page.getByRole('checkbox', { name: CHECK, exact: true }),
      // Las carpetas que llevan alguna, y las que solo llevan implementaciones
      carpetasDe = (id: string): string[] => {
        const partes = id.split('/');
        return partes.slice(1).map((_, k) => partes.slice(0, k + 1).join('/'));
      },
      conAlguna = new Set([...interfaces.keys()].flatMap(carpetasDe)),
      ficheros = nodos.filter((n) => n.clase === 'fichero').map((n) => n.id),
      soloLlevan = [...conAlguna].filter((carpeta) =>
        ficheros.every((id) => !id.startsWith(`${carpeta}/`) || interfaces.has(id)),
      );
    assert.ok(interfaces.size > 0);
    assert.ok(soloLlevan.includes(IMPL));
    // Hay implementaciones sin cambios: que no falten por el filtro
    await app.accionar('checkbox', estados.find(({ id }) => id === 'igual')!.nombre);

    const abrirLasSuyas = async (): Promise<void> => {
      for (const carpeta of [...conAlguna].sort())
        if ((await app.cuantos(boton('abrir', carpeta))) > 0) await abrir(app, carpeta);
    };
    assert.equal(await check.isChecked(), false);
    await abrirLasSuyas();
    const juntas = await queSalen(app);
    assert.ok(juntas.includes(SERVICIO));
    assert.deepEqual(
      juntas.filter((id) => interfaces.has(id) || soloLlevan.includes(id)),
      [],
    );

    await app.accionar('checkbox', CHECK);
    assert.ok(await check.isChecked());
    await abrirLasSuyas();
    // Sin esas carpetas: la que solo lleva una pieza no se pinta
    const separadas = (await queSalen(app)).filter((id) => !soloLlevan.includes(id));
    assert.deepEqual(separadas.toSorted(), [...juntas, ...interfaces.keys()].toSorted());
  },
  { reducedMotion: 'reduce' },
);

probar(
  'marcar el check conserva lo abierto y lo seleccionado, y desmarcarlo vuelve',
  async (app) => {
    const abiertas = [
        'back/territorio',
        'back/territorio/domain',
        SERVICIOS,
        CONTROLADORES,
        'back/territorio/usecase',
      ],
      casoDeUso = 'back/territorio/usecase/MunicipioUseCase';
    await abrir(app, ...abiertas);
    await app.pulsar(figura(casoDeUso));
    await app.apartar();
    const juntas = await app.dibujo(),
      salian = await queSalen(app),
      suyas = (await app.flechas()).map(String).sort();
    assert.ok(suyas.includes(String([casoDeUso, SERVICIO])));
    assert.ok(suyas.every((flecha) => flecha.startsWith(`${casoDeUso},`)));

    await app.accionar('checkbox', CHECK);
    const separadas = await queSalen(app);
    assert.deepEqual(
      salian.filter((id) => !separadas.includes(id)),
      [],
    );
    assert.ok(separadas.includes(`${CONTROLADORES}/MunicipioController`));
    assert.ok(separadas.includes(IMPL));
    // Las flechas son de lo seleccionado: que sigan dice que lo sigue estando
    assert.deepEqual((await app.flechas()).map(String).sort(), suyas);

    await app.accionar('checkbox', CHECK);
    assert.equal(await app.dibujo(), juntas);
  },
);

probar('al desmarcar el check, una implementación seleccionada pasa a su interfaz', async (app) => {
  await app.accionar('checkbox', CHECK);
  await abrir(app, 'back/territorio', 'back/territorio/domain', SERVICIOS, IMPL);
  await app.pulsar(figura(SERVICIO_IMPL));
  await app.apartar();
  const suyas = await app.flechas();
  assert.ok(suyas.length > 0);
  assert.ok(suyas.every(([de]) => de === SERVICIO_IMPL));

  await app.accionar('checkbox', CHECK);
  const deLaInterfaz = await app.flechas();
  assert.ok(deLaInterfaz.length > 0);
  assert.ok(deLaInterfaz.every(([de]) => de === SERVICIO));
});

/** Los números de paso de cada rótulo: «1 · 3–5» son 1, 3, 4 y 5. */
async function numeros(app: App): Promise<Record<string, number[]>> {
  const rotulos = await app.page.evaluate(() =>
    [...document.querySelectorAll<SVGElement>('hc-visor [data-rotulo][data-paso]')].map(
      (r) => [r.dataset.rotulo!, r.querySelector('text')!.textContent!] as const,
    ),
  );
  return Object.fromEntries(
    rotulos.map(([id, texto]) => [
      id,
      texto.split(' · ').flatMap((tramo) => {
        const [desde = NaN, hasta = desde] = tramo.split('–').map(Number);
        return Array.from({ length: hasta - desde + 1 }, (_, k) => desde + k);
      }),
    ]),
  );
}

probar(
  'cada vista tiene todos los números de sus pasos, con las implementaciones juntas y separadas',
  async (app) => {
    assert.ok(vistas.some(({ pasos }) => pasos.some(({ a }) => interfaces.has(a))));
    for (const separadas of [false, true]) {
      if (separadas) await app.accionar('checkbox', CHECK);
      for (const { nombre, pasos } of vistas) {
        const esperados: Record<string, number[]> = {};
        pasos.forEach(({ a }, k) => {
          const destino = separadas ? a : (interfaces.get(a)?.[0] ?? a);
          (esperados[destino] ??= []).push(k + 1);
        });
        await app.elegir(nombre);
        const implementaciones = (await queSalen(app)).filter((id) => interfaces.has(id));
        assert.ok(separadas || implementaciones.length === 0, `${nombre}: ${implementaciones}`);
        assert.deepEqual(
          await numeros(app),
          esperados,
          `${nombre}, ${separadas ? 'separadas' : 'juntas'}`,
        );
      }
    }
  },
  { reducedMotion: 'reduce' },
);
