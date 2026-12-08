import { Component, computed, forwardRef, inject, input, signal } from '@angular/core';

import { parametrosDeDetalle, rutaDeDiagrama, rutaDeEntidad } from '../../../../core/spec/enlaces';
import { CRUD, Entidad } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Pestanas } from '../../../../shared/ui/componentes/pestanas/pestanas';
import { Texto } from '../../../../shared/ui/componentes/texto/texto';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { CamposCalculados } from '../../../regla/componentes/campos-calculados/campos-calculados';
import { CABECERAS_REGLAS } from '../../../regla/componentes/regla-comun';
import { Restricciones } from '../../../regla/componentes/restricciones/restricciones';
import { Campos } from '../campos/campos';
import { Operaciones } from '../operaciones/operaciones';

/**
 * Una entidad. Completa: su ficha, con una pestaña para sus campos y relaciones, restricciones y cálculos, y otra para sus operaciones.
 * Resumida: el chip con su nombre (o `texto`) que lleva a ella.
 * `mlt-campos` usa `mlt-entidad` para el tipo de las relaciones: se importan entre sí, de ahí el `forwardRef`.
 */
@Component({
  selector: 'mlt-entidad',
  imports: [
    CamposCalculados,
    forwardRef(() => Campos),
    ChipResumido,
    EtiquetaSeccion,
    Operaciones,
    Pestanas,
    Restricciones,
    RevisionCheck,
    Texto,
    TextoEnlazado,
    Titulo,
  ],
  templateUrl: './entidad.html',
  styleUrl: './entidad.scss',
  host: {
    '[class.c-ficha-entidad--resumido]': "estilo() === 'resumido'",
    // El resumido es un chip, que nunca lleva robot
    '[attr.data-ask]': "estilo() === 'completo' ? ask() : null",
  },
})
export class EntidadArtefacto extends Artefacto<Entidad> {
  private readonly spec = inject(SpecService);

  /** Nombre del diagrama desde el que se abre la ficha; `null` si no se abre desde un diagrama. */
  readonly diagrama = input<string | null>(null);
  /** Lo que pone el chip resumido en vez del nombre («Lista de Movimientos»). */
  readonly texto = input<string>();

  protected readonly cabeceras = CABECERAS_REGLAS;
  /** La pestaña abierta de la ficha; se mantiene al pasar a otra entidad. */
  protected readonly pestana = signal('datos');
  protected readonly pestanas = computed(() => [
    { id: 'datos', titulo: 'Datos' },
    { id: 'operaciones', titulo: 'Operaciones', contador: this.spec.m.operacionesPermitidasDe(this.artefacto().nombre).length },
  ]);
  /** El enlace del chip resumido: la ficha de la entidad o, desde un diagrama, su detalle dentro de él. */
  protected readonly ruta = computed(() => {
    const diagrama = this.diagrama();
    return diagrama !== null ? rutaDeDiagrama('entidades', diagrama) : rutaDeEntidad(this.artefacto().nombre);
  });
  protected readonly parametros = computed(() =>
    this.diagrama() !== null ? parametrosDeDetalle('entidades', this.artefacto().nombre) : undefined,
  );

  readonly claveRevision = computed(() => `entidad:${this.artefacto().nombre}`);
  /** La ficha de una entidad no es el objetivo de ningún flash. */
  readonly idDom = computed(() => null);
  readonly ask = computed(() => `entidad ${this.artefacto().nombre}`);

  protected readonly askAcciones = computed(() => `acciones de ${this.artefacto().nombre}`);
  protected readonly basicas = computed(() =>
    this.spec.m.operacionesDe(this.artefacto().nombre).filter((o) => CRUD.includes(o.nombre)),
  );
  protected readonly otras = computed(() =>
    this.spec.m.operacionesDe(this.artefacto().nombre).filter((o) => !CRUD.includes(o.nombre)),
  );
}
