import ejemplo from '../../../../../../../../example/grafo.json';
import {
  crearArbol,
  FORMATO,
  type Arbol,
  type Grafo,
  type Id,
  type IdEstado,
  type Nodo,
  type Paso,
  type Vista,
} from '../../../../../../../grafo/index.ts';
import { crearVisualizador, type EstadoMapa } from '../../../../../../../visualizador/index.ts';
import { estadoDeMapa, estadoVisorAlEmpezar, grafoDelMapa } from './estado-mapa';
import { FILTROS_AL_ABRIR, type EstadoVisor, type Filtros } from './tipos';

const TODOS: IdEstado[] = ['nuevo', 'cambiado', 'receta', 'igual', 'borrado'];

const carpeta = (id: Id, padre: Id | null): Nodo => ({
  id,
  padre,
  nombre: id,
  en: 'ambas',
  clase: 'carpeta',
});
const pieza = (id: Id, padre: Id, estado: IdEstado): Nodo => ({
  id,
  padre,
  nombre: id,
  en: estado === 'nuevo' ? 'ahora' : estado === 'borrado' ? 'antes' : 'ambas',
  clase: 'fichero',
  tipo: 'clase',
  estado,
  lineas: { mas: 1, menos: 0 },
  ficheros: [],
  tests: [],
});
const paso = (de: Id | null, a: Id): Paso => ({ de, a, frase: `Hasta ${a}` });

const VISTA: Vista = {
  id: 'vista',
  nombre: 'Una vista',
  grupo: 'arquitectura',
  abiertas: ['web', 'api', 'api/util'],
  visibles: ['web/pagina', 'api/servicio', 'api/viejo', 'api/util/fecha', 'api/datos/tabla'],
  flechas: [
    { de: 'web/pagina', a: 'api/servicio' },
    { de: 'api/servicio', a: 'api/util/fecha' },
    { de: 'api/viejo', a: 'api/servicio' },
  ],
  pasos: [
    paso(null, 'web/pagina'),
    paso('web/pagina', 'api/util/fecha'),
    { ...paso('api/util/fecha', 'api/servicio'), vuelta: true },
    paso('api/servicio', 'api/datos/tabla'),
  ],
  rotulos: { 'api/servicio': 'El servicio' },
};

/** Las dos raíces, `web` y `api`; `api/datos` lleva dos piezas, una en la vista y otra no. */
const PEQUENO: Grafo = {
  formato: FORMATO,
  comparacion: { titulo: 'Una rama', base: 'develop', actual: 'rama' },
  estados: TODOS.map((id) => ({ id, nombre: id, color: '#00aa00' })),
  tipos: [{ id: 'clase', nombre: 'Clase' }],
  nodos: [
    carpeta('web', null),
    pieza('web/pagina', 'web', 'nuevo'),
    carpeta('api', null),
    pieza('api/servicio', 'api', 'cambiado'),
    pieza('api/viejo', 'api', 'borrado'),
    carpeta('api/util', 'api'),
    pieza('api/util/fecha', 'api/util', 'receta'),
    carpeta('api/datos', 'api'),
    pieza('api/datos/tabla', 'api/datos', 'igual'),
    pieza('api/datos/modelo', 'api/datos', 'nuevo'),
  ],
  relaciones: [],
  ficheros: {},
  pantallas: [],
  vistas: [VISTA],
  avisos: [],
  fuera: [],
};
const ARBOL = crearArbol(PEQUENO);

const EJEMPLO = ejemplo as unknown as Grafo;
const ARBOL_EJEMPLO = crearArbol(EJEMPLO);

const sacar =
  (grafo: Grafo, arbol: Arbol) =>
  (
    vista: Vista | null,
    filtros: Partial<Filtros> = {},
    visor: Partial<EstadoVisor> = {},
  ): EstadoMapa =>
    estadoDeMapa(
      grafo,
      arbol,
      vista,
      { ...FILTROS_AL_ABRIR, ...filtros },
      { ...estadoVisorAlEmpezar(arbol, vista), ...visor },
    );
const estado = sacar(PEQUENO, ARBOL);
const estadoDelEjemplo = (idDeVista: string | null, filtros?: Partial<Filtros>): EstadoMapa => {
  const vista = EJEMPLO.vistas.find(({ id }) => id === idDeVista) ?? null;
  if (idDeVista !== null && !vista) throw new Error(`El ejemplo no tiene la vista «${idDeVista}»`);
  return sacar(EJEMPLO, ARBOL_EJEMPLO)(vista, filtros);
};

