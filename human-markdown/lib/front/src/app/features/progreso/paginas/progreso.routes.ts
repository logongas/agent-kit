import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', title: 'Progreso', loadComponent: () => import('./progreso-pagina/progreso-pagina').then((m) => m.ProgresoPagina) },
];
