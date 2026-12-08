import { Component, computed, forwardRef, inject, signal } from '@angular/core';

import { rutaDePantalla } from '../../../../core/spec/enlaces';
import { Operacion, Pantalla, vistasDePestanas } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto, EstiloArtefacto } from '../../../../shared/common/artefacto/artefacto';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Pestanas } from '../../../../shared/ui/componentes/pestanas/pestanas';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { tonoDeTipo } from '../../../referencia/componentes/chip-tipo/chip-tipo';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { EntidadArtefacto } from '../../../entidad/componentes/entidad/entidad';
import { Operaciones } from '../../../entidad/componentes/operaciones/operaciones';
import { Pendientes } from '../../../pendiente/componentes/pendientes/pendientes';
import { ReglasPantalla } from '../../../regla/componentes/reglas-pantalla/reglas-pantalla';
import { Wireframe } from '../wireframe/wireframe';

/**
 * Una pantalla. Completa: su ficha, con una pestaña para sus datos, un boceto por pestaña, cómo se comporta y lo pendiente, y otra para
 * sus acciones (qué operación se lanza y cuándo). Resumida: el chip «P-nn · nombre» que lleva a ella. Solo código: `mlt-ref`.
 */
@Component({
  selector: 'mlt-pantalla',
  imports: [
    ChipResumido,
    forwardRef(() => EntidadArtefacto),
    EtiquetaSeccion,
    Nota,
    forwardRef(() => Operaciones),
    forwardRef(() => Pendientes),
    Pestanas,
    forwardRef(() => Ref),
    forwardRef(() => ReglasPantalla),
    RevisionCheck,
    Titulo,
    forwardRef(() => Wireframe),
  ],
  templateUrl: './pantalla.html',
  styleUrl: './pantalla.scss',
  host: {
    '[class.c-ficha-pantalla--resumido]': "estilo() === 'resumido'",
    '[class.c-ficha-pantalla--solo-codigo]': "estilo() === 'solo-codigo'",
    // El resumido lleva el `data-ask` en su chip
    '[attr.data-ask]': "estilo() === 'completo' ? ask() : null",
  },
})
export class PantallaArtefacto extends Artefacto<Pantalla, EstiloArtefacto> {
  private readonly spec = inject(SpecService);

  readonly claveRevision = computed(() => this.artefacto().id);
  /** La ficha de una pantalla no es el objetivo de ningún flash. */
  readonly idDom = computed(() => null);
  readonly ask = computed(() => `pantalla ${this.artefacto().id} · ${this.artefacto().nombre}`);

  /** El enlace y el tono del chip resumido. */
  protected readonly ruta = computed(() => rutaDePantalla(this.artefacto().id));
  protected readonly tono = tonoDeTipo('P');

  protected readonly askDatos = computed(() => `datos de ${this.artefacto().id}`);
  protected readonly askPendiente = computed(() => `pendiente de ${this.artefacto().id}`);
  protected readonly askAcciones = computed(() => `acciones en ${this.artefacto().id}`);
  protected readonly askReglas = computed(() => `reglas de la pantalla ${this.artefacto().id}`);
  protected readonly askCasos = computed(() => `casos de uso de ${this.artefacto().id}`);
  protected readonly datos = computed(() => this.spec.m.datosDePantalla(this.artefacto().id));
  protected readonly casos = computed(() => this.spec.m.casosDePantalla(this.artefacto().id));
  protected readonly vistas = computed(() => vistasDePestanas(this.artefacto()));
  protected readonly pendientes = computed(() => this.spec.m.pendienteDePantalla(this.artefacto().id));
  protected readonly acciones = computed(() => this.spec.m.accionesDePantalla(this.artefacto().id));

  /** Las operaciones que se lanzan desde la pantalla, en el orden de sus acciones. */
  protected readonly operaciones = computed(() => this.acciones().map((a) => a.operacion));
  /** Cuándo se lanza cada operación («al cargar · al pulsar un elemento»), por su `key`. */
  private readonly cuandos = computed(() => new Map(this.acciones().map((a) => [a.operacion.key, a.cuando.join(' · ')])));

  protected cuandoDe(operacion: Operacion): string {
    return this.cuandos().get(operacion.key) ?? '';
  }

  /** La pestaña abierta de la ficha; se mantiene al pasar a otra pantalla. */
  protected readonly pestana = signal('pantalla');
  protected readonly pestanas = computed(() => [
    { id: 'pantalla', titulo: 'Pantalla' },
    { id: 'acciones', titulo: 'Qué puedes hacer aquí', contador: this.operaciones().length },
  ]);

  /** Para pedir un cambio sobre una acción: qué operación, desde qué pantalla y cuándo. */
  protected readonly askAccion = (operacion: Operacion): string =>
    `acción ${operacion.entidad}.${operacion.nombre} de ${this.artefacto().id} (${this.cuandoDe(operacion)})`;
}
