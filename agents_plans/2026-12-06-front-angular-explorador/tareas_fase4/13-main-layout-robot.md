---
description: Tarea 13 de la Fase 4 - cambio sobre main-layout (Fase 0) - pone mlt-robot en el marco, solo con la spec cargada y solo si la ruta activa no lleva data.robot a false (Progreso), leyéndolo con datoDeRuta en cada NavigationEnd.
---

# 13 · `main-layout` pone el robot y respeta `data.robot`

## Objetivo

`mlt-robot` (tarea 10) sale en todas las vistas menos en Progreso (la ruta `progreso` lleva `data: { robot: false }`, Fase 3: no es contenido de la spec). Cambio sobre **código anterior**: el marco.

## Ficheros a modificar

- `front/src/app/shared/common/main-layout/main-layout.ts`, `main-layout.html` y `main-layout.spec.ts` (ampliado sin debilitar los actuales).

## Contrato

```ts
// main-layout.ts
private readonly router = inject(Router);
/** `false` cuando la ruta activa lleva `data: { robot: false }`; se recalcula en cada navegación terminada. */
protected readonly robotActivo = toSignal(
  this.router.events.pipe(
    filter((e) => e instanceof NavigationEnd),
    startWith(null),
    map(() => datoDeRuta(this.router.routerState.snapshot.root, 'robot') !== false),
  ),
  { initialValue: true },
);
```

```html
<!-- main-layout.html: junto al router-outlet, dentro del mismo @if que protege lo que necesita los datos (ADR-09) -->
@if (spec.modelo() && robotActivo()) {
  <mlt-robot />
}
```

Va después de `</mat-sidenav-container>` o dentro de `mat-sidenav-content`, donde menos moleste al `position: fixed` (da igual: el botón fijo es de la ventana). `Robot` se añade a `imports`. `datoDeRuta` es de `core/navegacion/datos-ruta` (tarea 02).

Comprobar con `ng build` y en navegador que `routerState.snapshot.root` tiene ya la ruta activa cuando se emite `NavigationEnd`.

## Referencia

`front/src/app/app.routes.ts:10` (`data: { robot: false }`), `app.routes.spec.ts:37-44`, ADR-09 de `agents_wiki/front/ADR.md`.

## Criterios de aceptación

- En `/progreso` no hay `mlt-robot` en el DOM; al navegar a otra vista sale, y al volver a Progreso desaparece.
- Mientras la spec no ha cargado (o si falla) no se crea.
- El resto del marco no cambia.

## Tests esperados

(Los escribe el paso de tests; los actuales siguen verdes.) `main-layout.spec.ts`: sustituir `Robot` por un falso con `overrideComponent` (como `MenuFalso`) y comprobar con rutas de prueba (`{ path: 'progreso', data: { robot: false }, … }` y `{ path: 'pagina', … }`) que sale en `pagina` y no en `progreso`, y que no sale sin `spec.modelo()`.

## Fuera de alcance de la tarea

El robot en sí (10); el helper (02).
