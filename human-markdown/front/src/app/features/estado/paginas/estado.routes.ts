import { Routes } from '@angular/router';

import { matcherParametro } from '../../../core/navegacion/matchers';

export const routes: Routes = [
  {
    matcher: matcherParametro('entidad'),
    title: 'Estados',
    loadComponent: () => import('./estado-pagina/estado-pagina').then((m) => m.EstadoPagina),
  },
];
