---
description: Tarea 03 de la Fase 5 - cambio sobre styles/s02_vendor/material - un mat.<componente>-overrides por cada componente de Material que usa la app (botón, botón de icono, icono, campo, barra de progreso, snackbar, toolbar, sidenav, lista, pestañas, tabla) y ajuste de card y dialog; ADR-04 queda descartado.
---

# 03 · Overrides de Material

## Objetivo

Que Material tenga el aspecto del prototipo **solo con sus mixins `mat.<componente>-overrides`** (ADR-02: nada de `.mdc-*` ni `.mat-mdc-*`) y con valores `var(--mlt-sys-*)`. Esta tarea **sustituye a
ADR-04**: no hay botón propio; los `matButton` y `matIconButton` se estilan aquí.

## Ficheros a crear o modificar

Todos en `front/src/styles/s02_vendor/material/` salvo `_index.scss`:

- **Crear**: `_button.scss`, `_icon-button.scss`, `_icon.scss`, `_form-field.scss`, `_progress-bar.scss`, `_snack-bar.scss`, `_toolbar.scss`, `_sidenav.scss`, `_list.scss`, `_tabs.scss`, `_table.scss`.
- **Modificar**: `_card.scss`, `_dialog.scss`, `_sistema.scss` (solo si hace falta, ver abajo).
- **Modificar** `front/src/styles/s02_vendor/_index.scss`: un `@forward "material/<nombre>";` por cada fichero nuevo (hoy solo reenvía `sistema`, `dialog` y `card`).

## Contrato

Sintaxis (la misma que `_card.scss`): `@use '@angular/material' as mat;` y `html { @include mat.<comp>-overrides(( token: var(--mlt-sys-…), … )); }`. Los nombres de token son los de Material **sin el prefijo del
componente**; un nombre que no exista da un `@error` en la compilación (se comprueba con `ng build`). Tokens válidos verificados en `node_modules/@angular/material` 22.3.2:

| Mixin | Tokens a usar (todos existen) | Valor |
|---|---|---|
| `mat.button-overrides` (relleno, `matButton="filled"`) | `filled-container-color`, `filled-label-text-color`, `filled-container-shape`, `filled-container-height`, `filled-horizontal-padding`, `filled-label-text-weight` | `principal-4`, `blanco-9`, `border-radius-5`, `width-9`, `padding-7`, `font-weight-semibold` |
| ídem, `matButton="outlined"` | `outlined-label-text-color`, `outlined-outline-color`, `outlined-outline-width`, `outlined-container-shape`, `outlined-container-height`, `outlined-horizontal-padding`, `outlined-label-text-weight` | `pizarra-1`, `pizarra-8`, `border-width-fino`, `border-radius-5`, `width-9`, `padding-7`, `font-weight-medium` |
| ídem, `matButton` (texto) | `text-label-text-color`, `text-container-shape`, `text-container-height`, `text-label-text-weight` | `principal-4`, `border-radius-5`, `width-9`, `font-weight-medium` |
| `mat.icon-button-overrides` | `icon-color`, `container-shape`, `state-layer-color` | `pizarra-4`, `border-radius-8`, `pizarra-1` |
| `mat.icon-overrides` | `color` | `inherit` (palabra clave) |
| `mat.form-field-overrides` (outlined, ver tarea 12) | `outlined-outline-color`, `outlined-hover-outline-color`, `outlined-focus-outline-color`, `outlined-outline-width`, `outlined-focus-outline-width`, `outlined-container-shape`, `outlined-input-text-color`, `outlined-label-text-color`, `outlined-focus-label-text-color`, `outlined-caret-color`, `container-text-size` | `pizarra-8`, `pizarra-6`, `principal-4`, `border-width-fino`, `border-width-medio`, `border-radius-5`, `pizarra-1`, `pizarra-5`, `principal-4`, `principal-4`, `font-size-5` |
| `mat.progress-bar-overrides` | `active-indicator-color`, `track-color`, `active-indicator-height`, `track-height`, `track-shape` | `principal-4`, `principal-9`, `width-2`, `width-2`, `border-radius-8` |
| `mat.snack-bar-overrides` | `container-color`, `supporting-text-color`, `container-shape`, `button-color`, `supporting-text-size` | `pizarra-1`, `blanco-9`, `border-radius-6`, `principal-7`, `font-size-5` |
| `mat.toolbar-overrides` | `container-background-color`, `container-text-color` | `pizarra-1`, `blanco-9` (la cabecera es oscura como el menú; el contenido es claro) |
| `mat.sidenav-overrides` | `container-background-color`, `container-text-color`, `container-width`, `container-shape`, `content-background-color`, `content-text-color`, `container-divider-color`, `scrim-color` | `pizarra-1`, `pizarra-7`, `var(--mlt-sys-ancho-menu)`, `0`, `pizarra-9`, `pizarra-1`, `pizarra-2`, `pizarra-1` (scrim: el menú en modo `over`; si no admite `var(--…)` con opacidad, dejar el de Material y anotarlo) |
| `mat.list-overrides` | `list-item-container-shape`, `list-item-label-text-color`, `list-item-label-text-size`, `list-item-leading-icon-color`, `list-item-hover-label-text-color`, `list-item-hover-state-layer-color`, `list-item-hover-state-layer-opacity`, `active-indicator-color`, `active-indicator-shape` | `border-radius-5`, `pizarra-7`, `font-size-5`, `pizarra-7`, `blanco-9`, `blanco-9`, `opacity-fantasma`, `principal-4`, `border-radius-5` |
| `mat.tabs-overrides` | `active-indicator-color`, `active-indicator-height`, `active-label-text-color`, `inactive-label-text-color`, `active-hover-label-text-color`, `inactive-hover-label-text-color`, `divider-color`, `divider-height`, `label-text-size`, `label-text-weight`, `container-height` | `principal-4`, `border-width-medio`, `principal-4`, `pizarra-5`, `principal-4`, `pizarra-1`, `pizarra-8`, `border-width-fino`, `font-size-5`, `font-weight-bold`, `width-10` |
| `mat.table-overrides` | `background-color`, `header-headline-color`, `header-headline-size`, `header-headline-weight`, `row-item-label-text-color`, `row-item-label-text-size`, `row-item-outline-color`, `row-item-outline-width`, `header-container-height`, `row-item-container-height` | `blanco-9`, `pizarra-5`, `font-size-3`, `font-weight-bold`, `pizarra-1`, `font-size-5`, `pizarra-8`, `border-width-fino`, `width-10`, `width-10` |
| `mat.card-overrides` (ajuste) | los ya usados + `elevated-container-color` y `outlined-outline-width` | mantener `blanco-9` y `border-radius-6`; la tarjeta del prototipo lleva sombra **y** borde fino (`A:26`): la sombra sale de `box-shadow-2` (ya está) y el borde lo pone `mlt-tarjeta` (tarea 09); no tocar `outlined-*` salvo para dejar `outlined-outline-color: pizarra-8` |
| `mat.dialog-overrides` (ajuste) | `container-shape`, `container-color`, `container-elevation-shadow`, `container-max-width` | `border-radius-6` se mantiene (**la plantilla de la wiki dice `border-radius-4`; el front y el prototipo, `A:89`, 16px/12px, usan el grande**: dejar `border-radius-6` y apuntarlo en el informe para la Fase 6); `box-shadow-5`; `container-max-width: none` |

