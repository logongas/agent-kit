import { afterRenderEffect, Component, computed, inject, input, viewChild } from '@angular/core';
import { Router } from '@angular/router';

import { detalleEnUrl } from '../../../../core/navegacion/detalle-en-url';
import { claveDiagrama, clavesDeDiagrama } from '../../../../core/revision/claves-vista';
import { parametrosDeDetalle, rutaDeDiagrama } from '../../../../core/spec/enlaces';
import { diagramaActivo } from '../../../../core/spec/seleccion';
import { SpecService } from '../../../../core/spec/spec.service';
import { clavePosicionesDiagrama } from '../../../../core/vista/claves-posiciones';
import { CabeceraPanel } from '../../../../shared/common/cabecera-panel/cabecera-panel';
import { ColocacionAutomatica } from '../../../../shared/common/colocacion-automatica/colocacion-automatica';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { VistaPartidaItem } from '../../../../shared/ui/componentes/vista-partida-item/vista-partida-item';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { VistaPartida } from '../../../../shared/ui/layout/vista-partida/vista-partida';
import { DialogoEntidadService } from '../../../entidad/dialogos/dialogo-entidad/dialogo-entidad-service';
import { DiagramaEntidades } from '../../componentes/diagrama-entidades/diagrama-entidades';

/** Vista Diagramas de entidades: la lista de diagramas y, a la derecha, el elegido; pulsar una entidad navega a `?entidad=` y se abre el diálogo con su ficha. */
@Component({
  imports: [Pagina, Titulo, VistaPartida, VistaPartidaItem, RevisionProgreso, CabeceraPanel, ColocacionAutomatica, DiagramaEntidades],
  templateUrl: './diagrama-entidad-pagina.html',
})
export class DiagramaEntidadPagina {
  private readonly spec = inject(SpecService);
  private readonly router = inject(Router);
  private readonly dialogoEntidad = inject(DialogoEntidadService);

  /** Nombre del diagrama (segmento de la ruta). */
  readonly diagrama = input<string>();
  /** Entidad del detalle (queryParam `entidad`). */
  readonly entidad = input<string>();

  protected readonly rutaDeDiagrama = rutaDeDiagrama;
  protected readonly claveDiagrama = claveDiagrama;
  protected readonly clavesDeDiagrama = clavesDeDiagrama;

  protected readonly diagramas = computed(() => this.spec.m.diagramasDe('entidades'));
  protected readonly activo = computed(() => diagramaActivo(this.spec.m, 'entidades', this.diagrama(), this.entidad()));
  protected readonly clavePosiciones = computed(() => clavePosicionesDiagrama('entidades', this.activo()));

  private readonly lienzo = viewChild(DiagramaEntidades);

  /** La entidad del `?entidad=` resuelta contra la spec; `null` si no hay parámetro o no existe. */
  private readonly entidadDelDetalle = computed(() => {
    const nombre = this.entidad();
    return nombre ? (this.spec.m.entidades.find((e) => e.nombre === nombre) ?? null) : null;
  });
  private readonly diagramaDelDetalle = computed(() => this.activo().nombre);

  constructor() {
    afterRenderEffect(() => this.lienzo()?.resaltar(this.entidad() ?? null));
    detalleEnUrl({
      elemento: this.entidadDelDetalle,
      abrir: (entidad) => this.dialogoEntidad.open({ titulo: 'Entidad' }, entidad, this.diagramaDelDetalle),
      // Sin queryParams: quita `?entidad=` y deja el mismo diagrama
      cerrar: () => void this.router.navigate(rutaDeDiagrama('entidades', this.activo().nombre), { replaceUrl: true }),
    });
  }

  /** Pulsar una caja: navega al mismo diagrama con `?entidad=<nombre>` (`detalleEnUrl` abre el diálogo al verlo en la URL). */
  protected abrirDetalle(nombre: string): void {
    void this.router.navigate(rutaDeDiagrama('entidades', this.activo().nombre), { queryParams: parametrosDeDetalle('entidades', nombre) });
  }
}
