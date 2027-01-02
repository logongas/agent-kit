import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import type { Grafo, Id } from '../../../../../../../grafo/index.ts';
import { CarpetasOcultasService } from '../../../../core/carpetas-ocultas/carpetas-ocultas-service';
import { BarraEstado } from '../../../../shared/common/barra-estado/barra-estado';
import type { ResumenMapa } from '../../../../shared/common/barra-estado/resumen-mapa';
import { Cabecera } from '../../../../shared/common/cabecera/cabecera';
import { MainLayout } from '../../../../shared/common/main-layout/main-layout';
import { MenuLateral } from '../../../../shared/common/menu-lateral/menu-lateral';
import type { CambioArbol } from '../../../../shared/ui/componentes/arbol-checks/arbol-checks';
import { PanelAltura } from '../../componentes/panel-altura/panel-altura';
import { PanelCarpetas } from '../../componentes/panel-carpetas/panel-carpetas';
import { PanelEstado } from '../../componentes/panel-estado/panel-estado';
import { PanelFlechas } from '../../componentes/panel-flechas/panel-flechas';
import { PanelJava } from '../../componentes/panel-java/panel-java';
import { PanelVersion } from '../../componentes/panel-version/panel-version';
import { grafoQueSeVe } from '../../componentes/visor/fundir';
import { FILTROS_AL_ABRIR, type Filtros } from '../../componentes/visor/tipos';
import { Visor } from '../../componentes/visor/visor';
import { CodigoService } from '../../dialogos/codigo/codigo-service';
import { opcionesDeMenu, TODO_EL_CODIGO } from './opciones-menu';

/** La única página: une el menú, el mapa, los filtros y la barra de estado, y guarda lo que se ha elegido. */
@Component({
  selector: 'hc-mapa',
  imports: [
    BarraEstado,
    Cabecera,
    MainLayout,
    MenuLateral,
    PanelAltura,
    PanelCarpetas,
    PanelEstado,
    PanelFlechas,
    PanelJava,
    PanelVersion,
    Visor,
  ],
  templateUrl: './mapa.html',
  styleUrl: './mapa.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Mapa {
  readonly grafo = input.required<Grafo>();

  protected readonly opciones = computed(() => opcionesDeMenu(this.grafo().vistas));
  protected readonly elegida = signal(TODO_EL_CODIGO.id);
  /** La vista elegida, o `null` si es «Todo el código». */
  protected readonly vista = computed(
    () => this.grafo().vistas.find(({ id }) => id === this.elegida()) ?? null,
  );
  protected readonly nombreVista = computed(() => this.vista()?.nombre ?? TODO_EL_CODIGO.nombre);

  /** Lo que se ve en el mapa, en números. Lo manda el visor. */
  protected readonly resumen = signal<ResumenMapa | null>(null);

  private readonly carpetasOcultas = inject(CarpetasOcultasService);
  /** Las de esta página: entre las recordadas puede haber otras, de otra rama o de otro proyecto. */
  private readonly ocultasAqui = computed(() => {
    const carpetas = new Set(
      this.grafo()
        .nodos.filter(({ clase }) => clase === 'carpeta')
        .map(({ id }) => id),
    );
    return this.carpetasOcultas.ids().filter((id) => carpetas.has(id));
  });
  private readonly enLosPaneles = signal<Omit<Filtros, 'carpetasOcultas'>>(FILTROS_AL_ABRIR);
  /** Valen para cualquier vista: al cambiar de una a otra se quedan como están. */
  protected readonly filtros = computed<Filtros>(() => ({
    ...this.enLosPaneles(),
    carpetasOcultas: this.ocultasAqui(),
  }));
  /** El que enseña el mapa, con las implementaciones juntas o separadas. */
  protected readonly grafoVisto = computed(() =>
    grafoQueSeVe(this.grafo(), this.filtros().implementaciones),
  );
  private readonly codigo = inject(CodigoService);
  private readonly panelCarpetas = viewChild.required(PanelCarpetas);

  protected cambiar(cambio: Partial<Omit<Filtros, 'carpetasOcultas'>>): void {
    this.enLosPaneles.update((filtros) => ({ ...filtros, ...cambio }));
  }

  protected marcarCarpeta({ id, marcado }: CambioArbol): void {
    this.carpetasOcultas.cambiar(id, marcado);
  }

  protected abrirCodigo(id: Id): void {
    const { version, implementaciones } = this.filtros();
    this.codigo.abrir({ grafo: this.grafo(), id, version, implementaciones });
  }

  /** Desde el mapa: además de marcarla, se enseña en el panel, que es donde se puede desmarcar. */
  protected ocultarCarpeta(id: Id): void {
    this.carpetasOcultas.cambiar(id, true);
    this.panelCarpetas().desplegarHasta(id);
  }
}
