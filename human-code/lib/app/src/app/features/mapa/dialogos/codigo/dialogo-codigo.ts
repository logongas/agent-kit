import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  type Signal,
} from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';

import { crearArbol, type Grafo, type Id, type Version } from '../../../../../../../grafo/index.ts';
import {
  Conmutador,
  type OpcionConmutador,
} from '../../../../shared/ui/componentes/conmutador/conmutador';
import { Dialogo } from '../../../../shared/ui/componentes/dialogo/dialogo';
import { Pestanas } from '../../../../shared/ui/componentes/pestanas/pestanas';
import { Codigo } from '../../componentes/codigo/codigo';
import { colorear, type CodigoColoreado } from '../../componentes/codigo/colorear';
import { calcularDiff } from '../../componentes/codigo/diff';
import { DiffDeCodigo } from '../../componentes/codigo/diff-de-codigo';
import { grafoQueSeVe } from '../../componentes/visor/fundir';
import { NO_EXISTE, pestanasDeCodigo } from './pestanas-de-codigo';
import { textoSobre } from './texto-sobre';

export interface DatosCodigo {
  /** El original, sin fundir: de él se lee el código. */
  readonly grafo: Grafo;
  /** El edificio pulsado. */
  readonly id: Id;
  readonly version: Version;
  /** Si las implementaciones salen por separado en el mapa. Solo cambia el estado que se enseña. */
  readonly implementaciones: boolean;
}

/** Lo que se ve de un fichero que ha cambiado. */
type Modo = 'cambios' | 'completo';

/** El código de un edificio, con una pestaña por fichero. Se abre con `CodigoService`. */
@Component({
  selector: 'hc-dialogo-codigo',
  imports: [Codigo, Conmutador, DiffDeCodigo, Dialogo, Pestanas],
  templateUrl: './dialogo-codigo.html',
  styleUrl: './dialogo-codigo.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DialogoCodigo {
  private readonly datos = inject<DatosCodigo>(MAT_DIALOG_DATA);

  /** El edificio tal como sale en el mapa: con sus implementaciones fundidas, el estado es el de todas. */
  protected readonly edificio = crearArbol(
    grafoQueSeVe(this.datos.grafo, this.datos.implementaciones),
  ).pieza(this.datos.id);
  protected readonly estado = this.datos.grafo.estados
    .filter(({ id }) => id === this.edificio.estado)
    .map((estado) => ({ ...estado, texto: textoSobre(estado.color) }))[0];

  protected readonly noExiste = NO_EXISTE[this.datos.version];
  protected readonly modos: readonly OpcionConmutador<Modo>[] = [
    { valor: 'cambios', nombre: 'Cambios' },
    { valor: 'completo', nombre: 'Completo' },
  ];
  protected readonly ficheros = pestanasDeCodigo(this.datos.grafo, this.datos.id).map((pestana) => {
    const { antes, ahora } = this.datos.grafo.ficheros[pestana.ruta];
    return {
      ...pestana,
      /** El de la versión que se mira, o `null` si en ella no está. */
      codigo: this.coloreado(pestana.ruta, this.datos.version),
      /** Si se puede ver el diff: depende del fichero, no del estado del edificio. En «Antes», nunca. */
      cambia: this.datos.version === 'ahora' && antes !== null && ahora !== null && antes !== ahora,
      /** Cada pestaña recuerda el suyo mientras el diálogo esté abierto. */
      modo: signal<Modo>('cambios'),
      antes: this.coloreado(pestana.ruta, 'antes'),
      /** Como el coloreado: se calcula al verlo y queda guardado. */
      diff: computed(() => calcularDiff(antes ?? '', ahora ?? '')),
    };
  });
  protected readonly pestanas = this.ficheros.map(({ ruta, nombre, papel }) => ({
    id: ruta,
    titulo: nombre,
    nota: papel,
  }));
  protected readonly activa = signal(this.ficheros[0]?.ruta ?? '');

  /** Se colorea la primera vez que se lee, al abrir la pestaña, y queda guardado mientras el diálogo esté abierto. */
  private coloreado(ruta: string, version: Version): Signal<CodigoColoreado | null> {
    const { lenguaje, [version]: texto } = this.datos.grafo.ficheros[ruta];
    return computed(() => (texto === null ? null : colorear(texto, lenguaje)));
  }
}
