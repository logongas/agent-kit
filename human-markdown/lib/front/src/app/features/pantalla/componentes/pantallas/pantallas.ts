import { Component, inject } from '@angular/core';

import { CasoUso, Entidad, Pantalla } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { EntidadArtefacto } from '../../../entidad/componentes/entidad/entidad';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { PantallaArtefacto } from '../pantalla/pantalla';

/** Las pantallas en una tabla: check, código, nombre, datos y casos de uso. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-pantallas',
  imports: [Columna, EntidadArtefacto, PantallaArtefacto, Ref, RevisionCheck, Tabla],
  templateUrl: './pantallas.html',
  styleUrl: './pantallas.scss',
})
export class Pantallas extends Artefactos<Pantalla> {
  private readonly spec = inject(SpecService);

  protected readonly idFila = (pantalla: Pantalla): string => pantalla.id;
  protected readonly askFila = (pantalla: Pantalla): string => `pantalla ${pantalla.id} · ${pantalla.nombre}`;

  protected datosDe(pantalla: Pantalla): Entidad[] {
    return this.spec.m.datosDePantalla(pantalla.id);
  }

  protected casosDe(pantalla: Pantalla): CasoUso[] {
    return this.spec.m.casosDePantalla(pantalla.id);
  }
}
