import { type ComponentFixture, TestBed } from '@angular/core/testing';

import ejemplo from '../../../../../../../../example/grafo.json';
import type { Grafo, Id, Vista } from '../../../../../../../grafo/index.ts';
import { pulsarEnElMapa, simularNavegador } from './mapa-en-jsdom.apoyo';
import type { ResumenMapa } from '../../../../shared/common/barra-estado/resumen-mapa';
import { FILTROS_AL_ABRIR, type Filtros } from './tipos';
import { Visor } from './visor';

const EJEMPLO = ejemplo as unknown as Grafo;
const VISTA = EJEMPLO.vistas.find(({ id }) => id === 'listado-por-paginas') as Vista;

describe('Visor', () => {
  let visor: ComponentFixture<Visor>;
  let codigos: Id[];
  let ocultadas: Id[];
  let resumenes: ResumenMapa[];

  simularNavegador();
  beforeEach(async () => {
    visor = TestBed.createComponent(Visor);
    codigos = [];
    ocultadas = [];
    resumenes = [];
    visor.componentInstance.abrirCodigo.subscribe((id) => codigos.push(id));
    visor.componentInstance.ocultarCarpeta.subscribe((id) => ocultadas.push(id));
    visor.componentInstance.resumen.subscribe((resumen) => resumenes.push(resumen));
    await poner({ grafo: EJEMPLO, vista: null, filtros: FILTROS_AL_ABRIR });
  });

  async function poner(entradas: { grafo?: Grafo; vista?: Vista | null; filtros?: Filtros }) {
    for (const [nombre, valor] of Object.entries(entradas)) {
      visor.componentRef.setInput(nombre, valor);
    }
    await visor.whenStable();
  }

  const elemento = (): HTMLElement => visor.nativeElement as HTMLElement;
  const mapas = (): SVGSVGElement[] => [...elemento().querySelectorAll('svg')];
  const dibujo = (): string => mapas()[0].innerHTML;
  const figuras = (): (string | undefined)[] =>
    [...elemento().querySelectorAll<SVGElement>('[data-id]')].map(({ dataset }) => dataset['id']);
  /** Una figura, con su sitio: cambia si se mueve la cámara. */
  const figura = (id: Id): string | undefined =>
    elemento().querySelector(`[data-id="${id}"]`)?.innerHTML;

  const pulsar = (selector: string): Promise<void> => pulsarEnElMapa(visor, selector);
  async function moverCamara(): Promise<void> {
    mapas()[0].dispatchEvent(new WheelEvent('wheel', { deltaY: -300, clientX: 50, clientY: 50 }));
    await visor.whenStable();
  }

  it('crea un solo mapa, con las raíces abiertas, y lo quita al irse', async () => {
    expect(mapas()).toHaveLength(1);
    expect(figuras()).toContain('front/features/territorio');
    expect(figuras()).not.toContain('front/features/territorio/municipio');
    visor.destroy();
    expect(mapas()).toHaveLength(0);
  });

  it('al cambiar de vista vuelve al principio y se encuadra, aunque se haya movido la cámara', async () => {
    const alAbrir = dibujo();
    await poner({ vista: VISTA });
    const laVista = dibujo();
    expect(laVista === alAbrir).toBe(false);

    await poner({ vista: null });
    expect(dibujo() === alAbrir).toBe(true);
    await pulsar('[data-id="front/features/territorio"]');
    await moverCamara();
    await poner({ vista: VISTA });
    expect(dibujo() === laVista).toBe(true);
    await poner({ vista: null });
    expect(dibujo() === alAbrir).toBe(true);
  });

  it('al cambiar un filtro conserva lo abierto, lo seleccionado y la cámara', async () => {
    await pulsar('[data-id="front/features/territorio"]');
    await moverCamara();
    const antes = figura('front');
    await poner({ filtros: { ...FILTROS_AL_ABRIR, quienLoUsa: true } });
    expect(figura('front')).toBe(antes);
    expect(figuras()).toContain('front/features/territorio/municipio');
    // Solo la seleccionada tiene el botón de centrar
    expect(elemento().querySelector('[data-accion="centrar"]')).not.toBeNull();
  });

  it('el segundo clic en un fichero avisa de que hay que abrir su código', async () => {
    await poner({ vista: VISTA });
    const fichero = figuras().find((id) => VISTA.visibles.includes(id ?? '')) as Id;
    await pulsar(`[data-id="${fichero}"]`);
    expect(codigos).toEqual([]);
    await pulsar(`[data-id="${fichero}"]`);
    expect(codigos).toEqual([fichero]);
  });

  it('(✕) en una carpeta avisa de que hay que ocultarla, y ella sigue', async () => {
    await pulsar('[data-id="front/features/territorio"]');
    await pulsar('[data-accion="esconder"]');
    expect(ocultadas).toEqual(['front/features/territorio']);
    expect(figuras()).toContain('front/features/territorio');
  });

  it('(◎) acerca el mapa a la carpeta, también la segunda vez, y encuadrar() lo deshace', async () => {
    await pulsar('[data-id="front/features/territorio"]');
    const entero = dibujo();
    await pulsar('[data-accion="centrar"]');
    const cerca = dibujo();
    expect(cerca === entero).toBe(false);
    await moverCamara();
    expect(dibujo() === cerca).toBe(false);
    await pulsar('[data-accion="centrar"]');
    expect(dibujo() === cerca).toBe(true);

    await moverCamara();
    visor.componentInstance.encuadrar();
    await visor.whenStable();
    expect(dibujo() === entero).toBe(true);
  });

  it('manda el resumen al empezar y cuando cambia, y no al pasar el ratón', async () => {
    expect(resumenes.map(({ ficheros }) => ficheros.seVen)).toEqual([80]);
    const carpeta = '[data-id="front/features/territorio"]';
    document.elementsFromPoint = () => [...elemento().querySelectorAll(carpeta)];
    mapas()[0].dispatchEvent(new PointerEvent('pointermove', { isPrimary: true }));
    // Sus flechas salen cuando el visor ya ha atendido al ratón
    await vi.waitFor(() => expect(elemento().querySelector('path[data-flecha]')).not.toBeNull());
    await visor.whenStable();
    expect(resumenes).toHaveLength(1);
    await pulsar(carpeta);
    expect(resumenes.map(({ carpetas }) => carpetas.abiertas)).toEqual([2, 3]);
  });

  describe('al juntar y separar las implementaciones', () => {
    const SERVICIO = 'back/territorio/domain/service/MunicipioService';
    const IMPL = 'back/territorio/domain/service/impl';
    const CLASE = `${IMPL}/MunicipioServiceImpl`;
    const separadas = { ...FILTROS_AL_ABRIR, implementaciones: true };

    const abiertas = (): (string | undefined)[] =>
      [...elemento().querySelectorAll<SVGElement>('[data-accion="cerrar"]')]
        .map(({ dataset }) => dataset['carpeta'])
        .sort();
    const origenes = (): Set<string> =>
      new Set(
        [...elemento().querySelectorAll<SVGElement>('path[data-flecha]')].map(
          ({ dataset }) => (JSON.parse(dataset['flecha'] ?? '') as [Id, Id])[0],
        ),
      );

    it('al empezar van juntas, y separarlas hace otro mapa y quita el de antes', async () => {
      await poner({ vista: VISTA });
      const [primero] = mapas();
      expect(figuras()).toContain(SERVICIO);
      expect(figuras()).not.toContain(CLASE);
      await poner({ filtros: separadas });
      expect(mapas()).toHaveLength(1);
      expect(mapas()[0]).not.toBe(primero);
      expect(figuras()).toContain(CLASE);
      expect(resumenes.at(-1)).toMatchObject({
        ficheros: { seVen: 11, total: 156 },
        carpetas: { total: 46 },
      });
    });

    it('otro filtro no hace otro mapa', async () => {
      const [primero] = mapas();
      await poner({ filtros: { ...FILTROS_AL_ABRIR, quienLoUsa: true } });
      expect(mapas()[0]).toBe(primero);
    });

    it('al ir y volver se conservan las carpetas abiertas y cerradas', async () => {
      await poner({ vista: VISTA });
      const alEmpezar = abiertas();
      // La interfaz está en una carpeta que la vista no abre: sin ella no se vería
      expect(alEmpezar).toContain('back/territorio/domain/repository');
      await pulsar('[data-accion="cerrar"][data-carpeta="front/shared/ui"]');
      const juntas = abiertas();
      expect(juntas).toEqual(alEmpezar.filter((id) => id !== 'front/shared/ui'));

      await poner({ filtros: separadas });
      expect(abiertas()).toContain(IMPL);
      expect(abiertas()).toEqual(VISTA.abiertas.filter((id) => id !== 'front/shared/ui').sort());
      await poner({ filtros: FILTROS_AL_ABRIR });
      expect(abiertas()).toEqual(juntas);
    });

    it('al juntar desde una vista abierta por separado, se abre lo que hace falta para ver la interfaz', async () => {
      await poner({ vista: VISTA, filtros: separadas });
      await poner({ filtros: FILTROS_AL_ABRIR });
      expect(figuras()).toContain('back/territorio/domain/repository/MunicipioRepository');
    });

    it('una implementación seleccionada pasa a su interfaz y, si la vista solo la tiene a ella, vuelve', async () => {
      await poner({ vista: VISTA, filtros: separadas });
      await pulsar(`[data-id="${CLASE}"]`);
      expect(origenes()).toContain(CLASE);
      await poner({ filtros: FILTROS_AL_ABRIR });
      await pulsar(`[data-id="${SERVICIO}"]`);
      // Era el segundo clic: ya estaba seleccionada
      expect(codigos).toEqual([SERVICIO]);
      await poner({ filtros: separadas });
      expect(figuras()).not.toContain(SERVICIO);
      expect(origenes()).toContain(CLASE);
      await pulsar(`[data-id="${CLASE}"]`);
      expect(codigos).toEqual([SERVICIO, CLASE]);
    });

    it('una interfaz que se ve en los dos casos sigue seleccionada', async () => {
      const api = 'back/territorio/controller/MunicipioHttpApi';
      await poner({ vista: VISTA });
      await pulsar(`[data-id="${api}"]`);
      await poner({ filtros: separadas });
      await pulsar(`[data-id="${api}"]`);
      expect(codigos).toEqual([api]);
    });

    it('conserva el paso marcado', async () => {
      await poner({ vista: VISTA });
      await pulsar('[data-rotulo="front/api/municipio"][data-paso]');
      const paso = resumenes.at(-1)?.paso;
      expect(paso).toBeTruthy();
      for (const filtros of [separadas, FILTROS_AL_ABRIR]) {
        await poner({ filtros });
        expect(resumenes.at(-1)?.paso).toEqual(paso);
        expect(elemento().querySelectorAll('[data-actual]')).toHaveLength(1);
      }
    });

    it('conserva el acercamiento a una carpeta', async () => {
      await pulsar('[data-id="front/features/territorio"]');
      const entero = dibujo();
      await pulsar('[data-accion="centrar"]');
      const cerca = dibujo();
      await poner({ filtros: separadas });
      const cercaSeparadas = dibujo();
      visor.componentInstance.encuadrar();
      await visor.whenStable();
      expect(dibujo() === cercaSeparadas).toBe(false);
      await pulsar('[data-accion="centrar"]');
      expect(dibujo() === cercaSeparadas).toBe(true);
      await poner({ filtros: FILTROS_AL_ABRIR });
      expect(dibujo() === cerca).toBe(true);
      expect(cerca === entero).toBe(false);
    });

    it('una carpeta de implementaciones seleccionada y centrada se olvida, sin avisos', async () => {
      const consola = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await poner({ vista: VISTA });
      const juntas = dibujo();
      await poner({ filtros: separadas });
      await pulsar(`[data-id="${IMPL}"]`);
      await pulsar(`[data-accion="centrar"][data-carpeta="${IMPL}"]`);
      await poner({ filtros: FILTROS_AL_ABRIR });
      expect(dibujo() === juntas).toBe(true);
      expect(consola).not.toHaveBeenCalled();
    });

    it('con la carpeta de las implementaciones oculta, la interfaz se sigue viendo', async () => {
      await poner({ vista: VISTA, filtros: { ...separadas, carpetasOcultas: [IMPL] } });
      expect(figuras()).not.toContain(CLASE);
      await poner({ filtros: { ...FILTROS_AL_ABRIR, carpetasOcultas: [IMPL] } });
      expect(figuras()).toContain(SERVICIO);
      expect(resumenes.at(-1)?.ficheros.seVen).toBe(10);
    });

    it('cambiar a la vez de vista empieza de nuevo', async () => {
      await pulsar('[data-id="front/features/territorio"]');
      await poner({ vista: VISTA, filtros: separadas });
      expect(abiertas()).toEqual([...VISTA.abiertas].sort());
    });
  });

  // (−) sale en cada carpeta abierta que hay en el mapa
  it.each([null, ...EJEMPLO.vistas])(
    'las carpetas expandidas son las que salen abiertas en el mapa: $nombre',
    async (vista) => {
      for (const filtros of [
        FILTROS_AL_ABRIR,
        { ...FILTROS_AL_ABRIR, implementaciones: true },
        { ...FILTROS_AL_ABRIR, version: 'antes' as const },
        { ...FILTROS_AL_ABRIR, carpetasOcultas: ['back/territorio'] },
        { ...FILTROS_AL_ABRIR, estados: ['cambiado' as const] },
      ]) {
        await poner({ vista, filtros });
        expect(resumenes.at(-1)?.carpetas.abiertas).toBe(
          elemento().querySelectorAll('[data-accion="cerrar"]').length,
        );
      }
    },
  );

  it('con otro grafo hace otro mapa y quita el de antes', async () => {
    const [primero] = mapas();
    const soloFront = EJEMPLO.nodos.filter(({ id }) => /^front(\/|$)/.test(id));
    const ids = new Set(soloFront.map(({ id }) => id));
    await poner({
      grafo: {
        ...EJEMPLO,
        nodos: soloFront,
        relaciones: EJEMPLO.relaciones.filter(({ de, a }) => ids.has(de) && ids.has(a)),
        vistas: [],
      },
    });
    expect(mapas()).toHaveLength(1);
    expect(mapas()[0]).not.toBe(primero);
    expect(figuras()).toContain('front');
    expect(figuras()).not.toContain('back');
  });
});
