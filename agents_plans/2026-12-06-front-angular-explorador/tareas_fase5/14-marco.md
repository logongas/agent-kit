---
description: Tarea 14 de la Fase 5 - shared/common - el marco (main-layout, cabecera, menu-lateral y pie) con el menú lateral oscuro del prototipo, la opción activa en indigo, los contadores, la leyenda y el pie; el menú marca la opción activa con [activated].
---

# 14 · Marco: main-layout, cabecera, menú lateral y pie

## Objetivo

La primera impresión: cabecera oscura, menú lateral oscuro `#151a2d` con la opción activa en indigo y contadores en píldora, contenido claro con el pie.

## Ficheros a crear o modificar

En `front/src/app/shared/common/`: crear `main-layout/main-layout.scss`, `cabecera/cabecera.scss`, `menu-lateral/menu-lateral.scss`, `pie/pie.scss` y añadir `styleUrl` al `.ts` de cada uno.
**Cambio sobre la Fase 0**: `menu-lateral/menu-lateral.html` marca la opción activa a Material (ver abajo); actualizar `menu-lateral.spec.ts` sin debilitarlo.

## Contrato

La estructura y las clases de las plantillas **no cambian** salvo lo dicho. Los colores de fondo/texto de `mat-toolbar` y `mat-sidenav` ya salen de `mat.toolbar-overrides` y `mat.sidenav-overrides` (tarea 03);
aquí van los detalles de cada pieza.

- **`main-layout`** (`mat-sidenav-container.c-main-layout`, `main.c-main-layout__pagina`; el robot está fuera del contenedor, **no moverlo**): `c-main-layout` ocupa el alto restante (`height`/`min-height` con
  `100%`; la cabecera está encima), `__pagina` con `padding` del `main` del prototipo (`A:21`: `28px 36px 80px` → `padding-10`/`padding-11`/`padding-11`) y `min-width: 0`; en pantallas estrechas el padding baja
  (`@media` con `u.$breakpoints`). El pie queda debajo de la página (`mat-sidenav-content` en columna: **no usar `flex` si Material ya da la altura**; si hace falta `min-height` para que el pie quede abajo, comentarlo).
- **`cabecera`** (`mat-toolbar.c-cabecera`, `matIconButton` con `mat-icon`, `__titulo`, `__sub`, `__estado`): es `.brand` + `.status` (`A:11-14`): `__titulo` `font-size-6`, `font-weight-black`; `__sub` `font-size-3`,
  `pizarra-6`, separado por `margin-6`; `__estado`: `margin-left: auto`, `font-size-3`, color `aviso-6` con un punto delante: `::before` de `width-3` redondo en `aviso-6` con anillo (`A:14`: halo
  `border-width-grueso` en `aviso-9` con `opacity`) — o con un `mlt-punto` si se prefiere cambiar la plantilla (**no**: solo CSS). El botón de menú (`matIconButton`) blanco; **solo se ve en modo `over`**
  (menos de 900 px; hoy `main-layout.ts` usa 900 px literales en TS: no tocar), por lo que hay que ocultarlo en escritorio **si la plantilla no lo hace ya** (comprobar `cabecera.html`/`cabecera.ts`; si siempre se
  ve, dejarlo y anotarlo).
