import { Component, computed, forwardRef, inject } from '@angular/core';

import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { CampoArtefacto } from '../../../entidad/componentes/campo/campo';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { ArtefactosRegla } from '../artefacto-regla';
import { ReglaDonde } from '../regla-donde/regla-donde';

/** Los campos calculados (CC) en una tabla: check, id, campo, cuándo, cálculo y ejemplos, y con `conDonde`, dónde vive cada una. Sin título; vacía no pinta nada. */
@Component({
  selector: 'mlt-campos-calculados',
  imports: [CampoArtefacto, Columna, Ref, forwardRef(() => ReglaDonde), RevisionCheck, Tabla, TextoEnlazado],
  templateUrl: './campos-calculados.html',
  styleUrl: './campos-calculados.scss',
})
export class CamposCalculados extends ArtefactosRegla {
  private readonly spec = inject(SpecService);

  /** El campo que calcula cada regla (por su id), para su chip. */
  protected readonly campos = computed(
    () => new Map(this.artefactos().map((r) => [r.id, this.spec.m.campoMencionado(r.entidad ?? '', r.campo ?? '')])),
  );
}
