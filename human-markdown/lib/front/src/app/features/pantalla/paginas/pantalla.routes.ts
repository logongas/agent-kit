import { Routes } from '@angular/router';

import { matcherParametro } from '../../../core/navegacion/matchers';

export const routes: Routes = [
  {
    matcher: matcherParametro('id'),
    title: 'Pantallas',
    loadComponent: () => import('./pantalla-pagina/pantalla-pagina').then((m) => m.PantallaPagina),
  },
];
