import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  booleanAttribute,
  Component,
  computed,
  contentChild,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  TemplateRef,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import {
  AristaDiagrama,
  calcularDiagrama,
  calcularResaltado,
  calcularZoom,
  direccionAutoScroll,
  Medidas,
  moverCaja,
  normalizarPosiciones,
  Posiciones,
  Punto,
  RutaCalculada,
} from './diagrama-layout';

/** Contexto de las plantillas `#caja` (el id del nodo) y `#etiqueta` (el texto de la etiqueta). */
export interface ContextoDiagrama {
  $implicit: string;
}

interface Tamano {
  w: number;
  h: number;
}

interface VistaRuta {
  ruta: RutaCalculada;
  on: boolean;
  dir: '' | 'fwd' | 'rev';
  markerEnd: string | null;
  markerStart: string | null;
}

/** Píxeles de margen que se restan al ancho del contenedor al ajustar el zoom. */
const MARGEN_ZOOM = 24;
/** Píxeles que hay que mover el puntero para que empiece un arrastre. */
const UMBRAL_ARRASTRE = 4;

let siguienteMarcador = 0;

const mismasMedidas = (a: Medidas, b: Medidas): boolean => {
  const ids = Object.keys(a);
  return (
    ids.length === Object.keys(b).length &&
    ids.every((id) => b[id] && a[id].w === b[id].w && a[id].h === b[id].h)
  );
};

const aPuntos = (pos: Posiciones): Record<string, Punto> =>
  Object.fromEntries(Object.entries(pos).map(([id, b]) => [id, { x: b.x, y: b.y }]));

/** Diagrama genérico de cajas y aristas: las cajas se proyectan con plantillas y el cálculo es de `diagrama-layout.ts`. */
@Component({
  selector: 'mlt-diagrama',
  imports: [NgTemplateOutlet],
  templateUrl: './diagrama.html',
  styleUrls: ['./diagrama.scss', './diagrama-aristas.scss'],
})
export class Diagrama {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  readonly nodos = input.required<{ id: string }[]>();
  readonly aristas = input<AristaDiagrama[]>([]);
  readonly vertical = input(false, { transform: booleanAttribute });
  readonly colGap = input(90);
  readonly rowGap = input(28);
  readonly pad = input(30);
  readonly roots = input<string[] | undefined>(undefined);
  readonly longest = input(false, { transform: booleanAttribute });
  readonly directional = input(false, { transform: booleanAttribute });
  readonly backBelow = input(false, { transform: booleanAttribute });
  readonly fitLabels = input(false, { transform: booleanAttribute });
  readonly draggable = input(false, { transform: booleanAttribute });
  /** Las etiquetas de las aristas solo se ven en las resaltadas (al pasar el ratón por una caja); sin resaltar, ocultas. */
  readonly etiquetasAlResaltar = input(false, { transform: booleanAttribute });
  /** Con `false` no hay punta de flecha. */
  readonly arrows = input(true, { transform: booleanAttribute });
  /** Zoom de ajuste: reduce el diagrama (mínimo 60 %) una vez si no cabe en el contenedor. */
  readonly ajustar = input(true, { transform: booleanAttribute });
  /** Posiciones de las cajas; vacío o `null` es la colocación automática. */
  readonly posicionesGuardadas = input<Record<string, Punto> | null>(null);
  /** Se vuelca en `data-ask` del contenedor. */
  readonly ask = input<string | undefined>(undefined);

  /** Al soltar una caja tras arrastrarla: las posiciones de todas, redondeadas. */
  readonly posicionesCambiadas = output<Record<string, Punto>>();
  readonly nodoPulsado = output<string>();
  readonly nodoSobre = output<string | null>();

  protected readonly caja = contentChild.required<TemplateRef<ContextoDiagrama>>('caja');
  protected readonly etiqueta = contentChild<TemplateRef<ContextoDiagrama>>('etiqueta');

  private readonly contenedor = viewChild.required<ElementRef<HTMLElement>>('contenedor');
  private readonly cajasEl = viewChildren<ElementRef<HTMLElement>>('cajaEl');
  private readonly etiquetasMedidaEl = viewChildren<ElementRef<HTMLElement>>('etiquetaMedidaEl');

