---
description: Tarea 19 de la Fase 3 - página Reglas y validaciones (features/regla/paginas) con la vista partida por tipo de regla (VAL, RN, RES, CC, RUI), el propietario de cada regla y el destacado de la regla al llegar, y regla.routes.ts.
---

# 19 · Página Reglas y validaciones

## Objetivo

`/reglas[/:id]`: lista de los cinco tipos de regla a la izquierda y, a la derecha, todas las reglas del elegido con su propietario (la entidad, la acción o la pantalla donde
viven). `:id` es un tipo (`VAL`, `RN`, `RES`, `CC`, `RUI`) o un id de regla (`VAL-04`: se elige su tipo y se hace `flash` de la regla).

## Ficheros a crear

- `front/src/app/features/regla/paginas/regla.routes.ts`
- `front/src/app/features/regla/paginas/regla-pagina/regla-pagina.{ts,html,spec.ts}`
- `front/src/app/features/regla/paginas/regla-pagina/tipos-regla.ts` (+ `tipos-regla.spec.ts`)

## Contrato

```ts
// regla.routes.ts
export const routes: Routes = [{ matcher: matcherParametro('id'), title: 'Reglas y validaciones', loadComponent: () => import('./regla-pagina/regla-pagina').then((m) => m.ReglaPagina) }];

// tipos-regla.ts (TS puro)
export interface GrupoRegla { tipo: TipoRegla; nombre: string; que: string; reglas: Regla[]; }
// Los cinco, en este orden:
//  VAL «Validaciones»        «se comprueban antes; si fallan, no cambia nada»
//  RN  «Reglas de negocio»   «lo que el sistema hace después»
//  RES «Restricciones»       «se cumplen siempre»
//  CC  «Campos calculados»   «los pone el sistema»
//  RUI «Reglas de pantalla»  «solo cambian lo que se ve»
export function gruposDeReglas(m: Especificacion): GrupoRegla[];            // reglas = m.reglasDeTipo(tipo)
/** `id` es un tipo o un id de regla; devuelve el grupo activo (el primero si no se reconoce) y el id a destacar (el de la regla, o `null`). */
export function resolverGrupoRegla(m: Especificacion, id: string | null | undefined): { grupo: GrupoRegla; destacar: string | null };
```

`ReglaPagina` (inyecta `SpecService`, `FlashService`): `readonly id = input<string>();` `grupos = computed(() => gruposDeReglas(spec.m))`; `resolucion = computed(() => resolverGrupoRegla(spec.m, id()))`;
`effect(() => flash.destacar(resolucion().destacar))`.

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" titulo="Reglas y validaciones">
    Todas las reglas de la spec en una lista, por tipo. Cada una vive en un sitio: en la <b>entidad</b> (<mlt-chip-tipo tipo="RES" />, <mlt-chip-tipo tipo="CC" />), en una <b>acción</b> de la
    entidad (<mlt-chip-tipo tipo="VAL" />, <mlt-chip-tipo tipo="RN" />) o en una <b>pantalla</b> (<mlt-chip-tipo tipo="RUI" />); pulsa ese sitio para verla en su contexto. Elige un tipo en la lista.
  </mlt-titulo>
  <mlt-vista-partida [seleccion]="resolucion().grupo.tipo" ask="lista de tipos de regla">
    @for (g of grupos(); track g.tipo) {
      <mlt-vista-partida-item [clave]="g.tipo" [titulo]="g.nombre" [sub]="cuantos(g.reglas.length, 'regla') + ' · ' + g.que" [enlace]="['/reglas', g.tipo]" [ask]="g.nombre.toLowerCase() + ' (' + g.tipo + ')'">
        <mlt-revision-progreso progreso [claves]="idsDe(g)" />
        <mlt-chip-tipo [tipo]="g.tipo" />
      </mlt-vista-partida-item>
    }
    <mlt-cabecera-panel [titulo]="grupo.nombre" [ask]="grupo.nombre.toLowerCase() + ' (' + grupo.tipo + ')'" />
    @if (grupo.reglas.length) { <mlt-tarjeta> @for (r of grupo.reglas; track r.id) { <mlt-regla-fila [regla]="r" [conPropietario]="true" /> } </mlt-tarjeta> } @else { <mlt-nota>No hay reglas de este tipo.</mlt-nota> }
  </mlt-vista-partida>
</mlt-pagina>
```

- `mlt-regla-fila` (Fase 2) pone `id="VAL-04"` en su raíz, el check y, con `conPropietario`, el chip del propietario con enlace (`/entidades/<entidad>` o `/pantallas/<id>`) y los requisitos.
- En la descripción los tipos son `mlt-chip-tipo` (no interactivos), no `mlt-ref`.

## Referencia del prototipo

`A-explorador.html`: `head('Reglas y validaciones', …)` (línea 930), `RENDER.reglas` (≈ 929-943), `ruleRow(r, {owner:true})` (≈ 411-421), `OPEN.reglas` (≈ 1122). Capturas `A-explorador_reglas.png`.

## Criterios de aceptación

- `/reglas` elige «Validaciones»; `/reglas/RN` «Reglas de negocio»; `/reglas/VAL-04` elige «Validaciones» y destaca `VAL-04`; un id desconocido, el primero.
- Cada fila enseña su propietario; los tipos sin reglas enseñan «No hay reglas de este tipo.».
- Cambiar de tipo no recrea la página.

## Tests esperados

`tipos-regla.spec.ts` (los cinco grupos; `resolverGrupoRegla` con tipo, id de regla, desconocido y `undefined`); `regla-pagina.spec.ts` se crea con `setInput('id', 'VAL-01')`, `{ m }`, falsos (`RevisionService`, `FlashService`), `provideRouter([])`.

## Fuera de alcance de la tarea

Registrar la ruta (tarea 22).
