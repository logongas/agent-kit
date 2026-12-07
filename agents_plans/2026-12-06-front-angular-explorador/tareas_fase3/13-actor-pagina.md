---
description: Tarea 13 de la Fase 3 - página Actores (features/actor/paginas) con la vista partida por actor y mlt-actor-ficha, y actor.routes.ts.
---

# 13 · Página Actores

## Objetivo

`/actores[/:nombre]`: lista de actores a la izquierda y, a la derecha, `mlt-actor-ficha` del elegido (sus casos de uso y operaciones sueltas).

## Ficheros a crear

- `front/src/app/features/actor/paginas/actor.routes.ts`
- `front/src/app/features/actor/paginas/actor-pagina/actor-pagina.{ts,html,spec.ts}`
- `front/src/app/features/actor/paginas/actor-pagina/resumen-actor.ts` (+ `resumen-actor.spec.ts`)

## Contrato

```ts
// actor.routes.ts
export const routes: Routes = [{ matcher: matcherParametro('nombre'), title: 'Actores', loadComponent: () => import('./actor-pagina/actor-pagina').then((m) => m.ActorPagina) }];

// resumen-actor.ts (TS puro)
/** «2 casos de uso · 1 operación» o «sin casos de uso». */
export function resumenDeActor(m: Especificacion, actor: { nombre: string }): string;
// casos = m.casosDeActor(nombre).length (cuantos(n,'caso de uso','casos de uso')), ops = m.operacionesSueltasDeActor(nombre).length (cuantos(n,'operación','operaciones')); unidos por ' · ', vacío → 'sin casos de uso'
```

`ActorPagina`: `readonly nombre = input<string>();` `actores = computed(() => spec.m.actores)`; `activo = computed(() => elegir(actores(), nombre(), (a) => a.nombre))` (`core/spec/seleccion.ts`, tarea 04).

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" titulo="Actores">Quién usa el sistema y qué hace en él. Elige un actor en la lista para ver sus casos de uso; pulsa uno para abrirlo.</mlt-titulo>
  <mlt-vista-partida [seleccion]="activo()?.nombre ?? null" ask="lista de actores">
    @for (a of actores(); track a.nombre) {
      <mlt-vista-partida-item [clave]="a.nombre" [titulo]="a.nombre" [sub]="resumen(a)" [enlace]="rutaDeActor(a.nombre)" [ask]="'actor ' + a.nombre">
        <mlt-revision-progreso progreso [claves]="['actor:' + a.nombre]" />
      </mlt-vista-partida-item>
    }
    @if (activo(); as a) { <mlt-actor-ficha [actor]="a" /> } @else { <mlt-nota>No hay nada que mostrar.</mlt-nota> }
  </mlt-vista-partida>
</mlt-pagina>
```

`mlt-actor-ficha` (Fase 2) ya trae cabecera con check `actor:<nombre>`, la nota (identifica, externo, puede, nota) y las filas pulsables de casos de uso y operaciones; recibe el actor de `m.actores`
(que ya lleva `puede: string[]`).

## Referencia del prototipo

`A-explorador.html`: `head('Actores', …)` (línea 901) y `RENDER.actores` (≈ 900-921). Capturas `A-explorador_actores.png`.

## Criterios de aceptación

- `/actores` elige el primer actor; `/actores/<nombre>` el suyo (con tildes y espacios decodificados); uno inexistente, el primero.
- El `sub` de cada actor sale de `resumenDeActor`.

## Tests esperados

`resumen-actor.spec.ts` (con casos, con operaciones, con ambos, sin nada); `actor-pagina.spec.ts` se crea con `setInput('nombre', …)`, `{ m }`, falsos de revisión, `provideRouter([])`.

## Fuera de alcance de la tarea

Registrar la ruta (tarea 22).
