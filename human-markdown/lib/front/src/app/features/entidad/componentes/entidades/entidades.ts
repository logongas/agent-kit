import { Component, inject } from '@angular/core';

import { Entidad } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { EntidadArtefacto } from '../entidad/entidad';

/** Las entidades en una tabla: check, nombre, descripción y cuántos campos y operaciones tiene. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-entidades',
  imports: [Columna, EntidadArtefacto, RevisionCheck, Tabla, TextoEnlazado],
  templateUrl: './entidades.html',
  styleUrl: './entidades.scss',
})
export class Entidades extends Artefactos<Entidad> {
  private readonly spec = inject(SpecService);

  protected readonly askFila = (entidad: Entidad): string => `entidad ${entidad.nombre}`;

  protected operacionesDe(entidad: Entidad): number {
    return this.spec.m.operacionesDe(entidad.nombre).length;
  }
}
