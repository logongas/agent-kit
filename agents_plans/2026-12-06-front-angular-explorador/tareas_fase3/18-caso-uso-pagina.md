---
description: Tarea 18 de la Fase 3 - página Casos de uso (features/caso-uso/paginas) con la vista partida por caso, mlt-caso-pane, la pestaña Flujo/Escenarios en la URL recordada entre casos y el destacado de ESC-nn, y caso-uso.routes.ts.
---

# 18 · Página Casos de uso

## Objetivo

`/casos[/:id[/escenarios]]`: lista de casos de uso a la izquierda y, a la derecha, `mlt-caso-pane` del elegido. `:id` es un `CU-nn` o un `ESC-nn` (se elige su caso, se abre
«Escenarios» y se hace `flash` del escenario). La pestaña va en la URL (`/casos/CU-04/escenarios`) y **se recuerda entre casos**.

## Ficheros a crear

- `front/src/app/features/caso-uso/paginas/caso-uso.routes.ts`
- `front/src/app/features/caso-uso/paginas/caso-uso-pagina/caso-uso-pagina.{ts,html,spec.ts}`
- `front/src/app/features/caso-uso/paginas/caso-uso-pagina/resolver-caso.ts` (+ `resolver-caso.spec.ts`)

## Contrato

```ts
// caso-uso.routes.ts
export const routes: Routes = [{ matcher: matcherCaso, title: 'Casos de uso', loadComponent: () => import('./caso-uso-pagina/caso-uso-pagina').then((m) => m.CasoUsoPagina) }];

// resolver-caso.ts (TS puro)
export type PestanaCaso = 'flujo' | 'escenarios';   // (o importar PestanaCaso de caso-pane.ts)
/**
 * `id` puede ser un `CU-nn` o un `ESC-nn`. `pestana` es la de la URL (o `null` si no hay).
 * - CU-nn → su caso y la pestaña de la URL (`null` = usar la recordada).
 * - ESC-nn → el caso del escenario, la pestaña `'escenarios'` y `destacar = 'ESC-nn'`.
 * - sin id o desconocido → el primer caso (`m.casos[0]`), pestaña de la URL, sin destacar.
 */
export function resolverCaso(m: Especificacion, id: string | null | undefined, pestana: string | null | undefined): { caso: CasoUso | undefined; pestana: PestanaCaso | null; destacar: string | null };
/** «5 pasos · 2 alternativas · 3 escenarios». */
export function resumenDeCaso(m: Especificacion, c: CasoUso): string;   // cuantos(pasos,'paso') · cuantos(alternativas,'alternativa') · cuantos(m.escenariosDe(c.id).length,'escenario')
```

`CasoUsoPagina` (inyecta `SpecService`, `FlashService`, `Router`):

- inputs `id` y `pestana` (los dos parámetros de `matcherCaso`); `resolucion = computed(() => resolverCaso(spec.m, id(), pestana()))`.
- `recordada = signal<PestanaCaso>('flujo')`; `effect(() => { const p = resolucion().pestana; if (p) recordada.set(p); })`; `activa = computed(() => resolucion().pestana ?? recordada())`.
- `effect(() => flash.destacar(resolucion().destacar))`.
- `elegirPestana(p)`: `recordada.set(p)` y `router.navigate(rutaDeCaso(caso.id, p), { replaceUrl: true })` (no añade entrada al historial, como el `replaceState` del prototipo).

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" titulo="Casos de uso">Lo que hace cada usuario, pantalla a pantalla. … (texto completo del prototipo) …</mlt-titulo>
  <mlt-vista-partida [seleccion]="resolucion().caso?.id ?? null" ask="lista de casos de uso">
    @for (c of spec.m.casos; track c.id) {
      <mlt-vista-partida-item [clave]="c.id" [titulo]="c.nombre" [sub]="resumen(c)" [enlace]="rutaDeCaso(c.id, recordada())" [ask]="'caso de uso ' + c.id + ' · ' + c.nombre">
        <mlt-revision-progreso progreso [claves]="[c.id]" />
        <mlt-chip-tipo tipo="CU">{{ c.id }}</mlt-chip-tipo>
      </mlt-vista-partida-item>
    }
    @if (resolucion().caso; as c) { <mlt-caso-pane [caso]="c" [pestana]="activa()" (pestanaChange)="elegirPestana($event)" /> } @else { <mlt-nota>No hay nada que mostrar.</mlt-nota> }
  </mlt-vista-partida>
</mlt-pagina>
```

- `mlt-caso-pane` (Fase 2): `pestana` es un `model<'flujo'|'escenarios'>`; se enlaza con `[pestana]` + `(pestanaChange)` (no `[(pestana)]`, por el tipo estrecho). Pone `id="CU-nn"` en el host y cada `mlt-escenario` `id="ESC-nn"`.
- La pestaña «Flujo» pinta `mlt-caso-arbol` (con ResizeObserver): **no debe redibujarse** al volver a la misma pestaña; ocultar/mostrar el panel no lo recrea (lo decide `mlt-caso-pane`).
- `/casos/CU-04/flujo` y `/casos/CU-04` son lo mismo: con `/flujo` se elige Flujo. Para el segundo caso la pestaña es la recordada (como `cuTab` del prototipo).
- Depende de la tarea 08: `mlt-caso-arbol` llama a `pantallaDelPaso` con alternativas «Nb».

## Referencia del prototipo

`A-explorador.html`: `head('Casos de uso', …)` (línea 923), `RENDER.casos` (≈ 922-927), `casoPane` (≈ 673-699: `cuTab`, `card._show`, `history.replaceState`), `OPEN.casos` (≈ 1130-1140). Capturas `A-explorador_casos.png`.

## Criterios de aceptación

- `/casos` elige el primer caso con la pestaña recordada (Flujo al inicio); `/casos/CU-04/escenarios` abre Escenarios y esa pestaña se mantiene al pulsar otro caso de la lista.
- `/casos/ESC-11` elige el caso del escenario, abre Escenarios y destaca `ESC-11`; un id desconocido, el primer caso.
- Cambiar de pestaña no crea una entrada nueva en el historial.
- Cambiar de caso no recrea la página.

## Tests esperados

`resolver-caso.spec.ts` (CU con/sin pestaña, ESC, desconocido, `undefined`, `resumenDeCaso`); `caso-uso-pagina.spec.ts` se crea con `setInput('id', 'CU-01')` y `setInput('pestana', 'escenarios')`, `{ m }`, falsos (`RevisionService`, `FlashService`), `provideRouter([])`; `elegirPestana` llama a `navigate` con `replaceUrl: true`.

## Fuera de alcance de la tarea

Registrar la ruta (tarea 22); el estilo de las flechas y la rejilla del árbol (Fase 5).
