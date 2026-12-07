---
description: Tarea 20 de la Fase 3 - página Estados (features/estado/paginas) con la vista partida por entidad con ciclo de vida, mlt-diagrama-estados y colocación automática, y estado.routes.ts.
---

# 20 · Página Estados

## Objetivo

`/estados[/:entidad]`: lista de las entidades que cambian de estado y, a la derecha, su diagrama de estados (arrastrable) con el campo donde se guarda.

## Ficheros a crear

- `front/src/app/features/estado/paginas/estado.routes.ts`
- `front/src/app/features/estado/paginas/estado-pagina/estado-pagina.{ts,html,spec.ts}`
- `front/src/app/features/estado/paginas/estado-pagina/resumen-estados.ts` (+ `resumen-estados.spec.ts`)

## Contrato

```ts
// estado.routes.ts
export const routes: Routes = [{ matcher: matcherParametro('entidad'), title: 'Estados', loadComponent: () => import('./estado-pagina/estado-pagina').then((m) => m.EstadoPagina) }];

// resumen-estados.ts (TS puro)
/** «4 estados · 6 cambios». Los estados son los distintos de las transiciones sin contar «[*]». */
export function resumenDeEstados(st: { trans: { from: string; to: string }[] }): string;
```

`EstadoPagina`: `readonly entidad = input<string>();` `activo = computed(() => elegir(spec.m.estados, entidad(), (s) => s.entidad))`.

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" titulo="Estados">Las entidades que cambian de estado a lo largo de su vida y qué provoca cada cambio. Lo que va entre corchetes es la condición que se tiene que cumplir. Elige un diagrama en la lista; <b>arrastra</b> los estados para colocarlos donde se entienda mejor.</mlt-titulo>
  <mlt-vista-partida [seleccion]="activo()?.entidad ?? null" ask="lista de diagramas de estados">
    @for (st of spec.m.estados; track st.entidad) {
      <mlt-vista-partida-item [clave]="st.entidad" [titulo]="'Estados de ' + st.entidad" [sub]="resumen(st)" [enlace]="rutaDeEstados(st.entidad)" [ask]="'estados de ' + st.entidad">
        <mlt-revision-progreso progreso [claves]="['estados:' + st.entidad]" />
      </mlt-vista-partida-item>
    }
    @if (activo(); as st) {
      <mlt-cabecera-panel [titulo]="'Estados de ' + st.entidad" [clave]="'estados:' + st.entidad">
        <mlt-colocacion-automatica [clave]="clavePosicionesEstados(st.entidad)" />
      </mlt-cabecera-panel>
      <mlt-diagrama-estados [entidad]="st.entidad" />
    } @else { <mlt-nota>No hay entidades con estados.</mlt-nota> }
  </mlt-vista-partida>
</mlt-pagina>
```

- `mlt-diagrama-estados` (Fase 2) ya pinta la nota «Se guarda en el campo Entidad.campo» (enlace a `/entidades/<entidad>`) o el aviso «⚠️ X no tiene un campo enum con estos estados»: no repetirlo.
- `clavePosicionesEstados` es de `core/vista/claves-posiciones.ts` (tarea 05); es la misma clave con la que guarda el diagrama.
- Este diagrama no emite pulsaciones y no tiene `resaltar()` (el prototipo lo resalta solo con el ratón).

## Referencia del prototipo

`A-explorador.html`: `head('Estados', …)` (línea 945), `RENDER.estados` (≈ 944-973: `statesOf`, `reset`, `campoDeEstado`), `OPEN.estados` (≈ 1128). Capturas `A-explorador_estados.png`.

## Criterios de aceptación

- `/estados` elige la primera entidad; `/estados/Cuenta` la suya; la ficha de entidad enlaza a esta vista por el tipo del campo de estado.
- «↺ Colocación automática» aparece al arrastrar y devuelve la colocación automática.

## Tests esperados

`resumen-estados.spec.ts` (sin contar `[*]`, estados repetidos una vez, plural/singular); `estado-pagina.spec.ts` se crea con `setInput('entidad', …)`, `{ m }` con un diagrama de estados, falsos (`RevisionService`, `PosicionesService`), `provideRouter([])`.

## Fuera de alcance de la tarea

Registrar la ruta (tarea 22).