  protected readonly idMarcador = `mlt-diagrama-flecha-${siguienteMarcador++}`;
  protected readonly urlMarcador = `url(#${this.idMarcador})`;

  private readonly medidas = signal<Medidas>({});
  private readonly medidasEtiquetas = signal<Map<AristaDiagrama, Tamano>>(new Map());
  /** `true` cuando ya se han medido las cajas (hasta entonces el lienzo está oculto). */
  protected readonly medido = signal(false);
  protected readonly zoom = signal(1);
  protected readonly arrastrando = signal<string | null>(null);
  private readonly clavesNodos = computed(() =>
    this.nodos()
      .map((n) => n.id)
      .join('\n'),
  );
  /** `true` desde que se sueltan unas posiciones hasta que vuelven por la entrada (el eco de guardarlas). */
  private ecoPendiente = false;
  /**
   * Cada vez que cambian el diagrama (sus ids) o las posiciones de la entrada: `propia` es que sea el mismo diagrama y
   * las posiciones sean el eco de lo que se acaba de soltar aquí. Otro diagrama, o unas posiciones que llegan de fuera
   * (p. ej. «Centrar», aunque traigan los mismos valores), dan `false` y sueltan el anclaje y el zoom.
   */
  private readonly entradaPosiciones = linkedSignal<
    { claves: string; guardadas: Record<string, Punto> | null },
    { claves: string; propia: boolean }
  >({
    source: () => ({ claves: this.clavesNodos(), guardadas: this.posicionesGuardadas() }),
    computation: (actual, previo) => {
      const propia = this.ecoPendiente && !!previo && previo.value.claves === actual.claves;
      this.ecoPendiente = false;
      return { claves: actual.claves, propia };
    },
  });
  /** Margen izquierdo (px del lienzo) que fija el escenario mientras hay cajas arrastradas; `null` es centrado. */
  private readonly anclaje = linkedSignal({
    source: this.entradaPosiciones,
    computation: (entrada, previo?: { value: number | null }) => (entrada.propia && previo ? previo.value : null),
  });
  /** `true` cuando ya se ha calculado el zoom de ajuste; se vuelve a calcular con otro diagrama u otras posiciones. */
  private readonly zoomAjustado = linkedSignal({
    source: this.entradaPosiciones,
    computation: (entrada, previo?: { value: boolean }) => (entrada.propia && previo ? previo.value : false),
  });
  /** Margen izquierdo del escenario: el anclaje si hay posiciones personalizadas, y `null` (centrado) si no. */
  protected readonly margenIzquierdo = computed(() =>
    this.calculo().custom ? this.anclaje() : null,
  );
  protected readonly seleccionado = signal<string | null>(null);

  /** Las posiciones vigentes: las de la entrada, hasta que el usuario arrastra una caja. */
  private readonly guardadas = linkedSignal<Record<string, Punto> | null>(
    () => this.posicionesGuardadas() ?? null,
  );

  /** Las etiquetas solo se miden aparte si hacen falta para colocar las capas o los bucles laterales. */
  protected readonly medirEtiquetas = computed(() => this.fitLabels() || this.vertical());

  protected readonly calculo = computed(() =>
    calcularDiagrama({
      ids: this.nodos().map((n) => n.id),
      aristas: this.aristas(),
      medidas: this.medidas(),
      guardadas: this.guardadas(),
      opciones: {
        colGap: this.colGap(),
        rowGap: this.rowGap(),
        pad: this.pad(),
        roots: this.roots(),
        longest: this.longest(),
        vertical: this.vertical(),
        fitLabels: this.fitLabels(),
        backBelow: this.backBelow(),
      },
      medirEtiqueta: (arista) => this.medidasEtiquetas().get(arista) ?? { w: 0, h: 0 },
    }),
  );

  protected readonly posiciones = computed<Partial<Posiciones>>(() => this.calculo().pos);

  private readonly resaltado = computed(() =>
    calcularResaltado(this.seleccionado(), this.aristas(), { directional: this.directional() }),
  );

  protected readonly cercanos = computed(() => this.resaltado().near);

