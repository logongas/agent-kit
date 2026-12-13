import { Routes } from '@angular/router';

import { matcherParametro } from '../../../core/navegacion/matchers';

export const routes: Routes = [
  {
    matcher: matcherParametro('nombre'),
    title: 'Entidades',
    loadComponent: () => import('./entidad-pagina/entidad-pagina').then((m) => m.EntidadPagina),
  },
];
