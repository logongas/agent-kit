import { Component, computed, inject, input } from '@angular/core';

import { rutaDeEntidad } from '../../../../core/spec/enlaces';
import { Entidad } from '../../../../core/spec/modelo';
import { elegir } from '../../../../core/spec/seleccion';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { VistaPartidaItem } from '../../../../shared/ui/componentes/vista-partida-item/vista-partida-item';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { VistaPartida } from '../../../../shared/ui/layout/vista-partida/vista-partida';
import { EntidadArtefacto } from '../../componentes/entidad/entidad';
import { resumenDeEntidad } from './resumen-entidad';

/** Vista Entidades: la lista de entidades y, a la derecha, la ficha de la elegida. */
@Component({
  imports: [EntidadArtefacto, Nota, Pagina, RevisionProgreso, Titulo, VistaPartida, VistaPartidaItem],
  templateUrl: './entidad-pagina.html',
})
export class EntidadPagina {
  private readonly spec = inject(SpecService);

  /** Nombre de la entidad elegida (segmento de la ruta). */
  readonly nombre = input<string>();
  /** Operación a la que se llega por un enlace (`?operacion=Leer`). */
  readonly operacion = input<string>();

  protected readonly entidades = computed(() => this.spec.m.entidades);
  protected readonly activa = computed(() => elegir(this.entidades(), this.nombre(), (e) => e.nombre));

  protected readonly rutaDeEntidad = rutaDeEntidad;

  protected resumen(entidad: Entidad): string {
    return resumenDeEntidad(this.spec.m, entidad);
  }
}
