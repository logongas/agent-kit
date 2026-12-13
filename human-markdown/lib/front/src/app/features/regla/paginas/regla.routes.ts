import { Routes } from '@angular/router';

import { matcherParametro } from '../../../core/navegacion/matchers';

export const routes: Routes = [
  {
    matcher: matcherParametro('id'),
    title: 'Reglas y validaciones',
    loadComponent: () => import('./regla-pagina/regla-pagina').then((m) => m.ReglaPagina),
  },
];
