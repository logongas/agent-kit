import { Routes } from '@angular/router';

import { matcherParametro } from '../../../core/navegacion/matchers';

export const routes: Routes = [
  {
    matcher: matcherParametro('diagrama'),
    title: 'Diagramas de entidades',
    loadComponent: () => import('./diagrama-entidad-pagina/diagrama-entidad-pagina').then((m) => m.DiagramaEntidadPagina),
  },
];