describe('estadoVisorAlEmpezar', () => {
  it('en una vista, abre sus carpetas', () => {
    expect(estadoVisorAlEmpezar(ARBOL, VISTA)).toEqual({
      abiertas: ['web', 'api', 'api/util'],
      seleccionado: null,
      pasoActual: null,
      bajoElRaton: null,
      encuadre: 'todo',
    });
  });

  it('en todo el código, solo las raíces', () => {
    expect(estadoVisorAlEmpezar(ARBOL, null).abiertas).toEqual(['api', 'web']);
  });
});

describe('estadoDeMapa', () => {
  it('en todo el código salen todas las piezas menos las que no cambian, también las borradas', () => {
    expect(estado(null)).toEqual({
      version: 'ahora',
      lectura: 'dependencia',
      abiertas: ['api', 'web'],
      visibles: ['api/datos/modelo', 'api/servicio', 'api/util/fecha', 'api/viejo', 'web/pagina'],
      apagados: [],
      seleccionado: null,
      flechas: [],
      resaltado: null,
      extra: [],
      pasos: [],
      pasoActual: null,
      rotulos: {},
      marcas: {},
      encuadre: 'todo',
      compacto: false,
    });
  });

  it('en una vista salen sus piezas, sus flechas, sus pasos y sus rótulos', () => {
    const { visibles, extra, pasos, rotulos } = estado(VISTA, { estados: TODOS });
    expect(visibles).toEqual([...VISTA.visibles].sort());
    expect(extra).toEqual(VISTA.flechas.map((flecha) => ({ ...flecha, papel: 'acompaña' })));
    expect(pasos).toEqual(VISTA.pasos.map(({ de, a, vuelta }) => ({ de, a, vuelta })));
    expect(rotulos).toEqual({ 'api/servicio': 'El servicio' });
  });

  it('pasa lo propio del visor', () => {
    const propio = {
      abiertas: ['api'],
      seleccionado: 'api',
      pasoActual: 1,
      encuadre: ['api'],
    };
    expect(estado(VISTA, {}, propio)).toMatchObject(propio);
  });

  describe('los filtros', () => {
    it.each(TODOS)('sin marcar «%s», se van las piezas de ese estado y ninguna más', (quitado) => {
      const { visibles } = estado(null, { estados: TODOS.filter((id) => id !== quitado) });
      const quedan = ARBOL.piezas('').filter((id) => ARBOL.pieza(id).estado !== quitado);
      expect(visibles).toEqual(quedan);
    });

    it('sin ningún estado marcado, no sale nada', () => {
      expect(estado(null, { estados: [] }).visibles).toEqual([]);
    });

    it('la versión cambia, y las piezas son las mismas', () => {
      const antes = estado(VISTA, { version: 'antes' });
      expect(antes).toEqual({ ...estado(VISTA), version: 'antes' });
      expect(antes.visibles).toContain('api/viejo');
      expect(antes.visibles).toContain('web/pagina');
    });

    it.each([
      [true, false, [{ de: ['api'], a: null }]],
      [false, true, [{ de: null, a: ['api'] }]],
      [
        true,
        true,
        [
          { de: ['api'], a: null },
          { de: null, a: ['api'] },
        ],
      ],
      [false, false, []],
    ])(
      'con «Lo que usa» a %s y «Quién lo usa» a %s, las flechas de lo seleccionado y de lo de debajo del ratón',
      (loQueUsa, quienLoUsa, grupos) => {
        const filtros = { loQueUsa, quienLoUsa };
        const seleccion = estado(VISTA, filtros, { seleccionado: 'api' });
        expect(seleccion.flechas).toEqual(grupos);
        expect(seleccion.resaltado).toBeNull();
        const raton = estado(VISTA, filtros, { bajoElRaton: 'api' });
        expect(raton.flechas).toEqual([]);
        expect(raton.resaltado).toEqual({ ids: ['api'], flechas: grupos });
      },
    );

    it('una carpeta oculta se lleva todo lo de dentro', () => {
      expect(estado(null, { carpetasOcultas: ['api'] }).visibles).toEqual(['web/pagina']);
    });

    it('una carpeta oculta que el grafo no tiene no cambia nada', () => {
      expect(estado(VISTA, { carpetasOcultas: ['otra'] })).toEqual(estado(VISTA));
    });

    it('un filtro gana a la vista, y se lleva también sus flechas', () => {
      const { visibles, extra } = estado(VISTA, { carpetasOcultas: ['api/util'] });
      expect(visibles).toEqual(['api/servicio', 'api/viejo', 'web/pagina']);
      expect(extra).toEqual([
        { de: 'web/pagina', a: 'api/servicio', papel: 'acompaña' },
        { de: 'api/viejo', a: 'api/servicio', papel: 'acompaña' },
      ]);
    });
  });

  describe('los pasos, con un filtro', () => {
    it('si quita el origen, el paso se queda sin él', () => {
      const { pasos } = estado(VISTA, { carpetasOcultas: ['api/util'] });
      expect(pasos[2]).toEqual({ de: null, a: 'api/servicio', vuelta: true });
    });

    it('si quita el destino del marcado, deja de estarlo', () => {
      const filtros = { carpetasOcultas: ['api/util'] };
      expect(estado(VISTA, filtros, { pasoActual: 1 }).pasoActual).toBeNull();
      expect(estado(VISTA, filtros, { pasoActual: 2 }).pasoActual).toBe(2);
    });
  });

  describe('con el ejemplo', () => {
    it.each([
      [null, 92],
      ['listado-por-paginas', 11],
    ])('en %s se ven %i ficheros', (vista, cuantos) => {
      expect(estadoDelEjemplo(vista).visibles).toHaveLength(cuantos);
    });

    it('tiene las piezas de cada estado que dicen los filtros', () => {
      const cuantas = (id: IdEstado) => estadoDelEjemplo(null, { estados: [id] }).visibles?.length;
      expect(TODOS.map(cuantas)).toEqual([25, 20, 47, 64, 0]);
    });

    it('pone las letras de las zonas en el orden de la pantalla', () => {
      expect(estadoDelEjemplo('listado-por-paginas').marcas).toEqual({
        'front/shared/ui/paginador': 'A',
        'front/features/territorio/provincia/provincia-selector': 'B',
        'front/shared/ui/campo-edicion': 'C',
      });
    });

    it('en una vista de pantalla, marca además la página', () => {
      expect(estadoDelEjemplo('pantalla-comunidad').marcas).toEqual({
        'front/features/territorio/provincia/provincia-tabla': 'A',
        'front/features/territorio/comunidad-autonoma/comunidad-autonoma-formulario': 'B',
        'front/features/territorio/provincia/provincia-detalle': 'C',
        'front/features/territorio/comunidad-autonoma/comunidad-autonoma-detalle': '▣',
      });
    });
  });
});

