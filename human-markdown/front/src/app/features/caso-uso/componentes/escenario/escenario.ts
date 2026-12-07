import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';

import { Escenario } from '../../../../core/spec/modelo';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Texto } from '../../../../shared/ui/componentes/texto/texto';
import { Tono } from '../../../../shared/ui/tono';
import { OperacionEnlace } from '../../../entidad/componentes/operacion-enlace/operacion-enlace';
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
  imports: [NgTemplateOutlet, Tarjeta, RevisionCheck, Ref, Chip, EtiquetaSeccion, Texto, TextoEnlazado, OperacionEnlace],
  templateUrl: './escenario.html',
  styleUrl: './escenario.scss',
})
export class EscenarioFicha {
  readonly escenario = input.required<Escenario>();

  protected readonly tono = computed<Tono>(() => ESC_TONOS[this.escenario().tipoEsc] ?? 'neutro');
  protected readonly nombreTipo = computed(() => ESC_TIPOS[this.escenario().tipoEsc] ?? this.escenario().tipoEsc);
  protected readonly ask = computed(() => `escenario ${this.escenario().id} · ${this.escenario().nombre}`);
}
