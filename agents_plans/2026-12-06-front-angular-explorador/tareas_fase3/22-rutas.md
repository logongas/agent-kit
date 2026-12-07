---
description: Tarea 22 de la Fase 3 - app.routes.ts - las 12 rutas de las features como hijas de main-layout con loadChildren, y data robot false en progreso.
---

# 22 · Rutas en `app.routes.ts`

## Objetivo

Enganchar las 12 páginas al router: una ruta por vista del menú, hija de `main-layout`, que carga su `<f>.routes.ts` con `loadChildren` (como pide `agents_wiki/front/arquitectura.md`, «Rutas»).
La ruta `progreso` lleva `data: { robot: false }` (decisión de la fase).

## Ficheros a modificar

- `front/src/app/app.routes.ts`
- Crear `front/src/app/app.routes.spec.ts` (lo escribe el paso de tests)

## Contrato

Dentro de `children` de la ruta de `MainLayout` (se mantiene `{ path: '', pathMatch: 'full', redirectTo: 'progreso' }` y el `**` final, que sigue yendo a `progreso`), una entrada por vista, **en el orden de `OPCIONES_MENU`**:

| `path` | `loadChildren` (import de) | extra |
|---|---|---|
| `progreso` | `features/progreso/paginas/progreso.routes` | `data: { robot: false }` |
| `contexto` | `features/contexto/paginas/contexto.routes` | |
| `requisitos` | `features/requisito/paginas/requisito.routes` | |
| `actores` | `features/actor/paginas/actor.routes` | |
| `entidades` | `features/entidad/paginas/entidad.routes` | |
| `diagramas-entidades` | `features/diagrama-entidad/paginas/diagrama-entidad.routes` | |
| `pantallas` | `features/pantalla/paginas/pantalla.routes` | |
| `diagramas-pantallas` | `features/diagrama-pantalla/paginas/diagrama-pantalla.routes` | |
| `casos` | `features/caso-uso/paginas/caso-uso.routes` | |
| `reglas` | `features/regla/paginas/regla.routes` | |
| `estados` | `features/estado/paginas/estado.routes` | |
| `pendiente` | `features/pendiente/paginas/pendiente.routes` | |

```ts
{ path: 'progreso', data: { robot: false }, loadChildren: () => import('./features/progreso/paginas/progreso.routes').then((m) => m.routes) },
```

- El `path` de cada una es el `id` de su `OpcionMenu` (ya lo usan `menu-lateral` y `rutaDeVista`). Los títulos (`title:`) están en cada `<f>.routes.ts`, no aquí.
- `data` lo heredan las rutas hijas de `progreso.routes.ts` (la ruta `progreso` no tiene componente y el hijo tiene `path: ''`; es la herencia `emptyOnly` por defecto): comprobarlo en el navegador (`ActivatedRoute.snapshot.data` de la página). Que `main-layout` lea `robot` es de la Fase 4.
- Mantener un único import dinámico por feature (nada de importar `paginas/` de una feature desde otra).

## Referencia del prototipo

`route()` y `VIEWS` (≈ líneas 331-370): el orden y los ids de las vistas.

## Criterios de aceptación

- `ng build` genera un chunk perezoso por página y, ahora que hay rutas, **`RefPopover` sale en un chunk perezoso** (no en el de `Ref`), sin avisos de dependencias circulares.
- Todas las URL del menú cargan; `/loquesea` redirige a `/progreso`.
- Los enlaces entre piezas (`rutaDeReferencia`, `rutaDeEntidad`, `rutaDeEstados`, `rutaDeActor`, `rutaDeCaso`, `rutaDeDiagrama`, `rutaDeVista`) aterrizan en la ruta esperada.

## Tests esperados

`app.routes.spec.ts`: cada `id` de `OPCIONES_MENU` tiene su `path` en los hijos de `MainLayout`; `progreso` lleva `data.robot === false` y el resto no lleva `data.robot`; cada `loadChildren` resuelve a un array no vacío con `title` en todas sus rutas (invocándolo, sin renderizar nada).

## Fuera de alcance de la tarea

Que `main-layout` respete `data.robot` (Fase 4); `withInMemoryScrolling` (el scroll al elemento lo hace `FlashService`).
