---
description: Tarea 21 de la Fase 5 - features/pantalla/componentes - estilo del boceto de baja fidelidad (wireframe y wireframe-componente) con grises, el marco de ventana, los diálogos y pantallas de sistema, todos los tipos de componente y la variante miniatura; repartido en dos .scss.
---

# 21 · Boceto (wireframe)

## Objetivo

Pintar el boceto de una pantalla (grande en la ficha y en el popover, miniatura en las tarjetas) con el aspecto gris de «baja fidelidad» del prototipo. Es la parte más larga de CSS del prototipo (`C:40-114`, 75 líneas) y
el bloque `c-wireframe` está **partido en dos plantillas** (`wireframe.html` pone el marco y `wireframe-componente.html` cada pieza), así que se reparte en **dos `.scss`** (el presupuesto de 4 kB por componente).

## Ficheros a crear o modificar

- `front/src/app/features/pantalla/componentes/wireframe/wireframe.scss` (+ `styleUrl` en `wireframe.ts`): el **marco** y las **variantes** (`--mini`, `--sistema`, `--dialogo`) y los tokens compartidos.
- `front/src/app/features/pantalla/componentes/wireframe-componente/wireframe-componente.scss` (+ `styleUrl` en `wireframe-componente.ts`): cada **tipo de componente**.

## Contrato

**Reparto de tokens**: los tokens de diseño (`--wireframe-*`) y el estado privado se declaran en `:host` de `mlt-wireframe` (el host es el bloque `c-wireframe`; comprobar si la plantilla pone `c-wireframe` en un `div`
interno: entonces en `.c-wireframe`) y **se heredan** por CSS en `mlt-wireframe-componente` (variables CSS: las hereda todo descendiente). Los modificadores `--mini`, `--sistema`, `--dialogo` (`wireframe.html:3-5`) solo
cambian estado privado, que los hijos leen con `var(--wireframe-privateState-…)`. Las medidas del boceto (7 px de la miniatura, 17 px del título…) son **tokens de diseño con el literal comentado** («medida del prototipo»).

Colores (tabla de `tareas.md`): `--wf-bg` = `blanco-7`, `--wf-ink` = `gris-4`, `--wf-box` = `gris-8`, `--wf-line` = `gris-7`, tonos intermedios `#999/#888/#777/#444/#666` → `gris-5`/`gris-6`/`gris-5`/`gris-3`/`gris-4`;
`#fff` → `blanco-9`; `#eee`/`#f1f1f1` → `gris-9`. Un boceto **nunca** usa `principal` salvo lo «navegable» (`wf-go`/`wf-pulse`, que el front no implementa: ver abajo).

**`wireframe.scss`** (`C:41-47`, `C:76-79`, `C:97-99`, `C:107-110`):

- `c-wireframe` (`C:41`): fondo `--wf-bg`, borde `1.5` → `border-width-fino` `--wf-line`, `border-radius-5`, `overflow: hidden`, `color: --wf-ink`, `font-size-5` (13 → 14), `position: relative`.
- `__marco` (`C:42`, barra de ventana con tres `__punto` `i` y `__marco-titulo`): fondo `gris-9`, borde inferior fino `--wf-line`, `padding-4`/`padding-6`; `__punto` (`C:43`): círculo `width-3` (8 px, 9 → 8) en `gris-7`;
  `__marco-titulo` (`C:44`): monoespaciada, `font-size-3`, `gris-5`, `margin-left: margin-4`. (Su colocación en fila: **la plantilla ya usa `l-flex ai-c g1`**.)
- `__cuerpo` (`C:45`): `padding-7` (14 → 16); `__fila` (`C:46`) y `__columna` (`C:47`): colocados por `l-flex` desde la plantilla (no tocar); `__columna` `min-width: 0`.
- `--sistema` (`C:77-79`): fondo `transparent`, `border-style: dashed`; `__sistema-titulo` (`C:78`): monoespaciada, `font-size-1`, `font-weight-semibold`, mayúsculas, `letter-spacing-ancho`, `gris-5`, `padding`.
- `--dialogo` (`C:97-99`): `__fondo` (backdrop) con `repeating-linear-gradient(135deg, <gris-9> 0 <10px>, <gris-8> <10px> <20px>)` (los `10px`/`20px` y el ángulo son tokens de diseño comentados), `padding` y `min-height` del
  prototipo (`36px 30px`, `230px` → tokens literales comentados), centrado con `display: grid; place-items: center` (único grid permitido aquí: centra el diálogo; comentarlo); `__dialogo`: `width: min(480px, 100%)`
  (token comentado `--wireframe-ancho-dialogo: 480px`), fondo `blanco-9`, borde `1.5` `gris-6`, `border-radius-5`, `box-shadow-3`; `__dialogo-titulo`: `font-weight-bold`, `font-size-6`, `padding`.
- `--mini` (`C:107-114`): **estado privado** con la escala reducida (`--wireframe-privateState-escala-fuente` = 7px, `-padding-cuerpo` = 7px, `-gap` = 5px…, **todo literal en tokens de diseño comentados**), `pointer-events: none`,
  `font-size` de la miniatura, `border-radius-4`; los chips `mlt-ref` dentro de un boceto mini ya salen pequeños (`C:114`: el boceto no los usa; si aparecen, `mlt-chip` `pequeno`).

**`wireframe-componente.scss`** (`C:48-96`, `C:100-106`): `c-wireframe__componente` + `--{tipo}` (`titulo`, `texto`, `boton`, `enlace`, `nota`, `campo`, `area`, `selector`, `dato`, `pestanas`, `menu`, `tarjeta`, `tabla`, `lista`,
`imagen`, `check`, `cola`) y los elementos de cada uno. Correspondencia `wf-*` del prototipo → `c-wireframe__*` de la plantilla:

