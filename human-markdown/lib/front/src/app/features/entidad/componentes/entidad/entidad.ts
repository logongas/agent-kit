import { Component, computed, effect, forwardRef, inject, input, linkedSignal, untracked } from '@angular/core';

import { FlashService } from '../../../../core/navegacion/flash.service';
import { parametrosDeDetalle, rutaDeDiagrama, rutaDeEntidad } from '../../../../core/spec/enlaces';
import { CRUD, Entidad } from '../../../../core/spec/modelo';
import { cuantos } from '../../../../core/spec/referencias';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto } from '../../../../shared/common/artefacto/artefacto';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Ficha } from '../../../../shared/ui/componentes/ficha/ficha';
import { FichaFila } from '../../../../shared/ui/componentes/ficha-fila/ficha-fila';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Pestanas } from '../../../../shared/ui/componentes/pestanas/pestanas';
import { Texto } from '../../../../shared/ui/componentes/texto/texto';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { CamposCalculados } from '../../../regla/componentes/campos-calculados/campos-calculados';
import { CABECERAS_REGLAS } from '../../../regla/componentes/regla-comun';
import { Restricciones } from '../../../regla/componentes/restricciones/restricciones';
import { Campos } from '../campos/campos';
import { idDeCampo } from '../campos/filas-campos';
import { Operaciones } from '../operaciones/operaciones';

/** «2 campos · 1 relación», sin lo que no hay. */
function contados(...partes: [numero: number, singular: string, plural?: string][]): string {
  return partes
    .filter(([numero]) => numero > 0)
    .map(([numero, singular, plural]) => cuantos(numero, singular, plural))
    .join(' · ');
}

/**
 * Una entidad. Completa: su ficha, con una pestaña con un panel para sus campos y relaciones y otro para sus restricciones y cálculos, y otra para sus operaciones.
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
    Ficha,
    FichaFila,
    Nota,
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
  private readonly flash = inject(FlashService);

  /** Nombre del diagrama desde el que se abre la ficha; `null` si no se abre desde un diagrama. */
  readonly diagrama = input<string | null>(null);
  /** Lo que pone el chip resumido en vez del nombre («Lista de Movimientos»). */
  readonly texto = input<string>();

  /** Nombre de la operación a la que se llega por un enlace: se abre su pestaña y se destaca. */
  readonly operacion = input<string | null>();
  /** Nombre del campo al que se llega por un enlace: se abre la pestaña de datos y se destaca. */
  readonly campo = input<string | null>();

  protected readonly cabeceras = CABECERAS_REGLAS;
  /** La pestaña abierta de la ficha; se mantiene al pasar a otra entidad, salvo que se llegue a una operación o a un campo. */
  protected readonly pestana = linkedSignal<{ operacion: string | null | undefined; campo: string | null | undefined }, string>({
    source: () => ({ operacion: this.operacion(), campo: this.campo() }),
    computation: ({ operacion, campo }, antes) => (operacion ? 'operaciones' : campo ? 'datos' : (antes?.value ?? 'datos')),
  });

  constructor() {
    super();
    effect(() => {
      const operacion = this.operacion();
      const campo = this.campo();
      const entidad = this.artefacto().nombre;
      const destino = operacion ? `${entidad}.${operacion}` : campo ? idDeCampo(entidad, campo) : null;
      if (destino) untracked(() => this.flash.destacar(destino));
    });
  }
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

  /** Lo que dice la banda de cada panel de datos: «4 campos · 6 relaciones». */
  protected readonly resumenCampos = computed(() => {
    const e = this.artefacto();
    return contados([e.campos.length, 'campo'], [e.relaciones.length, 'relación', 'relaciones']);
  });
  protected readonly resumenReglas = computed(() => {
    const e = this.artefacto();
    return contados([e.restricciones.length, 'restricción', 'restricciones'], [e.calculados.length, 'cálculo']);
  });

  protected readonly askCampos = computed(() => `campos de ${this.artefacto().nombre}`);
  protected readonly askRelaciones = computed(() => `relaciones de ${this.artefacto().nombre}`);
  protected readonly askReglas = computed(() => `reglas de ${this.artefacto().nombre}`);
  protected readonly askRestricciones = computed(() => `restricciones de ${this.artefacto().nombre}`);
  protected readonly askCalculados = computed(() => `campos calculados de ${this.artefacto().nombre}`);
  protected readonly askAcciones = computed(() => `acciones de ${this.artefacto().nombre}`);
  protected readonly basicas = computed(() =>
    this.spec.m.operacionesDe(this.artefacto().nombre).filter((o) => CRUD.includes(o.nombre)),
  );
  protected readonly otras = computed(() =>
    this.spec.m.operacionesDe(this.artefacto().nombre).filter((o) => !CRUD.includes(o.nombre)),
  );
}
