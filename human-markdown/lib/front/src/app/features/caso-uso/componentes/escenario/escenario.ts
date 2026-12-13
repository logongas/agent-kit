import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, forwardRef, inject } from '@angular/core';

import { rutaDeCaso } from '../../../../core/spec/enlaces';
import { Escenario, Operacion, Paso } from '../../../../core/spec/modelo';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefacto, EstiloArtefacto } from '../../../../shared/common/artefacto/artefacto';
import { ChipResumido } from '../../../../shared/common/artefacto/chip-resumido/chip-resumido';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { EtiquetaSeccion } from '../../../../shared/ui/componentes/etiqueta-seccion/etiqueta-seccion';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Texto } from '../../../../shared/ui/componentes/texto/texto';
import { Tono } from '../../../../shared/ui/tono';
import { OperacionFicha } from '../../../entidad/componentes/operacion/operacion';
import { tonoDeTipo } from '../../../referencia/componentes/chip-tipo/chip-tipo';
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

/**
 * Un escenario de un caso de uso: el caso con datos concretos. Completo: su tarjeta, con la partida, los pasos y qué se espera.
 * Resumido: el chip «ESC-nn · nombre» que lleva a él, en su caso de uso. Solo código: `mlt-ref`.
 */
@Component({
  selector: 'mlt-escenario',
  imports: [
    NgTemplateOutlet,
    Tarjeta,
    RevisionCheck,
    forwardRef(() => Ref),
    Chip,
    ChipResumido,
    EtiquetaSeccion,
    Texto,
    forwardRef(() => TextoEnlazado),
    forwardRef(() => OperacionFicha),
  ],
  templateUrl: './escenario.html',
  styleUrl: './escenario.scss',
})
export class EscenarioArtefacto extends Artefacto<Escenario, EstiloArtefacto> {
  private readonly spec = inject(SpecService);

  readonly claveRevision = computed(() => this.artefacto().id);
  /** Solo la tarjeta es el objetivo del flash, y solo si no se pide `sinId`. */
  readonly idDom = computed(() => (this.estilo() === 'completo' && !this.sinId() ? this.artefacto().id : null));
  readonly ask = computed(() => `escenario ${this.artefacto().id} · ${this.artefacto().nombre}`);

  /** El enlace y el tono del chip resumido. */
  protected readonly ruta = computed(() => rutaDeCaso(this.artefacto().id));
  protected readonly tonoChip = tonoDeTipo('ESC');

  /** El tono de la tarjeta y de su chip, según el tipo de escenario. */
  protected readonly tono = computed<Tono>(() => ESC_TONOS[this.artefacto().tipoEsc] ?? 'neutro');
  protected readonly nombreTipo = computed(() => ESC_TIPOS[this.artefacto().tipoEsc] ?? this.artefacto().tipoEsc);

  /** La operación que lanza un paso, si existe en la spec. */
  protected operacionDe(paso: Paso): Operacion | undefined {
    return paso.accion ? this.spec.m.accion(paso.accion.entidad, paso.accion.nombre) : undefined;
  }
}