| Prototipo | Plantilla | Reglas (`C:`) |
|---|---|---|
| `.wf-c` | `__componente` | `position: relative` (48) |
| `.wf-titulo` | `__titulo` | `flex: 1 1 auto`, bold, `font-size-7` (49) |
| `.wf-texto` / `.wf-nota` | `__texto` / `__nota` | `flex: 1 1 100%` (50-51); la nota `font-size-3`, `gris-5`, cursiva |
| `.wf-boton` / `.wf-enlace` | `__boton` / `__enlace` | borde `fino` `gris-6`, `border-radius-4`, `padding-2`/`padding-6`, `blanco-9`, `font-weight-semibold`, `nowrap` (52); enlace `gris-5` subrayado (53) |
| `.wf-campo` `.wf-input` `.wf-input-area` `.wf-select` | `__campo` `__input` `__input--area` `__input--selector` | columna `flex: 1 1 <140px>`, etiqueta `font-size-3` `gris-5`; input `height` `width-9`, borde fino `--wf-line`, `border-radius-4`, `blanco-9`; área alto 60px; selector con flecha `linear-gradient(135deg, transparent 50%, <gris-6> 50%)` (54-57) |
| `.wf-dato` | `__dato` (`__etiqueta`, `__valor`) | columna; etiqueta `font-size-1` mayúsculas `gris-5`; valor `font-size-6` `gris-3` (58-60) |
| `.wf-pestanas` | `__pestanas` (`__pestana`, `--activa`) | fila con borde inferior; activa `gris-3`, `font-weight-semibold`, borde inferior grueso `gris-5` (61-63) |
| `.wf-menu` | `__menu` (`__opcion`) | columna, opción con fondo `--wf-box`, `border-radius-3` (64-65) |
| `.wf-tarjeta` | `__tarjeta` (`__tarjeta-titulo`, `__tarjeta-texto`) | `flex: 1 1 100%`, borde fino, `blanco-9`, `border-radius-5`, título mono bold (66-67) |
| `.wf-tabla` `.wf-tr` `.wf-th` | `__tabla` `__fila-tabla` `--cabecera` `__celda` `__barra` | borde, filas con borde superior, `__barra` (`i`) `height` 8px `--wf-box` `border-radius-3` (ancho en línea) (68-72) |
| `.wf-lista` | `__lista` (`__elemento`) | filas con borde inferior (73) |
| `.wf-imagen` | `__imagen` | `min-height` 80px `--wf-box`, `display: grid; place-items: center` (centra el texto «imagen»), `gris-5` (74) |
| `.wf-check` | `__check` (`__caja`) | caja 14px borde `gris-5` (75) |
| `.wf-cola*` `.wf-sis-*` | `__cola`, `__cola-fila`, `__cola-tubo`, `__sobre`, `--activo`, `__flecha`, `__motor`, `__motor-icono`, `__motor-texto`, `__cola-pie` | la cola de mensajes del actor «sistema» (80-96): tubo con bordes arriba/abajo, sobres 40×38, flecha con punta (`::after` con triángulo de bordes: tokens de diseño), motor circular 104px |

- Los **valores sueltos** (140 px, 60 px, 80 px, 104 px, 46 px del motor…) van como tokens de diseño literales en la cabecera, con el comentario `// medida del prototipo`; para `--mini` se **redefine el estado privado**, no cada propiedad
  (`C:90-96` se resuelve con unos pocos tokens de escala, no repitiendo las 15 reglas).
- `__componente` lleva `[style.min-height.px]` y `[attr.data-wf]`/`data-destino` (contrato con las flechas del árbol): **no se tocan**. `__barra` lleva `[style.width.%]` en línea.
- **Lo que el front no implementa**: `.wf-go`/`.wf-hints`/`.wf-pulse` (`C:100-106`: contornos navegables y pulso al señalar desde el árbol de casos). La parte que sí afecta es el resaltado de un componente al pasar el
  ratón sobre una nota del árbol: si `caso-arbol` añade una clase al `[data-wf]` (mirar `caso-arbol.ts`), **estilarla aquí** con contorno `principal-4` discontinuo (`C:101-105`); si no, se deja para la Fase 6 y se anota.

## Referencia del prototipo

`C:40-114`. Capturas: `A-explorador_pantallas-P-01.png` … `P-08.png`, `A-explorador_pantallas-VISA.png` (sistema/cola), `A-explorador_casos-CU-04.png` (miniaturas).

## Criterios de aceptación

- El boceto grande de P-03 tiene marco de ventana gris, tres puntitos, cuerpo con filas y columnas, campos con caja blanca, botones con borde, tablas con cabecera gris y barras; una pantalla `dialogo` se ve como un diálogo centrado sobre un fondo rayado; la de `sistema` es discontinua con la cola y el motor.
- La miniatura (`mini`) es una versión reducida legible dentro de la tarjeta de 210 px y no es pulsable.
- Los dos `.scss` suman < 8 kB y cada uno < 4 kB; ningún color fuera de la paleta `gris`/`blanco`.

## Tests esperados

Ninguno nuevo. Los specs de `wireframe` y `wireframe-componente` siguen en verde (no dependen del `.scss`).

## Fuera de alcance de la tarea

El árbol del caso de uso y sus flechas (22); la tarjeta que envuelve el boceto (20); `wf-go`/`wf-hints` como funcionalidad (no existe en el front).
