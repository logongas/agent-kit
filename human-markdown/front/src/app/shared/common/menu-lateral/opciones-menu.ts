import { IdVista } from '../../../core/revision/claves-vista';

export interface OpcionMenu {
  id: IdVista;
  titulo: string;
  icono: string;
}

/** Las vistas de la app, en el orden del menú. La ruta de cada una es su `id`. */
export const OPCIONES_MENU: OpcionMenu[] = [
  { id: 'progreso', titulo: 'Progreso', icono: 'donut_large' },
  { id: 'contexto', titulo: 'Contexto', icono: 'description' },
  { id: 'requisitos', titulo: 'Requisitos', icono: 'checklist' },
  { id: 'actores', titulo: 'Actores', icono: 'group' },
  { id: 'entidades', titulo: 'Entidades', icono: 'database' },
  { id: 'diagramas-entidades', titulo: 'Diagramas de entidades', icono: 'account_tree' },
  { id: 'pantallas', titulo: 'Pantallas', icono: 'web' },
  { id: 'diagramas-pantallas', titulo: 'Diagramas de pantallas', icono: 'schema' },
  { id: 'casos', titulo: 'Casos de uso', icono: 'route' },
  { id: 'reglas', titulo: 'Reglas y validaciones', icono: 'rule' },
  { id: 'estados', titulo: 'Estados', icono: 'swap_horiz' },
  { id: 'pendiente', titulo: 'Pendiente', icono: 'help' },
];
