import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  forwardRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { rutaDePantalla } from '../../../../core/spec/enlaces';
import { CasoUso, Especificacion, Operacion, Pantalla, vistasDePestanas } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Contador } from '../../../../shared/ui/componentes/contador/contador';
import { OperacionFicha } from '../../../entidad/componentes/operacion/operacion';
import { TarjetaPantalla } from '../../../pantalla/componentes/tarjeta-pantalla/tarjeta-pantalla';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import {
  bifurca,
  calcularFlecha,
  ComponenteWf,
  componentesDeBoceto,
  construirArbol,
  Flecha,
  NodoArbol,
  NotaArbol,
  objetivosDelPaso,
  RamaArbol,
  Rect,
} from './arbol';

/** Una nota lista para pintar: de qué lado va y la operación que dispara el paso (si existe). */
interface NotaVista {
  /** `<nodo>.<posición>`: une la nota del DOM con su flecha. */
  id: string;
  nota: NotaArbol;
  lado: 'izquierda' | 'derecha';
  operacion: Operacion | null;
}

interface RamaVista {
  rama: RamaArbol;
  hijo: NodoVista;
}

/** Un nodo del árbol listo para pintar. */
interface NodoVista {
  id: number;
  nodo: NodoArbol;
  pantalla: Pantalla | undefined;
  /** Componentes del boceto de la pestaña que se ve (los mismos ids que `data-wf`). */
  componentes: ComponenteWf[];
  bifurca: boolean;
  izquierda: NotaVista[];
  derecha: NotaVista[];
  notas: NotaVista[];
  ramas: RamaVista[];
}

let siguienteArbol = 0;

const rel = (r: DOMRect, caja: DOMRect): Rect => ({
  l: r.left - caja.left,
  r: r.right - caja.left,
  t: r.top - caja.top,
  b: r.bottom - caja.top,
});

/** Por número de paso: la `3a` va después de la `3`. */
const porPaso = (a: NotaArbol, b: NotaArbol): number =>
  parseInt(a.paso.n, 10) - parseInt(b.paso.n, 10) || String(a.paso.n).localeCompare(String(b.paso.n));

