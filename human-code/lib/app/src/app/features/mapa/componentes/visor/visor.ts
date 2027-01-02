import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import {
  crearArbol,
  type Arbol,
  type Grafo,
  type Id,
  type Vista,
} from '../../../../../../../grafo/index.ts';
import {
  crearVisualizador,
  type Aviso,
  type Visualizador,
} from '../../../../../../../visualizador/index.ts';
import type { ResumenMapa } from '../../../../shared/common/barra-estado/resumen-mapa';
import { estadoDeMapa, estadoVisorAlEmpezar, grafoDelMapa } from './estado-mapa';
import { grafoQueSeVe, sustitutasDe } from './fundir';
import { pasarAOtroGrafo } from './pasar-a-otro-grafo';
import { responder } from './responder';
import { resumenDeMapa } from './resumen-mapa';
import type { EstadoVisor, Filtros } from './tipos';

/** De qué se sacó lo propio del visor la última vez, y cómo está ahora. */
interface Previa {
  readonly source: {
    readonly elegido: { readonly grafo: Grafo; readonly vista: Vista | null };
    readonly visto: { readonly grafo: Grafo; readonly arbol: Arbol; readonly vista: Vista | null };
  };
  readonly value: EstadoVisor;
}

/**
 * El mapa. Es lo único de la app que conoce el visualizador: le dice qué se ve según la vista y los filtros, y responde a
 * lo que se pulsa en él.
 */
@Component({
  selector: 'hc-visor',
  templateUrl: './visor.html',
  styleUrl: './visor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Visor {
  /** El original. Las implementaciones se juntan aquí con su interfaz, según `filtros`. */
  readonly grafo = input.required<Grafo>();
  /** Con `null`, todo el código. */
  readonly vista = input.required<Vista | null>();
  readonly filtros = input.required<Filtros>();

  /** Se ha pulsado un fichero que ya estaba seleccionado. Si es una interfaz, puede llevar fundidas sus implementaciones. */
  readonly abrirCodigo = output<Id>();
  /** Se ha pulsado (✕) en una carpeta. Sigue en el mapa hasta que llega en `filtros.carpetasOcultas`. */
  readonly ocultarCarpeta = output<Id>();
  /** Lo que enseña la barra de estado: al empezar y cada vez que cambia. */
  readonly resumen = output<ResumenMapa>();

  private readonly contenedor = viewChild.required<ElementRef<HTMLElement>>('contenedor');
  private readonly mapa = signal<Visualizador | null>(null);

  private readonly sustitutas = computed(() => sustitutasDe(this.grafo()));
  private readonly grafoVisto = computed(() =>
    grafoQueSeVe(this.grafo(), this.filtros().implementaciones),
  );
  /** Lo que se ve, todo del mismo grafo: la vista elegida también es la de ese. */
  private readonly visto = computed(() => {
    const grafo = this.grafoVisto();
    const elegida = this.vista();
    const vista = elegida && (grafo.vistas.find(({ id }) => id === elegida.id) ?? elegida);
    return { grafo, arbol: crearArbol(grafo), vista };
  });
  /** Al cambiar, lo propio del visor vuelve al principio. Los filtros no están: con ellos se queda como estaba. */
  private readonly elegido = computed(() => ({ grafo: this.grafo(), vista: this.vista() }));
  private readonly propio = linkedSignal({
    source: () => ({ elegido: this.elegido(), visto: this.visto() }),
    computation: ({ elegido, visto }, previa?: Previa): EstadoVisor => {
      const { grafo, arbol, vista } = visto;
      if (previa?.source.elegido !== elegido) return estadoVisorAlEmpezar(arbol, vista);
      // Lo mismo, con las implementaciones juntas o separadas
      const { value, source } = previa;
      // Sin seguirlos: cambiar otro filtro no es pasar a otro grafo
      const filtros = untracked(this.filtros);
      return pasarAOtroGrafo(value, {
        arbol,
        vistaDeAntes: source.visto.vista,
        vista,
        seVen: estadoDeMapa(grafo, arbol, vista, filtros, value).visibles ?? [],
        sustitutas: this.sustitutas(),
      });
    },
  });
  /**
   * Cuántas veces se ha pedido mover la cámara al encuadre. Hay que pedirlo también al cambiar de vista: el encuadre es el
   * mismo, y si la persona la ha movido, el visualizador la dejaría donde está.
   */
  private readonly encuadres = linkedSignal<unknown, number>({
    source: this.elegido,
    computation: (_, previa) => (previa?.value ?? 0) + 1,
  });
  private encuadresHechos = 0;

  private readonly estado = computed(() => {
    const { grafo, arbol, vista } = this.visto();
    return estadoDeMapa(grafo, arbol, vista, this.filtros(), this.propio());
  });

  private readonly enNumeros = computed(
    () => {
      const { arbol, vista } = this.visto();
      return resumenDeMapa(arbol, vista, this.filtros(), this.estado());
    },
    // El estado cambia también al mover el ratón, y el resumen no
    { equal: (uno, otro) => JSON.stringify(uno) === JSON.stringify(otro) },
  );

  constructor() {
    effect(() => this.resumen.emit(this.enNumeros()));
    afterRenderEffect((alTerminar) => {
      const mapa = crearVisualizador(
        this.contenedor().nativeElement,
        grafoDelMapa(this.grafoVisto()),
        (aviso) => this.atender(aviso),
      );
      this.mapa.set(mapa);
      alTerminar(() => mapa.destruir());
    });
    // Va después: con otro grafo, el mapa ya es el nuevo
    afterRenderEffect(() => {
      const mapa = this.mapa();
      const estado = this.estado();
      const encuadres = this.encuadres();
      if (!mapa) return;
      // Seguidos son un solo movimiento
      if (encuadres !== this.encuadresHechos) mapa.encuadrar();
      this.encuadresHechos = encuadres;
      mapa.mostrar(estado);
    });
  }

  /** Vuelve a enseñar el mapa entero, aunque se haya movido la cámara o centrado una carpeta. */
  encuadrar(): void {
    this.propio.update((propio) => ({ ...propio, encuadre: 'todo' }));
    this.pedirEncuadre();
  }

  private atender(aviso: Aviso): void {
    const { visor, encuadrar, abrirCodigo, ocultarCarpeta } = responder(
      this.visto().arbol,
      this.propio(),
      aviso,
    );
    this.propio.set(visor);
    if (encuadrar) this.pedirEncuadre();
    if (abrirCodigo !== undefined) this.abrirCodigo.emit(abrirCodigo);
    if (ocultarCarpeta !== undefined) this.ocultarCarpeta.emit(ocultarCarpeta);
  }

  private pedirEncuadre(): void {
    this.encuadres.update((veces) => veces + 1);
  }
}
