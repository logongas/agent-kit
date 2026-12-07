---
description: Tarea 10 de la Fase 3 - página Progreso (features/progreso/paginas) con el total y una rueda por tipo de pieza, y progreso.routes.ts.
---

# 10 · Página Progreso

## Objetivo

La vista `/progreso`: título de la spec, el progreso total con «Exportar spec.json» y una tarjeta por grupo (Contexto, Entidades, Pantallas, Casos de uso, Pendiente)
con una rueda por tipo de pieza.

## Ficheros a crear

- `front/src/app/features/progreso/paginas/progreso.routes.ts`
- `front/src/app/features/progreso/paginas/progreso-pagina/progreso-pagina.{ts,html,spec.ts}`

## Contrato

```ts
// progreso.routes.ts
export const routes: Routes = [{ path: '', title: 'Progreso', loadComponent: () => import('./progreso-pagina/progreso-pagina').then((m) => m.ProgresoPagina) }];

// ProgresoPagina — sin selector; inyecta SpecService (spec) y ProgresoService (core/revision)
```

Plantilla:

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" [titulo]="spec.m.titulo">
    Cuánto falta por revisar: una rueda por tipo de pieza, <b>de rojo (falta casi todo) a verde (todo revisado)</b>; en el centro, lo que falta. Cada pieza cuenta solo su
    propio check (una pantalla no incluye sus RUI). <b>Pulsa una rueda</b> para ir a revisarlas.
  </mlt-titulo>
  <mlt-progreso-total />
  @for (grupo of progreso.grupos(); track grupo.nombre) { <mlt-progreso-grupo [grupo]="grupo" /> }
</mlt-pagina>
```

- Componentes ya hechos: `mlt-progreso-total` (sin inputs; usa `ProgresoService.total` y `ExportarService`) y `mlt-progreso-grupo [grupo]` (`GrupoContado`; cada tipo es un enlace a
  `rutaDeVista(tipo.vista)`). Sin leyenda de colores ni barra de tres tramos (decisión de la Fase 2).
- El `h1` es `spec.m.titulo` (el título de la spec), no el literal «Progreso». Esta ruta lleva `data: { robot: false }` (se pone en `app.routes.ts`, tarea 22).

## Referencia del prototipo

`A-explorador.html`: `progresoHead` (≈ línea 774-783), `RENDER.progreso` (≈ 799-808) y `PROG_GRUPOS` (≈ 708-737). Capturas `A-explorador_progreso.png`.

## Criterios de aceptación

- Pinta el título de la spec, el total y un `mlt-progreso-grupo` por grupo (los grupos y tipos vacíos no salen: ya lo filtra `gruposProgreso`).
- Sin `.scss`, sin colores ni `px`; solo `mlt-pagina`, `mlt-titulo` y los dos componentes de `progreso`.

## Tests esperados

`progreso-pagina.spec.ts`: se crea con un `SpecService` falso (`{ m }`) y un `ProgresoService` falso (`grupos` y `total` como señales); `provideRouter([])`; con 2 grupos pinta 2 `mlt-progreso-grupo`.

## Fuera de alcance de la tarea

Registrar la ruta en `app.routes.ts` y el `data` del robot (tarea 22).
