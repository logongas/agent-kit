/** Lo que corre en la página de prueba: el mapa y una app mínima, que responde a cada aviso con un estado nuevo. La genera prueba.ts. */
import { crearArbol, type Grafo, type Id } from '../../grafo/index.ts';
import { estadoDeVista, lasQueTocan } from '../casos.ts';
import { crearVisualizador, type Aviso, type EstadoMapa, type Visualizador } from '../index.ts';

/** Lo que usan los tests desde fuera, en `window.prueba`. */
export interface Prueba {
  visualizador: Visualizador;
  /** El último que se ha mandado a `mostrar`. */
  estado: EstadoMapa;
  /** Todos los recibidos, en orden. */
  avisos: Aviso[];
  /** Cambia parte del estado y lo muestra. */
  poner(campos: Partial<EstadoMapa>): void;
}
declare global { interface Window { prueba: Prueba } }

const elemento = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const grafo: Grafo = JSON.parse(elemento('grafo').textContent!);
const arbol = crearArbol(grafo);
const mas = (ids: readonly Id[], otros: readonly Id[]): Id[] => [...new Set([...ids, ...otros])];
const menos = (ids: readonly Id[], otros: readonly Id[]): Id[] => ids.filter(id => !otros.includes(id));

// --- La app mínima ---

function responder(aviso: Aviso): Partial<EstadoMapa> {
  const { abiertas, visibles } = prueba.estado;
  switch (aviso.accion) {
    case 'pulsar': {
      const { id } = aviso;
      if (id === null) return { seleccionado: null, flechas: [] };
      return { seleccionado: id, flechas: lasQueTocan(id), abiertas: arbol.esCarpeta(id) ? mas(abiertas, [id]) : abiertas };
    }
    case 'pasar': return { resaltado: aviso.id === null ? null : { ids: [aviso.id], flechas: lasQueTocan(aviso.id) } };
    case 'abrir': return { abiertas: mas(abiertas, [aviso.id]) };
    case 'cerrar': return { abiertas: menos(abiertas, [aviso.id]) };
    case 'centrar': return { flechas: lasQueTocan(aviso.id), encuadre: [aviso.id] };
    case 'esconder': return { visibles: menos(visibles ?? arbol.piezas(''), arbol.piezas(aviso.id)) };
    case 'pulsar-paso': return { pasoActual: aviso.paso };
    case 'pulsar-flecha': return {};
  }
}

const prueba: Prueba = window.prueba = {
  visualizador: crearVisualizador(elemento('mapa'), grafo, aviso => {
    prueba.avisos.push(aviso);
    prueba.poner(responder(aviso));
  }),
  estado: estadoDeVista(grafo, null),
  avisos: [],
  poner(campos) {
    prueba.estado = { ...prueba.estado, ...campos };
    prueba.visualizador.mostrar(prueba.estado);
    ponerControles();
  },
};

// --- Los controles ---

const vista = elemento<HTMLSelectElement>('vista'), version = elemento<HTMLSelectElement>('version');
const lectura = elemento<HTMLSelectElement>('lectura');
const comparar = elemento<HTMLInputElement>('comparar'), compacto = elemento<HTMLInputElement>('compacto');
const vistaElegida = () => grafo.vistas.find(v => v.id === vista.value);

function ponerControles(): void {
  const { estado } = prueba;
  version.value = estado.version;
  lectura.value = estado.lectura;
  compacto.checked = estado.compacto;
  comparar.checked = estado.extra.some(f => f.papel === 'comparar');
  comparar.disabled = !vistaElegida()?.comparar;
}

/** Añade al mapa el camino de «Comparar con…», con las carpetas que le hacen falta, o lo quita. */
function conComparar(si: boolean): Partial<EstadoMapa> {
  const v = vistaElegida();
  if (!v?.comparar) return {};
  const { abiertas, visibles, extra } = prueba.estado, cambiar = si ? mas : menos;
  const carpetas = v.comparar.visibles.flatMap(id => arbol.ruta(id)).filter(arbol.esCarpeta);
  return {
    abiertas: cambiar(abiertas, menos(carpetas, v.abiertas)),
    visibles: visibles && cambiar(visibles, menos(v.comparar.visibles, v.visibles)),
    extra: [...extra.filter(f => f.papel !== 'comparar'), ...(si ? v.comparar.flechas : []).map(f => ({ ...f, papel: 'comparar' as const }))],
  };
}

vista.append(new Option('Todo', ''), ...grafo.vistas.map(v => new Option(v.nombre, v.id)));
vista.onchange = () => {
  const { version, lectura, compacto } = prueba.estado;
  prueba.poner(estadoDeVista(grafo, vista.value || null, { version, lectura, compacto }));
};
version.onchange = () => prueba.poner({ version: version.value as EstadoMapa['version'] });
lectura.onchange = () => prueba.poner({ lectura: lectura.value as EstadoMapa['lectura'] });
comparar.onchange = () => prueba.poner(conComparar(comparar.checked));
compacto.onchange = () => prueba.poner({ compacto: compacto.checked });
elemento('encuadrar').onclick = () => prueba.visualizador.encuadrar();

prueba.poner({});