describe('en el visualizador', () => {
  let contenedor: HTMLElement;

  // Lo que necesita para pintar y jsdom no tiene
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 1600, 900),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: (texto: string) => ({ width: texto.length * 7 }),
    } as unknown as RenderingContext);
    contenedor = document.createElement('div');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Dónde está lo pintado y el texto de cada rótulo, y lo que ha salido en la consola. */
  function pintar(grafo: Grafo, queSeVe: EstadoMapa) {
    const consola = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const mapa = crearVisualizador(contenedor, grafo, () => {});
    mapa.mostrar(queSeVe);
    const rotulos = [...contenedor.querySelectorAll<SVGElement>('[data-rotulo]')];
    const pintado = {
      dibujo: contenedor.innerHTML,
      pasos: Object.fromEntries(
        rotulos.flatMap(({ dataset }) =>
          dataset['paso'] === undefined ? [] : [[dataset['rotulo'], Number(dataset['paso'])]],
        ),
      ),
      avisos: consola.mock.calls.length,
    };
    mapa.destruir();
    return pintado;
  }

  it.each([
    ['abierta', ['web', 'api', 'api/util', 'api/datos']],
    ['cerrada', ['web', 'api']],
  ])(
    'un paso cuyo destino quita un filtro no sale y los demás conservan su número, con su carpeta %s',
    (_, abiertas) => {
      // `api/datos` se ve por su otra pieza: el paso no puede quedarse en ella
      const todas = { ...VISTA, visibles: [...ARBOL.piezas('')] };
      const pasos = [
        ...VISTA.pasos.slice(0, 1),
        paso('web/pagina', 'api/datos/tabla'),
        VISTA.pasos[2],
      ];
      const queSeVe = estado({ ...todas, pasos }, {}, { abiertas });
      const pintado = pintar(grafoDelMapa(PEQUENO), queSeVe);
      expect(pintado.pasos).toEqual({ 'web/pagina': 0, 'api/servicio': 2 });
      expect(pintado.avisos).toBe(0);
    },
  );

  it.each([null, ...EJEMPLO.vistas.map(({ id }) => id)])(
    'lo que se añade al grafo no cambia el dibujo de %s',
    (vista) => {
      const queSeVe = estadoDelEjemplo(vista, { estados: TODOS });
      const { dibujo, avisos } = pintar(grafoDelMapa(EJEMPLO), queSeVe);
      expect(dibujo.length).toBeGreaterThan(1000);
      expect(dibujo === pintar(EJEMPLO, queSeVe).dibujo).toBe(true);
      expect(avisos).toBe(0);
    },
  );
});
