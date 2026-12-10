import { booleanAttribute, Component, computed, forwardRef, inject, input } from '@angular/core';

import { Campo, Entidad, Regla } from '../../../../core/spec/modelo';
import { textoPlano } from '../../../../core/spec/referencias';
import { SpecService } from '../../../../core/spec/spec.service';
import { Artefactos } from '../../../../shared/common/artefacto/artefactos';
import { Chip } from '../../../../shared/ui/componentes/chip/chip';
import { Columna } from '../../../../shared/ui/componentes/columna/columna';
import { Nota } from '../../../../shared/ui/componentes/nota/nota';
import { Tabla } from '../../../../shared/ui/componentes/tabla/tabla';
import { Ref } from '../../../referencia/componentes/ref/ref';
import { TextoEnlazado } from '../../../referencia/componentes/texto-enlazado/texto-enlazado';
import { EntidadArtefacto } from '../entidad/entidad';
import { FilaCampo, filasDeCampos, idDeCampo } from './filas-campos';

/**
 * Los campos de una entidad en una tabla (nombre, tipo, restricciones y notas) o, con `relaciones`, sus relaciones como campos (nombre, con
 * quién y cuántos). Sin título ni check (se revisan con la entidad); sin filas no pinta nada.
 * `mlt-entidad` usa esta tabla y la tabla usa `mlt-entidad`: se importan entre sí, de ahí el `forwardRef`.
 */
@Component({
  selector: 'mlt-campos',
  imports: [Chip, Columna, forwardRef(() => EntidadArtefacto), Nota, Ref, Tabla, TextoEnlazado],
  templateUrl: './campos.html',
  styleUrl: './campos.scss',
})
export class Campos extends Artefactos<Campo> {
  private readonly spec = inject(SpecService);

  /** La entidad de los campos: de ella salen las relaciones, el campo de estado y las reglas. */
  readonly entidad = input.required<Entidad>();
  /** Nombre del diagrama desde el que se abre; las relaciones llevan al detalle dentro de él. `null` si no hay diagrama. */
  readonly diagrama = input<string | null>(null);

  /** Pinta las relaciones de la entidad en vez de sus campos. */
  readonly relaciones = input(false, { transform: booleanAttribute });

  protected readonly filas = computed(() =>
    filasDeCampos(this.spec.m, this.entidad(), this.artefactos()).filter((fila) => fila.relacion === this.relaciones()),
  );

  /** Lo que dice el chip de una `RES` de campo: su texto sin marcas de formato. */
  protected readonly textoDe = (regla: Regla): string => textoPlano(regla.texto);
  protected readonly claseFila = (fila: FilaCampo): string | null => (fila.relacion ? 'c-ficha-entidad__fila--relacion' : null);
  protected readonly idFila = (fila: FilaCampo): string => idDeCampo(this.entidad().nombre, fila.nombre);
  protected readonly askFila = (fila: FilaCampo): string => `campo ${fila.nombre}`;
}
