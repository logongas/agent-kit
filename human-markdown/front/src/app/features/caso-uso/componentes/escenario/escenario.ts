import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';

import { Escenario, Operacion, Paso } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Texto } from '../../../../shared/ui/componentes/texto/texto';
import { Tono } from '../../../../shared/ui/tono';
import { OperacionFicha } from '../../../entidad/componentes/operacion/operacion';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';

/** Nombre legible de cada tipo de escenario. */
const ESC_TIPOS: Record<string, string> = {
  feliz: 'Camino feliz',
  error: 'Error',
  alternativa: 'Alternativa',
  pantalla: 'Lo que se ve',
};

/** Tono de cada tipo de escenario. */
const ESC_TONOS: Record<string, Tono> = {
  feliz: 'exito',
  error: 'peligro',
  alternativa: 'neutro',
  pantalla: 'acento',
};

/** Un escenario de un caso de uso: el caso con datos concretos (partida, pasos y qué se espera). */
@Component({
  selector: 'mlt-escenario',
  imports: [NgTemplateOutlet, Tarjeta, RevisionCheck, Ref, Chip, EtiquetaSeccion, Texto, TextoEnlazado, OperacionFicha],
  templateUrl: './escenario.html',
  styleUrl: './escenario.scss',
})
export class EscenarioFicha {
  private readonly spec = inject(SpecService);

  readonly escenario = input.required<Escenario>();

  protected readonly tono = computed<Tono>(() => ESC_TONOS[this.escenario().tipoEsc] ?? 'neutro');
  protected readonly nombreTipo = computed(() => ESC_TIPOS[this.escenario().tipoEsc] ?? this.escenario().tipoEsc);
  protected readonly ask = computed(() => `escenario ${this.escenario().id} · ${this.escenario().nombre}`);

  /** La operación que lanza un paso, si existe en la spec. */
  protected operacionDe(paso: Paso): Operacion | undefined {
    return paso.accion ? this.spec.m.accion(paso.accion.entidad, paso.accion.nombre) : undefined;
  }
}
