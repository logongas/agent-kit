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
import { DialogoPantallaService } from '../../../pantalla/dialogos/dialogo-pantalla/dialogo-pantalla-service';
import { DiagramaPantallas } from '../../componentes/diagrama-pantallas/diagrama-pantallas';

/** Vista Diagramas de pantallas: la lista de diagramas y, a la derecha, el elegido; pulsar una pantalla navega a `?pantalla=` y abre su ficha en un diálogo. */
@Component({
  imports: [Pagina, Titulo, VistaPartida, VistaPartidaItem, RevisionProgreso, CabeceraPanel, ColocacionAutomatica, DiagramaPantallas],
  templateUrl: './diagrama-pantalla-pagina.html',
})
export class DiagramaPantallaPagina {
  private readonly spec = inject(SpecService);
  private readonly router = inject(Router);
  private readonly dialogoPantalla = inject(DialogoPantallaService);

  /** Nombre del diagrama (segmento de la ruta). */
  readonly diagrama = input<string>();
  /** Id de la pantalla resaltada (queryParam `pantalla`). */
  readonly pantalla = input<string>();

  protected readonly rutaDeDiagrama = rutaDeDiagrama;
  protected readonly claveDiagrama = claveDiagrama;
  protected readonly clavesDeDiagrama = clavesDeDiagrama;

  protected readonly diagramas = computed(() => this.spec.m.diagramasDe('pantallas'));
  protected readonly activo = computed(() => diagramaActivo(this.spec.m, 'pantallas', this.diagrama(), this.pantalla()));
  protected readonly clavePosiciones = computed(() => clavePosicionesDiagrama('pantallas', this.activo()));

  /** La pantalla del `?pantalla=` resuelta contra la spec; `null` si no hay parámetro o no existe. */
  private readonly pantallaDelDetalle = computed(() => {
    const id = this.pantalla();
    return id ? (this.spec.m.pantallas.find((p) => p.id === id) ?? null) : null;
  });

  private readonly lienzo = viewChild(DiagramaPantallas);

  constructor() {
    afterRenderEffect(() => this.lienzo()?.resaltar(this.pantalla() ?? null));
    detalleEnUrl({
      elemento: this.pantallaDelDetalle,
      abrir: (pantalla) => this.dialogoPantalla.open({ titulo: 'Pantalla' }, pantalla),
      cerrar: () => void this.router.navigate(rutaDeDiagrama('pantallas', this.activo().nombre), { replaceUrl: true }),
    });
  }

  /** Pulsar una pantalla navega al mismo diagrama con `?pantalla=<id>`; `detalleEnUrl` abre el diálogo al verlo en la URL. */
  protected abrirDetalle(id: string): void {
    void this.router.navigate(rutaDeDiagrama('pantallas', this.activo().nombre), { queryParams: parametrosDeDetalle('pantallas', id) });
  }
}