- **`menu-lateral`** (`nav.c-menu-lateral`, `mat-nav-list`, `a[mat-list-item]` con `matListItemIcon`/`Title`/`Meta`, `__meta`, `__n`, `__n--aviso`, `__leyenda`; hoy `routerLinkActive="c-menu-lateral__opcion--activa"`):
  - **Cambio de plantilla**: `<a mat-list-item [routerLink]="['/', o.id]" routerLinkActive="c-menu-lateral__opcion--activa" #rla="routerLinkActive" [activated]="rla.isActive">`: así Material pinta
    `.mdc-list-item--activated` con `mat.list-overrides` `active-indicator-color: principal-4` (tarea 03). El texto activo es blanco (`A:17`: `nav a.on { background: #4f46e5; color: #fff }`): se redefine
    `list-item-label-text-color` en el estado activo **desde este `.scss`** con `mat.list-overrides` dentro de `.c-menu-lateral__opcion--activa` (no con `.mdc-*`).
  - `__meta` (los contadores a la derecha): lleva el progreso (`mlt-revision-progreso`) y un número `__n`; juntos con `margin-6` entre ellos (`A:140`: `nav a .hs-rev-n + .n { margin-left: 4px }`). **Arreglo
    pendiente de la Fase 3: «0/596» sale pegado al total**: dar `margin-left: margin-2` al contador de progreso o `gap` en `__meta`. `__n` = `.n` (`A:18-19`): píldora `border-radius-8`, `padding` 4/8,
    `font-size-1`, fondo `blanco-9` con `opacity-fantasma` (en Material se pinta un tinte: usar `pizarra-2` como fondo claro sobre el menú oscuro), texto heredado; `__n--aviso` (`A:19`): fondo `peligroso-4`, texto `blanco-9`.
  - El `mlt-revision-progreso` dentro del menú (contador `neutro`/`exito`) debe leerse sobre fondo oscuro: redefinir los tokens `--contador-tono-neutro-fondo`/`-texto` **desde este `.scss`** (`A:140`: `rgba(255,255,255,.1)` →
    `pizarra-2` con texto `pizarra-7`) en `.c-menu-lateral`; el estado `exito` (verde) se queda.
  - `__leyenda` (`A:20`): `font-size-3`, `pizarra-6`, `line-height-relaxed`, `padding-6`, `margin-top: auto` si el menú es columna a la altura completa (si no, `margin-top: margin-9`); sus `b` en `pizarra-7`.
  - El fondo oscuro, el ancho (`--mlt-sys-ancho-menu`, `mat.sidenav-overrides`) y el padding `A:10` (`padding: 20px 14px` → `padding-8`/`padding-6`) se aplican en `.c-menu-lateral`.
- **`pie`** (`footer.c-pie` con dos `span`): `font-size-3`, `pizarra-5`, `padding-6`/`padding-11`, borde superior fino `pizarra-8`, la colocación a extremos se hace con `l-extremo` en la plantilla (añadir `l-extremo` al `footer` y `l-extremo__area-izquierda`/`-derecha` a los `span`; es el único cambio de HTML del pie), no con `display: flex` en el `.scss`.
  plantilla del pie añadiendo las clases `l-extremo`/`l-extremo__area-izquierda`/`-derecha`; es el único cambio de HTML permitido en el pie).

## Referencia del prototipo

`A:9-21` (`aside`, `.brand`, `.status`, `nav a`, `.n`, `.legend`, `main`). Capturas: todas las de `A-explorador_*.png` muestran el menú; `A-explorador_resumen.png` para el conjunto.

## Criterios de aceptación

- Cabecera y menú oscuros (`pizarra-1`) con texto claro; la opción activa del menú es indigo con texto blanco; los contadores son píldoras legibles sobre fondo oscuro y «0/596» no sale pegado; la leyenda queda al pie del menú.
- En modo `over` (< 900 px) el menú flota con el telón oscuro y el botón de la cabecera lo abre.
- El pie queda debajo de la página; el robot sigue pudiéndose pulsar sobre todo.
- Sin `px`/hex fuera de tokens; cada `.scss` < 4 kB.

## Tests esperados

`menu-lateral.spec.ts` se actualiza si comprueba la clase activa (ahora también `[activated]`), sin debilitarlo. Los demás siguen en verde.

## Fuera de alcance de la tarea

`mat.toolbar-overrides`/`mat.sidenav-overrides`/`mat.list-overrides` globales (tarea 03); el robot y su `z-index` (16); `mlt-revision-progreso` en sí (15); el comportamiento `side`/`over` (TS de `main-layout`).
