import { Routes } from '@angular/router';

import { matcherParametro } from '../../../core/navegacion/matchers';

export const routes: Routes = [
  { matcher: matcherParametro('nombre'), title: 'Actores', loadComponent: () => import('./actor-pagina/actor-pagina').then((m) => m.ActorPagina) },
];
