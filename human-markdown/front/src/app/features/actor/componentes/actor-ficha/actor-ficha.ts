import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { rutaDeCaso, rutaDeEntidad } from '../../../../core/spec/enlaces';
import { cuantos } from '../../../../core/spec/referencias';
import { SpecService } from '../../../../core/spec/spec.service';
import { SpecActor } from '../../../../api/spec/spec.model';
import { RevisionCheck } from '../../../../shared/common/revision-check/revision-check';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';

/** Una fila pulsable de la ficha: un caso de uso o una operación suelta del actor. */
interface FilaActor {
  clave: string;
  ask: string;
  /** Id del caso de uso, si la fila es un caso de uso. */
  id: string | null;
  titulo: string;
  requisitos: string[];
  sub: string;
  ruta: string[];
}

/** La ficha de un actor: quién es y los casos de uso y operaciones sueltas que puede hacer, cada uno como una fila pulsable. */
@Component({
  selector: 'mlt-actor-ficha',
  imports: [Nota, Ref, RevisionCheck, Tarjeta, TextoEnlazado, Titulo],
  templateUrl: './actor-ficha.html',
  styleUrl: './actor-ficha.scss',
})
export class ActorFicha {
  private readonly spec = inject(SpecService);
  private readonly router = inject(Router);

  /** Un elemento de `Especificacion.actores`. */
  readonly actor = input.required<SpecActor & { puede: string[] }>();

  protected readonly ask = computed(() => `actor ${this.actor().nombre}`);
  protected readonly claveRevision = computed(() => `actor:${this.actor().nombre}`);

  protected readonly libre = computed(() => this.spec.m.puedeLibreDeActor(this.actor().nombre));

  /** Las partes presentes de la línea de descripción (la nota va aparte porque se enlaza). */
  protected readonly descripcion = computed(() => {
    const a = this.actor();
    return [a.identifica && `Se identifica con ${a.identifica}`, a.externo && 'Sistema externo', this.libre().length && `Puede: ${this.libre().join(', ')}`].filter(
      (parte): parte is string => !!parte,
    );
  });
  protected readonly hayDescripcion = computed(() => this.descripcion().length > 0 || !!this.actor().nota);

  protected readonly filas = computed<FilaActor[]>(() => {
    const m = this.spec.m;
    const nombre = this.actor().nombre;
    const casos = m.casosDeActor(nombre).map<FilaActor>((c) => ({
      clave: c.id,
      ask: `caso de uso ${c.id} · ${c.nombre}`,
      id: c.id,
      titulo: c.nombre,
      requisitos: c.requisitos,
      sub: `${cuantos(c.pasos.length, 'paso')} · ${cuantos(c.alternativas.length, 'alternativa')}`,
      ruta: rutaDeCaso(c.id),
    }));
    const operaciones = m.operacionesSueltasDeActor(nombre).map<FilaActor>((o) => ({
      clave: o.key,
      ask: `acción ${o.nombre} de ${o.entidad}`,
      id: null,
      titulo: `${o.entidad} › ${o.nombre}`,
      requisitos: o.requisitos,
      sub: `${cuantos(o.valida.length, 'validación', 'validaciones')} · ${cuantos(o.hace.length, 'regla')}`,
      ruta: rutaDeEntidad(o.entidad),
    }));
    return [...casos, ...operaciones];
  });

  protected pulsar(evento: Event, fila: FilaActor): void {
    if ((evento.target as Element | null)?.closest('a, .c-ref')) return;
    void this.router.navigate(fila.ruta);
  }
}
