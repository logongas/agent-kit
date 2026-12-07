---
description: Tarea 07 de la Fase 1 - mlt-pestanas sobre mat-tab-nav-bar y mlt-tabla con mlt-columna sobre mat-table, genéricas, con plantilla de celda opcional.
---

# 07 · `mlt-pestanas`, `mlt-tabla` y `mlt-columna`

## Objetivo

Las pestañas (Flujo · Escenarios del caso de uso) y la tabla de campos de la ficha de entidad como componentes genéricos.

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`:

- `pestanas/pestanas.ts` / `.html` / `.spec.ts`
- `tabla/tabla.ts` / `.html` / `.spec.ts`
- `columna/columna.ts` / `.spec.ts`

Sin `.scss`.

## Contrato

**`mlt-pestanas`** (`Pestanas`) — por dentro `mat-tab-nav-bar` + `mat-tab-nav-panel` (`@angular/material/tabs`):

- Input `pestanas = input.required<{ id: string; titulo: string; contador?: number }[]>()`.
- `activa = model.required<string>()` (el `id` activo; la página lo sincroniza con la ruta o con una variable recordada).
- Proyección: `<ng-content />` dentro del `mat-tab-nav-panel`. La página decide qué enseña según `activa()`.
- Cada pestaña: `<a mat-tab-link [active]="..." (click)="activa.set(p.id)">` con `titulo` y `(contador)` si lo hay; accesible por
  teclado (Enter/Espacio). Si `mat-tab-link` sobre un `<a>` sin `href` da problemas, usar `<button mat-tab-link>` (documentarlo
  en un comentario).
- BEM `c-pestanas`, `c-pestanas__contador`.

**`mlt-tabla`** (`Tabla`) y **`mlt-columna`** (`Columna`) — por dentro `mat-card` (salvo `[conTarjeta]="false"`) y `mat-table`
(`@angular/material/table`):

- `Tabla`: `datos = input.required<readonly unknown[]>()`, `conTarjeta = input(true)`, `pulsable = input(false)`,
  `filaPulsada = output<unknown>()`, `claseFila = input<(fila: unknown) => string | null>()` (para filas especiales, p. ej. la de
  relación). Recoge sus columnas con `contentChildren(Columna)` y construye los `matColumnDef` dinámicos desde ellas
  (`@for`, `ViewContainerRef`/`ngTemplateOutlet` para la celda).
- `Columna` (sin plantilla propia; solo datos, selector `mlt-columna`): `campo = input.required<string>()`,
  `titulo = input.required<string>()`, `destacada = input(false)` (monoespaciada/negrita en el prototipo), `numerica = input(false)`,
  y `celda = contentChild(TemplateRef)` con contexto `{ $implicit: fila }`. Sin plantilla, se pinta `fila[campo]`.
- Uso previsto:

  ```html
  <mlt-tabla [datos]="filas()" [conTarjeta]="false" [claseFila]="claseFila">
    <mlt-columna campo="nombre" titulo="Campo" destacada />
    <mlt-columna campo="tipo" titulo="Tipo">
      <ng-template let-fila><span class="...">{{ fila.tipo }}</span></ng-template>
    </mlt-columna>
    <mlt-columna campo="nota" titulo="Notas"><ng-template let-fila><mlt-texto-enlazado [texto]="fila.nota" /></ng-template></mlt-columna>
  </mlt-tabla>
  ```
- BEM `c-tabla`, `c-tabla__celda`, `c-tabla__celda--destacada`, `c-tabla__celda--numerica`, `c-tabla__fila--pulsable`.
- Aviso: el modelo de datos de la app **no** se importa aquí (`Campo`, `Relacion`…): el componente es genérico (`unknown`/genéricos de TS).

## Referencia del prototipo

`src/A-explorador.html`:

- Tabla de campos: `entidadDetalle` 1036-1067 (cabecera `Campo · Tipo · Notas`; celdas con contenido propio: tipo enlazado a
  estados, `span.mod`, notas con referencias; filas de relación `tr.rel-row`). CSS aprox. 92-98 (`.ftable`).
- Pestañas: `casoPane` 675-701 (`button.cu-tab`, `.on`, contador en `small`, `show(t)`, pestaña recordada en la variable de módulo
  `cuTab`, `history.replaceState` con `/escenarios`); CSS aprox. 194-198.
- Wiki: `agents_wiki/front/arquitectura.md` (ejemplo `<mlt-tabla pulsable (filaPulsada)="…"> <mlt-columna campo titulo destacada />`).

## Criterios de aceptación

- Pulsar una pestaña cambia `activa` y marca `active` en el `mat-tab-link` correspondiente; los contadores salen.
- `mlt-tabla` pinta una fila por dato y una columna por `mlt-columna`, en el orden de la plantilla; con plantilla de celda se
  usa esa; sin ella, `fila[campo]`.
- `pulsable` + clic en una fila emite `filaPulsada` con el dato; sin `pulsable` no emite.
- `conTarjeta=false` no pinta `mat-card`.
- Añadir o quitar una `mlt-columna` con `@if` actualiza la tabla.

## Tests esperados

- «Se crea» de `Pestanas` (`setInput('pestanas', [...])` y `activa`) y de `Tabla` dentro de un host de test con columnas.
- Pestañas: clic cambia `activa`; el contador aparece.
- Tabla: número de filas y columnas, plantilla de celda frente a valor directo, `filaPulsada`, `claseFila`.
- Si jsdom da problemas con `mat-tab-nav-bar` (mide anchos), documentar el motivo y mockear lo mínimo en el test.

## Fuera de alcance de la tarea

La ficha de entidad y su tabla concreta (Fase 2), el estilo (monoespaciado, cabecera en mayúsculas), ordenar/paginar, y la
sincronización de la pestaña con la URL.
