import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';

import ejemplo from '../../../../../../../../example/grafo.json';
import { FORMATO, type Grafo, type Vista } from '../../../../../../../grafo/index.ts';
import { CLAVE } from '../../../../core/carpetas-ocultas/carpetas-ocultas-service';
import { provideIconos } from '../../../../core/iconos/iconos';
import { pulsarEnElMapa, simularNavegador } from '../../componentes/visor/mapa-en-jsdom.apoyo';
import { Mapa } from './mapa';

const vista = (id: string, nombre: string, grupo: Vista['grupo']): Vista => ({
  id,
  nombre,
  grupo,
  abiertas: [],
  visibles: [],
  flechas: [],
  pasos: [],
});

const grafoCon = (vistas: Vista[]): Grafo => ({
  formato: FORMATO,
  comparacion: { titulo: 'Una rama', base: 'develop', actual: 'rama' },
  estados: [],
  tipos: [],
  nodos: [],
  relaciones: [],
  ficheros: {},
  pantallas: [],
  vistas,
  avisos: [],
  fuera: [],
});

describe('Mapa', () => {
  let pagina: ComponentFixture<Mapa>;

  simularNavegador();
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideIconos()] });
  });
  // Las carpetas ocultas se recuerdan: sin esto, llegarían a los demás tests
  afterEach(() => localStorage.clear());

  const abrir = (vistas: Vista[]): Promise<void> => abrirGrafo(grafoCon(vistas));
  async function abrirGrafo(grafo: Grafo): Promise<void> {
    pagina = TestBed.createComponent(Mapa);
    pagina.componentRef.setInput('grafo', grafo);
    await pagina.whenStable();
  }

  const elemento = (): HTMLElement => pagina.nativeElement as HTMLElement;
  const opciones = (): HTMLElement[] => [
    ...elemento().querySelectorAll<HTMLElement>('hc-menu-lateral button'),
  ];
  const nombres = (): (string | undefined)[] => opciones().map((o) => o.textContent?.trim());
  const marcada = (): string | undefined =>
    elemento().querySelector('[aria-pressed="true"]')?.textContent?.trim();
  const barra = (): string | undefined =>
    elemento().querySelector('.c-barra-estado__vista')?.textContent?.trim();
  const datos = (): string[] =>
    [...elemento().querySelectorAll('.c-barra-estado__dato, .c-barra-estado__paso')].map((dato) =>
      dato.textContent.replace(/\s+/g, ' ').trim(),
    );

  const figuras = (): (string | undefined)[] =>
    [...elemento().querySelectorAll<SVGElement>('hc-visor [data-id]')].map(
      ({ dataset }) => dataset['id'],
    );
  const flechas = (): [string, string][] =>
    [...elemento().querySelectorAll<SVGElement>('hc-visor path[data-flecha]')].map(
      ({ dataset }) => JSON.parse(dataset['flecha'] ?? '') as [string, string],
    );
  const filtro = (panel: string, nombre: string): HTMLInputElement =>
    [...elemento().querySelectorAll<HTMLInputElement>(`${panel} input`)].find(
      ({ labels }) => labels?.[0]?.textContent?.trim() === nombre,
    ) as HTMLInputElement;
  async function filtrar(panel: string, nombre: string): Promise<void> {
    filtro(panel, nombre).click();
    await pagina.whenStable();
  }
  async function elegir(nombre: string): Promise<void> {
    opciones()
      .find((o) => o.textContent?.trim() === nombre)
      ?.click();
    await pagina.whenStable();
  }

  it('dice qué se compara', async () => {
    await abrir([]);
    expect(elemento().querySelector('hc-cabecera')?.textContent).toContain('Una rama');
  });

  it('sin vistas, el menú tiene solo «Todo el código», ya elegida', async () => {
    await abrir([]);
    expect(nombres()).toEqual(['Todo el código']);
    expect(marcada()).toBe('Todo el código');
    expect(barra()).toBe('Vista: Todo el código');
  });

  it('con vistas, van después y en el orden del grafo, sin mirar su grupo', async () => {
    await abrir([
      vista('z', 'Zeta', 'pantalla'),
      vista('a', 'Alfa', 'arquitectura'),
      vista('m', 'Eme', 'pantalla'),
    ]);
    expect(nombres()).toEqual(['Todo el código', 'Zeta', 'Alfa', 'Eme']);
    expect(marcada()).toBe('Todo el código');
  });

  it('elegir una la marca y su nombre sale en la barra, y se puede volver', async () => {
    await abrir([vista('z', 'Zeta', 'pantalla'), vista('a', 'Alfa', 'arquitectura')]);
    opciones()[2].click();
    await pagina.whenStable();
    expect(marcada()).toBe('Alfa');
    expect(barra()).toBe('Vista: Alfa');
    opciones()[0].click();
    await pagina.whenStable();
    expect(marcada()).toBe('Todo el código');
  });

  it('el mapa va en el centro, y no con los filtros', async () => {
    await abrir([]);
    expect(elemento().querySelector('main hc-visor')).not.toBeNull();
    expect(elemento().querySelector('aside hc-visor')).toBeNull();
  });

  it('elegir una vista cambia el mapa, y al volver sale como al abrir', async () => {
    await abrirGrafo(ejemplo as unknown as Grafo);
    const alAbrir = figuras();
    expect(alAbrir).toContain('front/features/territorio');
    await elegir('Listado por páginas');
    expect(figuras()).not.toEqual(alAbrir);
    await elegir('Todo el código');
    expect(figuras()).toEqual(alAbrir);
  });

  it('una carpeta que se oculta en el mapa desaparece, y sigue oculta en las demás vistas', async () => {
    const carpeta = 'back/territorio/persistence';
    await abrirGrafo(ejemplo as unknown as Grafo);
    await elegir('Listado por páginas');
    expect(figuras()).toContain(carpeta);

    await pulsarEnElMapa(pagina, `[data-id="${carpeta}"]`);
    await pulsarEnElMapa(pagina, '[data-accion="esconder"]');
    expect(figuras()).not.toContain(carpeta);
    await elegir('Todo el código');
    await elegir('Listado por páginas');
    expect(figuras()).not.toContain(carpeta);
    expect(figuras()).toContain('back');
  });

  it('el segundo clic en un edificio abre su código, y al cerrarlo el mapa sigue igual', async () => {
    await abrirGrafo(ejemplo as unknown as Grafo);
    await elegir('Listado por páginas');
    const pulsar = (): Promise<void> =>
      pulsarEnElMapa(pagina, '[data-id="back/territorio/domain/service/MunicipioService"]');
    const dialogo = (): Element | null => document.querySelector('hc-dialogo-codigo');
    await pulsar();
    expect(dialogo()).toBeNull();
    const antes = figuras();
    await pulsar();
    expect(dialogo()?.querySelector('h2')?.textContent).toBe('MunicipioService');
    TestBed.inject(MatDialog).closeAll();
    await vi.waitFor(() => expect(dialogo()).toBeNull());
    expect(figuras()).toEqual(antes);
  });

  describe('la barra de estado', () => {
    beforeEach(() => abrirGrafo(ejemplo as unknown as Grafo));

    it('dice lo que se ve, y cambia con la vista, con los filtros y con el mapa', async () => {
      expect(datos()).toEqual([
        '80 de 138 ficheros',
        'Altura total: 12.094 líneas',
        '2 de 43 carpetas expandidas',
        '0 carpetas ocultas',
      ]);
      await pulsarEnElMapa(pagina, '[data-id="front/api"]');
      expect(datos()[2]).toBe('3 de 43 carpetas expandidas');
      await filtrar('hc-panel-carpetas', 'territorio');
      expect(datos()[3]).toBe('1 carpeta oculta');
      await filtrar('hc-panel-carpetas', 'territorio');
      await elegir('Listado por páginas');
      expect(datos()[0]).toBe('10 de 138 ficheros');
    });

    it('con «Implementaciones», los números son los de todas por separado, y se puede volver', async () => {
      const alAbrir = datos();
      await filtrar('hc-panel-java', 'Implementaciones');
      expect(datos()).toEqual([
        '92 de 156 ficheros',
        'Altura total: 12.094 líneas',
        '2 de 46 carpetas expandidas',
        '0 carpetas ocultas',
      ]);
      await filtrar('hc-panel-java', 'Implementaciones');
      expect(datos()).toEqual(alAbrir);
    });

    it('pulsar un paso saca su número y su frase, y el fondo los quita', async () => {
      await elegir('Listado por páginas');
      await pulsarEnElMapa(pagina, '[data-rotulo="front/api/municipio"]');
      const vista = (ejemplo as unknown as Grafo).vistas.find(
        ({ id }) => id === 'listado-por-paginas',
      );
      const k = vista?.pasos.findIndex(({ a }) => a === 'front/api/municipio') ?? -1;
      expect(datos()[4]).toBe(`Paso ${k + 1}: ${vista?.pasos[k].frase}`);
      await pulsarEnElMapa(pagina, 'svg');
      expect(datos()).toHaveLength(4);
    });

    it('«Ver todo» vuelve a enseñar el mapa entero', async () => {
      const mapa = (): string => elemento().querySelector('.c-visor svg')?.innerHTML ?? '';
      const entero = mapa();
      elemento()
        .querySelector('.c-visor svg')
        ?.dispatchEvent(new WheelEvent('wheel', { deltaY: -300, clientX: 50, clientY: 50 }));
      await pagina.whenStable();
      expect(mapa() === entero).toBe(false);
      elemento().querySelector<HTMLButtonElement>('hc-barra-estado button')?.click();
      await pagina.whenStable();
      expect(mapa() === entero).toBe(true);
    });
  });

  describe('ocultar carpetas', () => {
    const DENTRO = 'back/territorio/persistence';
    const OTRA = 'otro-proyecto/util';

    const guardar = (...ids: string[]): void => localStorage.setItem(CLAVE, JSON.stringify(ids));
    const guardadas = (): unknown => JSON.parse(localStorage.getItem(CLAVE) ?? 'null');
    /** Las marcadas del panel que se ven, sin las apagadas, que son las de dentro de otra. */
    const marcadas = (): (string | null)[] =>
      [...elemento().querySelectorAll<HTMLElement>('hc-panel-carpetas [role="treeitem"]')]
        .filter((n) => n.querySelector('input:checked:not(:disabled)'))
        .map((n) => n.getAttribute('aria-label'));
    async function abrirEjemplo(): Promise<void> {
      await abrirGrafo(ejemplo as unknown as Grafo);
      await elegir('Listado por páginas');
    }

    it('marcarla en el panel la quita del mapa, y al desmarcarla vuelve', async () => {
      await abrirEjemplo();
      const antes = figuras();
      await filtrar('hc-panel-carpetas', 'territorio');
      expect(figuras()).not.toContain('back/territorio');
      expect(figuras()).not.toContain(DENTRO);
      expect(guardadas()).toEqual(['back/territorio']);
      await filtrar('hc-panel-carpetas', 'territorio');
      expect(figuras()).toEqual(antes);
      expect(guardadas()).toEqual([]);
    });

    it('ocultarla en el mapa la marca en el panel, desplegado hasta ella', async () => {
      await abrirEjemplo();
      expect(filtro('hc-panel-carpetas', 'persistence')).toBeUndefined();
      await pulsarEnElMapa(pagina, `[data-id="${DENTRO}"]`);
      await pulsarEnElMapa(pagina, '[data-accion="esconder"]');
      expect(marcadas()).toEqual(['persistence']);
      expect(guardadas()).toEqual([DENTRO]);
    });

    it('las recordadas ya no salen al abrir, y las que esta página no tiene se conservan', async () => {
      guardar(OTRA, 'back/territorio', 'front/api/municipio');
      await abrirEjemplo();
      expect(figuras()).not.toContain('back/territorio');
      // Aquí es un fichero, y no una carpeta
      expect(figuras()).toContain('front/api/municipio');
      expect(marcadas()).toEqual(['territorio']);
      await filtrar('hc-panel-carpetas', 'territorio');
      expect(figuras()).toContain('back/territorio');
      expect(guardadas()).toEqual([OTRA, 'front/api/municipio']);
    });

    it('al desmarcar una, sigue oculta la de dentro que también estaba marcada', async () => {
      guardar(DENTRO);
      await abrirEjemplo();
      await filtrar('hc-panel-carpetas', 'back');
      expect(figuras()).not.toContain('back');
      expect(guardadas()).toEqual([DENTRO, 'back']);
      await filtrar('hc-panel-carpetas', 'back');
      expect(figuras()).toContain('back/territorio');
      expect(figuras()).not.toContain(DENTRO);
    });

    it('una que solo lleva implementaciones se puede ocultar y volver a enseñar con ellas juntas', async () => {
      const impl = 'back/territorio/domain/service/impl';
      guardar(impl);
      await abrirEjemplo();
      expect(figuras()).toContain('back/territorio/domain/service/MunicipioService');
      await filtrar('hc-panel-java', 'Implementaciones');
      expect(figuras()).not.toContain(impl);
      await filtrar('hc-panel-java', 'Implementaciones');
      for (const nombre of ['territorio', 'domain', 'service']) {
        const nodo = elemento().querySelector(
          `hc-panel-carpetas [role="treeitem"][aria-label="${nombre}"]`,
        );
        nodo?.querySelector('button')?.click();
        await pagina.whenStable();
      }
      expect(marcadas()).toEqual(['impl']);
      await filtrar('hc-panel-carpetas', 'impl');
      expect(guardadas()).toEqual([]);
      await filtrar('hc-panel-java', 'Implementaciones');
      expect(figuras()).toContain(impl);
    });

    it('los demás filtros no se recuerdan', async () => {
      await abrirEjemplo();
      await filtrar('hc-panel-estado', 'Nuevo');
      await filtrar('hc-panel-version', 'Antes');
      expect(localStorage).toHaveLength(0);
    });
  });

  describe('los filtros', () => {
    const NUEVA = 'front/api/municipio';
    const CARPETA = 'front/api';

    beforeEach(async () => {
      await abrirGrafo(ejemplo as unknown as Grafo);
      await elegir('Listado por páginas');
      expect(figuras()).toContain(NUEVA);
    });

    it('un estado quita sus piezas y las vuelve a poner, y se queda al cambiar de vista', async () => {
      const antes = figuras();
      await filtrar('hc-panel-estado', 'Nuevo');
      expect(figuras()).not.toContain(NUEVA);
      await elegir('Todo el código');
      await elegir('Listado por páginas');
      expect(filtro('hc-panel-estado', 'Nuevo').checked).toBe(false);
      expect(figuras()).not.toContain(NUEVA);
      await filtrar('hc-panel-estado', 'Nuevo');
      expect(figuras()).toEqual(antes);
    });

    it('«Implementaciones» sale sin marcar, y con él cambian los números de «Estado»', async () => {
      const numeros = (): (string | null)[] =>
        [...elemento().querySelectorAll('hc-panel-estado .c-check__numero')].map(
          ({ textContent }) => textContent,
        );
      const check = filtro('hc-panel-java', 'Implementaciones');
      expect([check.checked, check.disabled]).toEqual([false, false]);
      expect(numeros()).toEqual(['23', '20', '37', '58']);
      await filtrar('hc-panel-java', 'Implementaciones');
      expect(numeros()).toEqual(['25', '20', '47', '64']);
      await filtrar('hc-panel-java', 'Implementaciones');
      expect(numeros()).toEqual(['23', '20', '37', '58']);
    });

    it('«Antes» no enseña lo nuevo, y «Después», sí', async () => {
      await filtrar('hc-panel-version', 'Antes');
      expect(figuras()).not.toContain(NUEVA);
      expect(figuras()).toContain(CARPETA);
      await filtrar('hc-panel-version', 'Después');
      expect(figuras()).toContain(NUEVA);
    });

    it('las flechas de lo seleccionado son las que dice su panel', async () => {
      await elegir('Todo el código');
      await pulsarEnElMapa(pagina, `[data-id="${CARPETA}"]`);
      const salen = (): boolean => flechas().some(([de]) => de.startsWith(CARPETA));
      const llegan = (): boolean => flechas().some(([, a]) => a.startsWith(CARPETA));
      expect([salen(), llegan()]).toEqual([true, false]);
      await filtrar('hc-panel-flechas', 'Quién lo usa');
      expect([salen(), llegan()]).toEqual([true, true]);
      await filtrar('hc-panel-flechas', 'Lo que usa');
      expect([salen(), llegan()]).toEqual([false, true]);
    });
  });
});
