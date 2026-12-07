import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', title: 'Contexto', loadComponent: () => import('./contexto-pagina/contexto-pagina').then((m) => m.ContextoPagina) },
];
