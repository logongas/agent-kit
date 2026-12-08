import { Component, computed, inject, input } from '@angular/core';

import { CRUD, Entidad } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { Texto } from '../../../../shared/ui/componentes/texto/texto';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { DosPaneles } from '../../../../shared/ui/layout/dos-paneles/dos-paneles';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { CamposCalculados } from '../../../regla/componentes/campos-calculados/campos-calculados';
import { CABECERAS_REGLAS } from '../../../regla/componentes/regla-comun';
import { Restricciones } from '../../../regla/componentes/restricciones/restricciones';
import { Operaciones } from '../operaciones/operaciones';
import { FilaCampo, filasDeCampos } from './filas-campos';

/** Ficha de una entidad: sus campos y relaciones, sus restricciones y cálculos, y sus operaciones. */
@Component({
  selector: 'mlt-ficha-entidad',
  imports: [
    CamposCalculados,
    Chip,
    Columna,
    DosPaneles,
    EtiquetaSeccion,
    Nota,
    Operaciones,
    Ref,
    Restricciones,
    RevisionCheck,
    Tabla,
    Texto,
    TextoEnlazado,
    Titulo,
  ],
  templateUrl: './ficha-entidad.html',
  styleUrl: './ficha-entidad.scss',
  host: { '[attr.data-ask]': 'ask()' },
})
export class FichaEntidad {
  private readonly spec = inject(SpecService);

  readonly entidad = input.required<Entidad>();
  /** Nombre del diagrama desde el que se abre la ficha; `null` si no se abre desde un diagrama. */
  readonly diagrama = input<string | null>(null);

  protected readonly cabeceras = CABECERAS_REGLAS;
  protected readonly ask = computed(() => `entidad ${this.entidad().nombre}`);
  protected readonly askAcciones = computed(() => `acciones de ${this.entidad().nombre}`);
  protected readonly claveRevision = computed(() => `entidad:${this.entidad().nombre}`);
  protected readonly filas = computed(() => filasDeCampos(this.spec.m, this.entidad(), this.diagrama()));
  protected readonly basicas = computed(() =>
    this.spec.m.operacionesDe(this.entidad().nombre).filter((o) => CRUD.includes(o.nombre)),
  );
  protected readonly otras = computed(() =>
    this.spec.m.operacionesDe(this.entidad().nombre).filter((o) => !CRUD.includes(o.nombre)),
  );

  protected readonly claseFila = (fila: FilaCampo): string | null => (fila.relacion ? 'c-ficha-entidad__fila--relacion' : null);
  protected readonly askFila = (fila: FilaCampo): string => `campo ${fila.nombre}`;
}