- **`filled-container-height` / `container-height`**: es la única longitud de la escala (`--mlt-sys-width-N`: 0, 1, 4 y de 4 en 4 hasta 40 px) para alturas; `width-9` = 32 px, `width-10` = 36 px, `width-2` = 4 px, `width-11` = 40 px. Si un
  token de Material no acepta `var()` (algún token numérico interno), se deja el de Material y se anota.
- Si algún token de la lista no existiera en la versión instalada, **no se inventa**: se usa el más parecido de la lista de tokens válidos de `node_modules/@angular/material/<comp>/_m3-<comp>.scss` y se anota.
- **`_sistema.scss`**: ya apunta todos los `--mat-sys-*` de color a `--mlt-sys-*`. Solo añadir los de **forma** (`corner-*`) si Material los usa y no están, y la tipografía **solo si** `mat.theme` deja un tamaño
  de texto distinto de `font-size-5` visible en los componentes (campo, lista, tabla). No cambiar los colores.
- **Nada de `.mdc-*` / `.mat-mdc-*`**. **Nada de colores literales**: solo `var(--mlt-sys-*)` y palabras clave.
- Un fichero por componente (como `_card.scss`); `button`, `icon-button`, `icon` en ficheros separados.

## Referencia del prototipo

Botones: `C:159-161` (`.hs-ask-foot button`, `.hs-ask-send`), `A:136`, `A:248-250` (`.todo .acts button`, `.go` relleno acento); campo: `C:149`, `C:153-154`, `A:253`; progreso: `A:34-35`; toast: `C:162-163`;
menú: `A:9-20`; pestañas: `A:191-195`; tabla: `A:68-72`.

## Criterios de aceptación

- `cd front && npx ng build --configuration development` compila sin avisos; `grep -rn "mdc-\|mat-mdc-" front/src/styles` no da nada.
- `_index.scss` reenvía los once ficheros nuevos y los tres anteriores.
- En el navegador (lo comprueba la fase): un `matButton="filled"` es indigo con letra blanca y radio 8; un `matButton="outlined"` tiene borde fino y fondo blanco; la barra de progreso indeterminada es indigo; el
  snackbar es oscuro; el menú lateral y la cabecera son `pizarra-1`.

## Tests esperados

Ninguno nuevo (SASS). Los existentes siguen en verde.

## Fuera de alcance de la tarea

Cambiar plantillas (`matButton` de texto → `outlined` lo hacen las tareas 16 y 23; `appearance="outline"` del campo, la 12; `[activated]` del menú, la 14); estilar `mlt-*`; ADR-04 y la wiki (Fase 6).