/** El flujo de un caso de uso como árbol de pantallas, con una nota por paso y flechas rojas hasta lo que señala cada una. */
@Component({
  selector: 'mlt-caso-arbol',
  imports: [
    NgTemplateOutlet,
    forwardRef(() => TarjetaPantalla),
    Chip,
    Contador,
    forwardRef(() => Ref),
    forwardRef(() => TextoEnlazado),
    forwardRef(() => OperacionFicha),
  ],
  templateUrl: './caso-arbol.html',
  styleUrls: ['./caso-arbol.scss', './caso-arbol-notas.scss'],
})
export class CasoArbol {
  private readonly spec = inject(SpecService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly raiz = viewChild.required<ElementRef<HTMLElement>>('raiz');

  readonly caso = input.required<CasoUso>();

  protected readonly rutaDePantalla = rutaDePantalla;
  protected readonly idMarcador = `mlt-caso-arbol-punta-${siguienteArbol++}`;

  protected readonly vista = computed(() => {
    const m = this.spec.m;
    const nodos: NodoVista[] = [];
    const raiz = this.vistaDe(m, construirArbol(m, this.caso()), nodos);
    return { raiz, nodos };
  });
  /** La flecha de cada nota (por `NotaVista.id`); vacía mientras no se ha medido. */
  protected readonly flechas = signal<Record<string, Flecha>>({});

  private anchoMedido = 0;
  private fotograma = 0;

  constructor() {
    // Al cambiar el caso se vuelve a pintar el árbol y hay que volver a medir.
    afterRenderEffect({
      read: () => {
        this.vista();
        this.anchoMedido = this.raiz().nativeElement.clientWidth;
        if (this.anchoMedido) this.medir();
        else this.flechas.set({});
      },
    });
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observador = new ResizeObserver(() => {
        cancelAnimationFrame(this.fotograma);
        this.fotograma = requestAnimationFrame(() => this.alCambiarTamano());
      });
      observador.observe(this.raiz().nativeElement);
      this.destroyRef.onDestroy(() => {
        observador.disconnect();
        cancelAnimationFrame(this.fotograma);
      });
    });
  }

  private vistaDe(m: Especificacion, nodo: NodoArbol, nodos: NodoVista[]): NodoVista {
    const pantalla = m.pantalla(nodo.pantalla);
    const vistaPestana = pantalla && nodo.pestana ? vistasDePestanas(pantalla).find((v) => v.pestana === nodo.pestana) : undefined;
    const fork = bifurca(nodo);
    const ordenadas = [...nodo.notas].sort(porPaso);
    const nota = (n: NotaArbol, lado: 'izquierda' | 'derecha'): Omit<NotaVista, 'id'> => ({
      nota: n,
      lado,
      operacion: (n.paso.accion && m.accion(n.paso.accion.entidad, n.paso.accion.nombre)) ?? null,
    });
    const izquierda = ordenadas.filter((n) => fork && n.alternativa).map((n) => nota(n, 'izquierda'));
    const derecha = ordenadas.filter((n) => !(fork && n.alternativa)).map((n) => nota(n, 'derecha'));
    const id = nodos.length;
    const notas = [...izquierda, ...derecha].map((n, i) => ({ ...n, id: `${id}.${i}` }));
    const vista: NodoVista = {
      id,
      nodo,
      pantalla,
      componentes: componentesDeBoceto((vistaPestana ?? pantalla)?.filas ?? []),
      bifurca: fork,
      izquierda: notas.filter((n) => n.lado === 'izquierda'),
      derecha: notas.filter((n) => n.lado === 'derecha'),
      notas,
      ramas: [],
    };
    nodos.push(vista);
    vista.ramas = nodo.ramas.map((rama) => ({ rama, hijo: this.vistaDe(m, rama.nodo, nodos) }));
    return vista;
  }

  /** Con el árbol oculto el ancho es 0: no se hace nada hasta que vuelva a verse. */
  private alCambiarTamano(): void {
    const ancho = this.raiz().nativeElement.clientWidth;
    if (!ancho || ancho === this.anchoMedido) return;
    this.anchoMedido = ancho;
    this.medir();
  }

  /** Mide el DOM de cada nodo y calcula la flecha de cada nota hasta lo que señala. */
  private medir(): void {
    const nodos = new Map(this.vista().nodos.map((n) => [n.id, n]));
    const flechas: Record<string, Flecha> = {};
    this.raiz()
      .nativeElement.querySelectorAll<HTMLElement>('[data-nodo]')
      .forEach((elemento) => {
        const nodo = nodos.get(Number(elemento.dataset['nodo']));
        const caja = elemento.getBoundingClientRect();
        if (!nodo || !caja.width) return;
        const tarjeta = elemento.querySelector<HTMLElement>('mlt-tarjeta-pantalla');
        const marco = tarjeta?.querySelector<HTMLElement>('.c-wireframe') ?? tarjeta;
        for (const n of nodo.notas) {
          const elementoNota = elemento.querySelector<HTMLElement>(`[data-nota="${n.id}"]`);
          if (!elementoNota) continue;
          const objetivos = n.nota.entera ? [] : this.elementosObjetivo(n.nota, nodo, tarjeta);
          if (!objetivos.length && marco) objetivos.push(marco);
          const flecha = calcularFlecha(
            rel(elementoNota.getBoundingClientRect(), caja),
            objetivos.map((o) => rel(o.getBoundingClientRect(), caja)),
            n.lado,
          );
          if (flecha) flechas[n.id] = flecha;
        }
      });
    this.flechas.set(flechas);
  }

  /** Los elementos del boceto que nombra el paso de la nota. */
  private elementosObjetivo(nota: NotaArbol, nodo: NodoVista, tarjeta: HTMLElement | null): HTMLElement[] {
    if (!tarjeta) return [];
    const encontrados: HTMLElement[] = [];
    for (const objetivo of objetivosDelPaso(nota.paso.text, nodo.componentes, nota.destino)) {
      const componente = tarjeta.querySelector<HTMLElement>(`[data-wf="${objetivo.id}"]`);
      if (!componente) continue;
      const hijo =
        objetivo.item === undefined ? null : componente.querySelector<HTMLElement>(`[data-wf-item="${objetivo.item}"]`);
      encontrados.push(hijo ?? componente);
    }
    return encontrados;
  }
}
