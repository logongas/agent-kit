import type { Vista } from '../../../../../../../grafo/index.ts';
import type { OpcionMenu } from '../../../../shared/common/menu-lateral/menu-lateral';

/** La única opción fija. Su `id` está vacío, que no lo puede estar el de una vista. */
export const TODO_EL_CODIGO: OpcionMenu = { id: '', nombre: 'Todo el código' };

/** «Todo el código» y después las vistas, en el orden en que vienen. */
export function opcionesDeMenu(vistas: readonly Vista[]): OpcionMenu[] {
  return [TODO_EL_CODIGO, ...vistas.map(({ id, nombre }) => ({ id, nombre }))];
}
