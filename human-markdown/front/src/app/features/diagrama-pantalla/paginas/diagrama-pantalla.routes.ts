import { Routes } from '@angular/router';

import { matcherParametro } from '../../../core/navegacion/matchers';

export const routes: Routes = [
  {
    matcher: matcherParametro('diagrama'),
    title: 'Diagramas de pantallas',
    loadComponent: () => import('./diagrama-pantalla-pagina/diagrama-pantalla-pagina').then((m) => m.DiagramaPantallaPagina),
  },
];
