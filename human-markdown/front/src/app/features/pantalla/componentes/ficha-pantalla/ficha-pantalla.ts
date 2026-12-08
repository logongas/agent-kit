import { Component, computed, inject, input } from '@angular/core';

import { rutaDeEntidad } from '../../../../core/spec/enlaces';
import { Operacion, Pantalla, vistasDePestanas } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { DosPaneles } from '../../../../shared/ui/layout/dos-paneles/dos-paneles';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { Operaciones } from '../../../entidad/componentes/operaciones/operaciones';
import { ReglasPantalla } from '../../../regla/componentes/reglas-pantalla/reglas-pantalla';
import { Wireframe } from '../wireframe/wireframe';

/** La ficha de una pantalla: sus datos, un boceto por pestaña, lo pendiente, sus acciones (qué operación se lanza y cuándo) y cómo se comporta. */
@Component({
  selector: 'mlt-ficha-pantalla',
  imports: [
    Chip,
    DosPaneles,
    EtiquetaSeccion,
    Nota,
    Operaciones,
    Ref,
    ReglasPantalla,
    RevisionCheck,
    TextoEnlazado,
    Titulo,
    Wireframe,
  ],
  templateUrl: './ficha-pantalla.html',
  styleUrl: './ficha-pantalla.scss',
  host: { '[attr.data-ask]': 'ask()' },
})
export class FichaPantalla {
  private readonly spec = inject(SpecService);

  readonly pantalla = input.required<Pantalla>();

  protected readonly rutaDeEntidad = rutaDeEntidad;
  protected readonly ask = computed(() => `pantalla ${this.pantalla().id} · ${this.pantalla().nombre}`);
  protected readonly askDatos = computed(() => `datos de ${this.pantalla().id}`);
  protected readonly askPendiente = computed(() => `pendiente de ${this.pantalla().id}`);
  protected readonly askAcciones = computed(() => `acciones en ${this.pantalla().id}`);
  protected readonly askReglas = computed(() => `reglas de la pantalla ${this.pantalla().id}`);
  protected readonly askCasos = computed(() => `casos de uso de ${this.pantalla().id}`);
  protected readonly datos = computed(() => this.spec.m.datosDePantalla(this.pantalla().id));
  protected readonly casos = computed(() => this.spec.m.casosDePantalla(this.pantalla().id));
  protected readonly vistas = computed(() => vistasDePestanas(this.pantalla()));
  protected readonly pendientes = computed(() => this.spec.m.pendienteDePantalla(this.pantalla().id));
  protected readonly acciones = computed(() => this.spec.m.accionesDePantalla(this.pantalla().id));

  /** Las operaciones que se lanzan desde la pantalla, en el orden de sus acciones. */
  protected readonly operaciones = computed(() => this.acciones().map((a) => a.operacion));
  /** Cuándo se lanza cada operación («al cargar · al pulsar un elemento»), por su `key`. */
  private readonly cuandos = computed(() => new Map(this.acciones().map((a) => [a.operacion.key, a.cuando.join(' · ')])));

  protected cuandoDe(operacion: Operacion): string {
    return this.cuandos().get(operacion.key) ?? '';
  }

  /** Para pedir un cambio sobre una acción: qué operación, desde qué pantalla y cuándo. */
  protected readonly askAccion = (operacion: Operacion): string =>
    `acción ${operacion.entidad}.${operacion.nombre} de ${this.pantalla().id} (${this.cuandoDe(operacion)})`;
}
