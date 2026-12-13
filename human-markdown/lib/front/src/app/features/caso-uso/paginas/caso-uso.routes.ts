import { Routes } from '@angular/router';

import { matcherCaso } from '../../../core/navegacion/matchers';

export const routes: Routes = [
  {
    matcher: matcherCaso,
    title: 'Casos de uso',
    loadComponent: () => import('./caso-uso-pagina/caso-uso-pagina').then((m) => m.CasoUsoPagina),
  },
];
