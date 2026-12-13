import { Routes } from '@angular/router';

import { matcherParametro } from '../../../core/navegacion/matchers';

export const routes: Routes = [
  {
    matcher: matcherParametro('id'),
    title: 'Requisitos',
    loadComponent: () => import('./requisito-pagina/requisito-pagina').then((m) => m.RequisitoPagina),
  },
];
