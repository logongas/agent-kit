---
description: Tarea 14 de la Fase 3 - página Entidades (features/entidad/paginas) con la vista partida por entidad y mlt-ficha-entidad, y entidad.routes.ts.
---

# 14 · Página Entidades

## Objetivo

`/entidades[/:nombre]`: lista de entidades y, a la derecha, `mlt-ficha-entidad` de la elegida (campos, relaciones, reglas y operaciones).

## Ficheros a crear

- `front/src/app/features/entidad/paginas/entidad.routes.ts`
- `front/src/app/features/entidad/paginas/entidad-pagina/entidad-pagina.{ts,html,spec.ts}`
- `front/src/app/features/entidad/paginas/entidad-pagina/resumen-entidad.ts` (+ `resumen-entidad.spec.ts`)

## Contrato

```ts
// entidad.routes.ts
export const routes: Routes = [{ matcher: matcherParametro('nombre'), title: 'Entidades', loadComponent: () => import('./entidad-pagina/entidad-pagina').then((m) => m.EntidadPagina) }];

// resumen-entidad.ts (TS puro)
/** «5 campos · 3 operaciones». */
export function resumenDeEntidad(m: Especificacion, e: Entidad): string;
// cuantos(e.campos.length + e.relaciones.length, 'campo') + ' · ' + cuantos(m.operacionesPermitidasDe(e.nombre).length, 'operación', 'operaciones')
```

`EntidadPagina`: `readonly nombre = input<string>();` `activa = computed(() => elegir(spec.m.entidades, nombre(), (e) => e.nombre))`.

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" titulo="Entidades">Qué información guarda el sistema. <b>Elige una entidad en la lista</b> para ver sus campos, sus reglas y qué se puede hacer con ella. Para verlas juntas y cómo se relacionan, ve a «Diagramas de entidades».</mlt-titulo>
  <mlt-vista-partida [seleccion]="activa()?.nombre ?? null" ask="lista de entidades">
    @for (e of spec.m.entidades; track e.nombre) {
      <mlt-vista-partida-item [clave]="e.nombre" [titulo]="e.nombre" [sub]="resumen(e)" [enlace]="rutaDeEntidad(e.nombre)" [ask]="'entidad ' + e.nombre">
        <mlt-revision-progreso progreso [claves]="['entidad:' + e.nombre]" />
      </mlt-vista-partida-item>
    }
    @if (activa(); as e) { <mlt-ficha-entidad [entidad]="e" /> } @else { <mlt-nota>No hay nada que mostrar.</mlt-nota> }
  </mlt-vista-partida>
</mlt-pagina>
```

`mlt-ficha-entidad` (Fase 2) lleva su cabecera con check `entidad:<nombre>`, la tabla de campos (relaciones como campos, tipo de estado enlazado a `/estados/<entidad>`), RES, CC y las operaciones. Sin `diagrama` (tarea 09): sus relaciones enlazan a `/entidades/<destino>`.

## Referencia del prototipo

`A-explorador.html`: `head('Entidades', …)` (línea 838) y `RENDER.entidades` (≈ 837-843), `entidadDetalle` (≈ 1036). Capturas `A-explorador_entidades.png`.

## Criterios de aceptación

- `/entidades` elige la primera; `/entidades/Cuenta` la suya; una relación de la ficha lleva a `/entidades/<destino>` y cambia la entidad activa **sin recrear la página**.

## Tests esperados

`resumen-entidad.spec.ts`; `entidad-pagina.spec.ts` se crea con `setInput('nombre', 'Cuenta')`, `{ m }`, falsos de revisión, `provideRouter([])`.

## Fuera de alcance de la tarea

Registrar la ruta (tarea 22).
