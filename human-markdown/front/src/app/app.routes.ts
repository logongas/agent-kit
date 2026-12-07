import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./shared/common/main-layout/main-layout').then((m) => m.MainLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'progreso' },
      {
        path: 'progreso', data: { robot: false },
        loadChildren: () => import('./features/progreso/paginas/progreso.routes').then((m) => m.routes),
      },
      {
        path: 'contexto',
        loadChildren: () => import('./features/contexto/paginas/contexto.routes').then((m) => m.routes),
      },
      {
        path: 'requisitos',
        loadChildren: () => import('./features/requisito/paginas/requisito.routes').then((m) => m.routes),
      },
      {
        path: 'actores',
        loadChildren: () => import('./features/actor/paginas/actor.routes').then((m) => m.routes),
      },
      {
        path: 'entidades',
        loadChildren: () => import('./features/entidad/paginas/entidad.routes').then((m) => m.routes),
      },
      {
        path: 'diagramas-entidades',
        loadChildren: () => import('./features/diagrama-entidad/paginas/diagrama-entidad.routes').then((m) => m.routes),
      },
      {
        path: 'pantallas',
        loadChildren: () => import('./features/pantalla/paginas/pantalla.routes').then((m) => m.routes),
      },
      {
        path: 'diagramas-pantallas',
        loadChildren: () => import('./features/diagrama-pantalla/paginas/diagrama-pantalla.routes').then((m) => m.routes),
      },
      {
        path: 'casos',
        loadChildren: () => import('./features/caso-uso/paginas/caso-uso.routes').then((m) => m.routes),
      },
      {
        path: 'reglas',
        loadChildren: () => import('./features/regla/paginas/regla.routes').then((m) => m.routes),
      },
      {
        path: 'estados',
        loadChildren: () => import('./features/estado/paginas/estado.routes').then((m) => m.routes),
      },
      {
        path: 'pendiente',
        loadChildren: () => import('./features/pendiente/paginas/pendiente.routes').then((m) => m.routes),
      },
    ],
  },
  { path: '**', redirectTo: 'progreso' },
];
