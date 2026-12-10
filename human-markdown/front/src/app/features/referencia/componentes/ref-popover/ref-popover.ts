import { Component, computed, forwardRef, inject, input, output } from '@angular/core';

import { propietarioDeRegla } from '../../../../core/spec/modelo';
import { parametrosDeReferencia, rutaDeReferencia } from '../../../../core/spec/enlaces';
import { NOMBRES_TIPO, REGLA_TIPOS, tipoRef } from '../../../../core/spec/referencias';
import { SpecService } from '../../../../core/spec/spec.service';
import { Aviso } from '../../../../shared/ui/componentes/aviso/aviso';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Texto } from '../../../../shared/ui/componentes/texto/texto';
import { EscenarioArtefacto } from '../../../caso-uso/componentes/escenario/escenario';
import { Wireframe } from '../../../pantalla/componentes/wireframe/wireframe';
import { PendienteArtefacto } from '../../../pendiente/componentes/pendiente/pendiente';
import { CampoCalculado } from '../../../regla/componentes/campo-calculado/campo-calculado';
import { ReglaNegocio } from '../../../regla/componentes/regla-negocio/regla-negocio';
import { ReglaPantalla } from '../../../regla/componentes/regla-pantalla/regla-pantalla';
import { Restriccion } from '../../../regla/componentes/restriccion/restriccion';
import { Validacion } from '../../../regla/componentes/validacion/validacion';
import { RequisitoArtefacto } from '../../../requisito/componentes/requisito/requisito';
import { Ref } from '../ref/ref';
import { TextoEnlazado } from '../texto-enlazado/texto-enlazado';

/**
 * Ficha emergente de una referencia (`R-01`, `VAL-04`, `CU-02`…): su contenido según el tipo y el botón «Ir a…».
 * Un requisito, una regla, un escenario, un supuesto o una pregunta se enseñan completos con el componente de su tipo (`mlt-requisito`, `mlt-validacion`…), sin `id`: la ficha
 * puede estar abierta encima de la tabla o de la tarjeta que ya lo tiene.
 * Un supuesto o una pregunta se pueden contestar desde la ficha.
 * Los componentes de `forwardRef` usan `mlt-ref`, que abre esta ficha: se importan entre sí.
 */
@Component({
  selector: 'mlt-ref-popover',
  imports: [
    Aviso,
    Chip,
    EtiquetaSeccion,
    Texto,
    forwardRef(() => CampoCalculado),
    forwardRef(() => EscenarioArtefacto),
    forwardRef(() => PendienteArtefacto),
    forwardRef(() => Ref),
    forwardRef(() => ReglaNegocio),
    forwardRef(() => ReglaPantalla),
    forwardRef(() => RequisitoArtefacto),
    forwardRef(() => Restriccion),
    forwardRef(() => TextoEnlazado),
    forwardRef(() => Validacion),
    forwardRef(() => Wireframe),
  ],
  templateUrl: './ref-popover.html',
  styleUrl: './ref-popover.scss',
})
export class RefPopover {
  private readonly spec = inject(SpecService);

  readonly id = input.required<string>();
  /** Se emite al pulsar «Ir a …» (quien abre la ficha la cierra). */
  readonly ir = output<void>();

  protected readonly tipo = computed(() => tipoRef(this.id()));
  protected readonly nombreTipo = computed(() => NOMBRES_TIPO[this.tipo()] ?? this.tipo());
  protected readonly existe = computed(() => !!this.spec.m.byId[this.id()]);
  protected readonly ruta = computed(() => rutaDeReferencia(this.id(), this.regla()));
  /** Los parámetros de `ruta`: el campo a destacar si la regla es una `RES` de campo. */
  protected readonly parametros = computed(() => parametrosDeReferencia(this.regla()));

  protected readonly requisito = computed(() => this.spec.m.requisito(this.id()));
  protected readonly regla = computed(() => this.spec.m.regla(this.id()));
  protected readonly caso = computed(() => this.spec.m.caso(this.id()));
  protected readonly escenario = computed(() => this.spec.m.escenario(this.id()));
  protected readonly pantalla = computed(() => this.spec.m.pantalla(this.id()));
  protected readonly pendiente = computed(() => {
    const x = this.spec.m.byId[this.id()];
    return x && (x.tipo === 'S' || x.tipo === 'Q') ? x : undefined;
  });

  /** Dónde vive la regla: «Transferencia › Enviar», «Cuenta» o «P-04». */
  protected readonly propietario = computed(() => {
    const r = this.regla();
    return r ? propietarioDeRegla(r) : '';
  });
  protected readonly esRegla = computed(() => (REGLA_TIPOS as readonly string[]).includes(this.tipo()));

  protected readonly escenariosDeRegla = computed(() => this.spec.m.escenariosDeRegla(this.id()).map((e) => e.id));
  protected readonly escenariosDeCaso = computed(() => this.spec.m.escenariosDe(this.id()).map((e) => e.id));
}
