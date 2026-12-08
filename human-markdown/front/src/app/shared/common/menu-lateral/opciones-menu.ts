import { IdVista } from '../../../core/revision/claves-vista';

export interface OpcionMenu {
  id: IdVista;
  titulo: string;
  icono: string;
}

export interface GrupoMenu {
  /** Sin título: las opciones generales de arriba del todo. */
  titulo: string | null;
  opciones: OpcionMenu[];
}

/** Las vistas de la app, agrupadas y en el orden del menú. La ruta de cada una es su `id`. */
export const GRUPOS_MENU: GrupoMenu[] = [
  {
    titulo: null,
    opciones: [
      { id: 'progreso', titulo: 'Progreso', icono: 'donut_large' },
      { id: 'pendiente', titulo: 'Pendiente', icono: 'help' },
    ],
  },
  {
    titulo: 'General',
    opciones: [
      { id: 'contexto', titulo: 'Contexto', icono: 'description' },
      { id: 'actores', titulo: 'Actores', icono: 'group' },
      { id: 'requisitos', titulo: 'Requisitos', icono: 'checklist' },
    ],
  },
  {
    titulo: 'Datos',
    opciones: [
      { id: 'entidades', titulo: 'Entidades', icono: 'database' },
      { id: 'diagramas-entidades', titulo: 'Diagramas de entidades', icono: 'account_tree' },
      { id: 'estados', titulo: 'Estados', icono: 'swap_horiz' },
      { id: 'reglas', titulo: 'Reglas y validaciones', icono: 'rule' },
    ],
  },
  {
    titulo: 'Interfaz',
    opciones: [
      { id: 'pantallas', titulo: 'Pantallas', icono: 'web' },
      { id: 'diagramas-pantallas', titulo: 'Diagramas de pantallas', icono: 'schema' },
    ],
  },
  {
    titulo: 'Comportamiento',
    opciones: [{ id: 'casos', titulo: 'Casos de uso', icono: 'route' }],
  },
];

export const OPCIONES_MENU: OpcionMenu[] = GRUPOS_MENU.flatMap((g) => g.opciones);