  protected readonly vistaRutas = computed<VistaRuta[]>(() => {
    const { aristas } = this.resaltado();
    const flechas = this.arrows();
    return this.calculo().rutas.map((ruta) => {
      const { on, dir } = aristas[ruta.indice] ?? { on: false, dir: '' as const };
      const both = !!ruta.arista.both;
      return {
        ruta,
        on,
        dir,
        markerEnd: flechas && !(both && dir === 'rev') ? this.urlMarcador : null,
        markerStart: flechas && both && dir !== 'fwd' ? this.urlMarcador : null,
      };
    });
  });

  /** `true` si hay posiciones guardadas o el usuario ha arrastrado una caja (para ofrecer «Colocación automática»). */
  readonly personalizado = computed(() => this.calculo().custom);

  private readonly observados = new Set<Element>();
  private observador?: ResizeObserver;
  private cancelarArrastre: (() => void) | null = null;

  constructor() {
    if (typeof ResizeObserver !== 'undefined')
      this.observador = new ResizeObserver(() => this.medir());
    this.destroyRef.onDestroy(() => {
      this.observador?.disconnect();
      this.cancelarArrastre?.();
    });

    afterNextRender(() => this.medir());

    // las cajas y las etiquetas que se crean o se destruyen se vigilan o se dejan de vigilar, y se miden
    effect(() => {
      const elementos = [...this.cajasEl(), ...this.etiquetasMedidaEl()].map(
        (r) => r.nativeElement,
      );
      untracked(() => {
        this.observar(elementos);
        this.medir();
      });
    });

    // el zoom de ajuste se calcula con las medidas reales, una vez por diagrama y por posiciones que llegan de fuera
    effect(() => {
      if (this.zoomAjustado() || !this.medido()) return;
      const calculo = this.calculo();
      if (!Object.values(this.medidas()).some((m) => m.w > 0)) return;
      const disponible = this.contenedor().nativeElement.clientWidth - MARGEN_ZOOM;
      if (disponible <= 0) return;
      this.zoomAjustado.set(true);
      this.zoom.set(calcularZoom(calculo.ancho, disponible, this.ajustar()));
    });
  }

  /** Resalta una caja y sus aristas y vecinas; `null` quita el resaltado. */
  resaltar(id: string | null): void {
    this.seleccionado.set(id);
  }

  protected alEntrar(id: string): void {
    this.resaltar(id);
    this.nodoSobre.emit(id);
  }

  protected alSalir(): void {
    this.resaltar(null);
    this.nodoSobre.emit(null);
  }

  private observar(elementos: HTMLElement[]): void {
    if (!this.observador) return;
    const nuevos = new Set<Element>(elementos);
    for (const el of this.observados) {
      if (!nuevos.has(el)) {
        this.observador.unobserve(el);
        this.observados.delete(el);
      }
    }
    for (const el of nuevos) {
      if (!this.observados.has(el)) {
        this.observador.observe(el);
        this.observados.add(el);
      }
    }
  }

  /** Lee el tamaño de cada caja y de cada etiqueta a medir (sin zoom) y lo guarda si ha cambiado. */
  private medir(): void {
    const cajas = this.cajasEl();
    if (cajas.length === 0 && this.nodos().length > 0) return;

    const medidas: Medidas = {};
    for (const ref of cajas) {
      const el = ref.nativeElement;
      const id = el.dataset['id'];
      if (id !== undefined) medidas[id] = { w: el.offsetWidth, h: el.offsetHeight };
    }
    if (!mismasMedidas(medidas, this.medidas())) this.medidas.set(medidas);

    const aristas = this.aristas();
    const etiquetas = new Map<AristaDiagrama, Tamano>();
    for (const ref of this.etiquetasMedidaEl()) {
      const el = ref.nativeElement;
      const arista = aristas[Number(el.dataset['arista'])];
      if (arista) etiquetas.set(arista, { w: el.offsetWidth, h: el.offsetHeight });
    }
    const actuales = this.medidasEtiquetas();
    const iguales =
      actuales.size === etiquetas.size &&
      [...etiquetas].every(([a, t]) => actuales.get(a)?.w === t.w && actuales.get(a)?.h === t.h);
    if (!iguales) this.medidasEtiquetas.set(etiquetas);

    this.medido.set(true);
  }

