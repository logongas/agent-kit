import { Routes } from '@angular/router';

import { matcherParametro } from '../../../core/navegacion/matchers';

export const routes: Routes = [
  {
    matcher: matcherParametro('id'),
    title: 'Pendiente de decidir',
    loadComponent: () => import('./pendiente-pagina/pendiente-pagina').then((m) => m.PendientePagina),
  },
];
