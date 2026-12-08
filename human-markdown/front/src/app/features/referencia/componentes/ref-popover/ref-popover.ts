import { Component, computed, forwardRef, inject, input, output } from '@angular/core';

import { propietarioDeRegla } from '../../../../core/spec/modelo';
import { rutaDeReferencia } from '../../../../core/spec/enlaces';
import { NOMBRES_TIPO, REGLA_TIPOS, tipoRef } from '../../../../core/spec/referencias';
import { SpecService } from '../../../../core/spec/spec.service';
import { Aviso } from '../../../../shared/ui/componentes/aviso/aviso';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Texto } from '../../../../shared/ui/componentes/texto/texto';
import { Tono } from '../../../../shared/ui/tono';
import { Wireframe } from '../../../pantalla/componentes/wireframe/wireframe';
import { CampoCalculado } from '../../../regla/componentes/campo-calculado/campo-calculado';
import { ReglaNegocio } from '../../../regla/componentes/regla-negocio/regla-negocio';
import { ReglaPantalla } from '../../../regla/componentes/regla-pantalla/regla-pantalla';
import { Restriccion } from '../../../regla/componentes/restriccion/restriccion';
import { Validacion } from '../../../regla/componentes/validacion/validacion';
import { Ref } from '../ref/ref';
import { TextoEnlazado } from '../texto-enlazado/texto-enlazado';

/**
 * Ficha emergente de una referencia (`R-01`, `VAL-04`, `CU-02`…): su contenido según el tipo y el botón «Ir a…».
 * Una regla se enseña con el componente de su tipo (`mlt-validacion`…), sin `id`: la ficha puede estar abierta encima de la tabla que tiene su fila.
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
    forwardRef(() => Ref),
    forwardRef(() => ReglaNegocio),
    forwardRef(() => ReglaPantalla),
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
  protected readonly ruta = computed(() => rutaDeReferencia(this.id()));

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

  /** Casos de uso y reglas que cubren el requisito. */
  protected readonly cubren = computed(() => {
    const r = this.requisito();
    if (!r) return [];
    const c = this.spec.m.coberturaDeReq(r.id);
    return [...c.casos.map((x) => x.id), ...c.reglas.map((x) => x.id)];
  });
  protected readonly escenariosDeRegla = computed(() => this.spec.m.escenariosDeRegla(this.id()).map((e) => e.id));
  protected readonly escenariosDeCaso = computed(() => this.spec.m.escenariosDe(this.id()).map((e) => e.id));

  protected readonly tonoPrioridad = computed<Tono>(() => {
    switch (this.requisito()?.prioridad) {
      case 'imprescindible':
        return 'peligro';
      case 'deseable':
        return 'aviso';
      default:
        return 'neutro';
    }
  });
}