  /** Empieza a arrastrar una caja (si `draggable`): mueve, redibuja con `requestAnimationFrame` y desplaza solo cerca de los bordes. */
  protected iniciarArrastre(ev: PointerEvent, id: string): void {
    if (!this.draggable() || ev.button !== 0) return;
    const inicial = this.calculo().pos;
    const caja = inicial[id];
    if (!caja) return;
    ev.preventDefault();
    this.cancelarArrastre?.();

    const nodo = ev.currentTarget as HTMLElement;
    const contenedor = this.contenedor().nativeElement;
    const ventana = this.document.defaultView;
    if (!ventana) return;
    const zoom = this.zoom();
    const escenario = nodo.parentElement;
    if (escenario && (this.anclaje() === null || !this.calculo().custom)) {
      const desfase =
        escenario.getBoundingClientRect().left -
        contenedor.getBoundingClientRect().left -
        contenedor.clientLeft +
        contenedor.scrollLeft;
      this.anclaje.set(Math.max(0, desfase) / zoom);
    }
    const sx = ev.clientX;
    const sy = ev.clientY;
    const scrollX0 = contenedor.scrollLeft;
    const scrollY0 = contenedor.scrollTop;
    const ventanaY0 = ventana.scrollY;

    let pos: Posiciones = inicial;
    let origen: Punto = { x: caja.x, y: caja.y };
    let lx = sx;
    let ly = sy;
    let movido = false;
    let cuadroPublicar = 0;
    let cuadroScroll = 0;

    // lo desplazado durante el arrastre también mueve la caja, para poder llevarla fuera de lo visible
    const aplicar = () => {
      const delta = {
        x: lx - sx + contenedor.scrollLeft - scrollX0,
        y: ly - sy + contenedor.scrollTop - scrollY0 + ventana.scrollY - ventanaY0,
      };
      const r = moverCaja(pos, id, origen, delta, zoom);
      pos = r.pos;
      origen = { x: origen.x + r.empuje.x, y: origen.y + r.empuje.y };
      if (!cuadroPublicar) {
        cuadroPublicar = requestAnimationFrame(() => {
          cuadroPublicar = 0;
          this.guardadas.set(aPuntos(pos));
        });
      }
    };

    const autoScroll = () => {
      const { hx, vy } = direccionAutoScroll(
        lx,
        ly,
        contenedor.getBoundingClientRect(),
        ventana.innerHeight,
      );
      if (hx) contenedor.scrollLeft += hx;
      if (vy) ventana.scrollBy(0, vy);
      if (hx || vy) aplicar();
      cuadroScroll = requestAnimationFrame(autoScroll);
    };

    const mover = (m: PointerEvent) => {
      lx = m.clientX;
      ly = m.clientY;
      if (!movido && Math.hypot(lx - sx, ly - sy) < UMBRAL_ARRASTRE) return;
      if (!movido) {
        movido = true;
        this.arrastrando.set(id);
        cuadroScroll = requestAnimationFrame(autoScroll);
      }
      aplicar();
    };

    const limpiar = () => {
      cancelAnimationFrame(cuadroScroll);
      cancelAnimationFrame(cuadroPublicar);
      ventana.removeEventListener('pointermove', mover);
      ventana.removeEventListener('pointerup', soltar);
      ventana.removeEventListener('pointercancel', soltar);
      this.cancelarArrastre = null;
    };

    const soltar = () => {
      limpiar();
      if (!movido) return;
      this.arrastrando.set(null);
      this.guardadas.set(aPuntos(pos));
      // lee la entrada antes, para que el eco sea el siguiente cambio y no se junte con uno anterior sin leer
      this.entradaPosiciones();
      this.ecoPendiente = true;
      this.posicionesCambiadas.emit(normalizarPosiciones(pos));
      // el clic que sigue a soltar la caja no debe pulsarla
      const tragar = (c: Event) => {
        c.stopPropagation();
        c.preventDefault();
      };
      nodo.addEventListener('click', tragar, true);
      setTimeout(() => nodo.removeEventListener('click', tragar, true), 0);
    };

    this.cancelarArrastre = () => {
      limpiar();
      this.arrastrando.set(null);
    };
    ventana.addEventListener('pointermove', mover);
    ventana.addEventListener('pointerup', soltar);
    ventana.addEventListener('pointercancel', soltar);
  }
}
