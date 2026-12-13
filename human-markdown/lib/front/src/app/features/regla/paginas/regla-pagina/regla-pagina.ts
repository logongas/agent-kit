import { Component, computed, effect, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { FlashService } from '../../../../core/navegacion/flash.service';
import { parametrosDeReferencia, rutaDeReferencia } from '../../../../core/spec/enlaces';
import { SpecService } from '../../../../core/spec/spec.service';
import { CabeceraPanel } from '../../../../shared/common/cabecera-panel/cabecera-panel';
import { RevisionProgreso } from '../../../../shared/common/revision-progreso/revision-progreso';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Tarjeta } from '../../../../shared/ui/componentes/tarjeta/tarjeta';
import { Titulo } from '../../../../shared/ui/componentes/titulo/titulo';
import { VistaPartidaItem } from '../../../../shared/ui/componentes/vista-partida-item/vista-partida-item';
import { Pagina } from '../../../../shared/ui/layout/pagina/pagina';
import { VistaPartida } from '../../../../shared/ui/layout/vista-partida/vista-partida';
import { ChipTipo } from '../../../referencia/componentes/chip-tipo/chip-tipo';
import { CamposCalculados } from '../../componentes/campos-calculados/campos-calculados';
import { ReglasNegocio } from '../../componentes/reglas-negocio/reglas-negocio';
import { ReglasPantalla } from '../../componentes/reglas-pantalla/reglas-pantalla';
import { Restricciones } from '../../componentes/restricciones/restricciones';
import { Validaciones } from '../../componentes/validaciones/validaciones';
import { GrupoRegla, gruposDeReglas, resolverGrupoRegla } from './tipos-regla';

/** Vista Reglas y validaciones: los cinco tipos de regla a la izquierda y, a la derecha, la tabla de las reglas del elegido, con dónde vive cada una. */
@Component({
  imports: [
    CabeceraPanel,
    CamposCalculados,
    ChipTipo,
    Nota,
    Pagina,
    ReglasNegocio,
    ReglasPantalla,
    Restricciones,
    RevisionProgreso,
    Tarjeta,
    Titulo,
    Validaciones,
    VistaPartida,
    VistaPartidaItem,
  ],
  templateUrl: './regla-pagina.html',
})
export class ReglaPagina {
  private readonly spec = inject(SpecService);
  private readonly flash = inject(FlashService);
  private readonly router = inject(Router);

  /** Un tipo de regla o el id de una regla; sin él (o desconocido) se elige el primer tipo. */
  readonly id = input<string>();

  protected readonly grupos = computed(() => gruposDeReglas(this.spec.m));
  protected readonly resolucion = computed(() => resolverGrupoRegla(this.spec.m, this.id()));

  constructor() {
    effect(() => this.flash.destacar(this.resolucion().destacar));
    // Una RES de campo no tiene página propia: su enlace lleva a la fila de su campo en la entidad.
    effect(() => {
      const regla = this.resolucion().redirigir;
      const ruta = regla && rutaDeReferencia(regla.id, regla);
      if (regla && ruta) void this.router.navigate(ruta, { queryParams: parametrosDeReferencia(regla), replaceUrl: true });
    });
  }

  protected idsDe(g: GrupoRegla): string[] {
    return g.reglas.map((r) => r.id);
  }
}
