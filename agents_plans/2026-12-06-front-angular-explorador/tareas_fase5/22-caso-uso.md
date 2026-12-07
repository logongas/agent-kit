---
description: Tarea 22 de la Fase 5 - features/caso-uso/componentes - estilo de caso-arbol (el árbol con flechas rojas, ramas grises y notas), caso-pane (cabecera y pestañas) y escenario (tarjeta con borde de color por tipo).
---

# 22 · Caso de uso: árbol, panel y escenario

## Objetivo

La vista más rica del prototipo: el árbol «pantalla → lo que hace el usuario → pantalla siguiente» con flechas rojas a lo que señala cada nota y ramas grises, el panel del caso con sus pestañas Flujo/Escenarios y la tarjeta de cada escenario.

## Ficheros a crear o modificar

- Modificar `front/src/app/features/caso-uso/componentes/caso-arbol/caso-arbol.scss` (19 líneas estructurales: `overflow-x: auto`, rejilla de 3 columnas del nodo, `svg` absoluto; **se queda**).
- Crear `caso-pane/caso-pane.scss` y `escenario/escenario.scss` (y `styleUrl` en el `.ts` de cada uno).

## Contrato

- **`mlt-caso-arbol`** (`c-caso-arbol` con `__sub` (`l-flex col ai-c`), `__nodo`, `__lado` + `--izquierda|--derecha` (`l-flex col g2`), `__centro`, `__flechas` (svg), `__flecha` (path), `__origen` (circle), `__punta` (path del marker),
  `__ramas` (`l-flex ai-fs g3`), `__bloque`, `__rama` + `--alternativa`, `__rama-punta` («↓»), `__nota` + `--alternativa` + `--entera`; `mlt-tarjeta-pantalla`, `mlt-contador circulo`, `mlt-chip aviso pequeno`,
  `mlt-texto-enlazado`, `mlt-ref`, `mlt-operacion-enlace`): es `.cut-*` (`A:157-189`). **No cambiar la estructura de la rejilla ni el SVG** (`caso-arbol.ts` mide y dibuja con ellos).
  - Tokens de diseño al principio del bloque (`.c-caso-arbol`): `--caso-arbol-flecha-color` (= `peligroso-4`, `A:169` `#dc2626`), `--caso-arbol-rama-color` (= `pizarra-6`, `A:165`), `--caso-arbol-flecha-grosor` /
    `-rama-grosor` (`A:169` 1.6 → `border-width-medio`; `A:172` 2px → `border-width-medio`), `--caso-arbol-nota-borde` (= `peligroso-8`, `A:183` `#f3b4b4`), `--caso-arbol-nota-borde-alternativa` /
    `-entera` (= `pizarra-8`), `--caso-arbol-hueco-nota` (`A:162` 160px y `A:162` `column-gap: 28px` → tokens de diseño literales comentados, «medida del prototipo»).
  - **Flechas** (`C` → lo que hoy es `stroke: none`, visto en la Fase 3): `__flecha` `fill: none; stroke: var(--caso-arbol-flecha-color); stroke-width` del token (`A:169`); `__origen` (el punto de la nota) `fill` del mismo color
    (`A:170`); `__punta` (la cabeza del `marker`) `fill: var(--caso-arbol-flecha-color)`.
  - **Ramas grises** (`A:171-181`): las líneas verticales/horizontales entre nodos se pintan con pseudo-elementos (`__ramas::before`, `__rama::before`, `::after`) como en el prototipo, con `background: var(--caso-arbol-rama-color)` y
    las medidas (`2px`, `14px`, `16px`, `6px`) como tokens de diseño comentados; `__rama-punta` es la flecha «↓» (`color: var(--caso-arbol-rama-color)`); `__rama--alternativa`: línea **discontinua**
    (`A:180`: `repeating-linear-gradient(to bottom, <rama> 0 4px, transparent 4px 8px)`), y su número en gris (`--circulo` `neutro`: ya lo da `mlt-contador`; el de la rama principal en `peligro`: **`mlt-contador tono` por la plantilla**).
  - **Notas** (`__nota`, `A:183-187` `.cut-lbl`): `padding-4`/`padding-6`, `border-radius-5`, fondo `blanco-9`, borde `border-width-fino` (1.5) `--caso-arbol-nota-borde`, `font-size-3`, `line-height-normal`, `box-shadow-2`;
    `--alternativa`: `border-style: dashed`; `--entera`: borde `pizarra-8`. El número rojo dentro (`mlt-contador circulo`) es `.cut-n` (`A:188`).
  - La rejilla sin lados vacíos: la Fase 2 anotó que el nodo siempre tiene 3 columnas y el prototipo colapsaba las vacías (`A:161-162`: `grid-template-columns: 0 auto 0` / `has-side: 160px auto 160px`). **Afinar** con una clase `--con-lados`
    si la plantilla ya la puede poner (`@if`), si no, dejar la rejilla y anotarlo.
- **`mlt-caso-pane`** (host `[attr.id]`/`data-ask`; `__cabecera` (`l-extremo`), `__flujo` (`l-flex col g1`), `__revision`, `__escenarios` (`l-flex col g2`); `mlt-tarjeta`, `mlt-pestanas`, `mlt-caso-arbol`, `mlt-escenario`): es `.cu-head`
  (`A:155-156`) y `.escs` (`A:197-198`): `__cabecera` `margin-bottom: margin-4`, el título `font-size-7` (`A:156`: 17px); `__escenarios` `padding-top: padding-6`; `__flujo`: `overflow-x: auto` (el árbol ya tiene el suyo: no duplicar).
- **`mlt-escenario`** (`c-escenario` sobre `mlt-tarjeta [borde]="'izquierdo'" [tono]="tono()"`; `__cabecera`, `__nombre` (`b`), `__prueba`, `__pasos` (`ol`), `__espera` (`ul`); `mlt-etiqueta-seccion`): es `.esc` (`A:199-209`): la tarjeta ya pone el
  borde izquierdo con el color del tono (`feliz` → `exito`, `error` → `peligro`, `alternativa` → `neutro`, `pantalla` → `acento`: lo decide el TS, tarea 09 lo pinta); `padding`, `__nombre` `flex: 1; font-size-6`, `__prueba`
  (`A:204`) `font-size-3`, `pizarra-5`; `ol`/`ul` (`A:206-207`): `margin: 0`, `padding-left` `padding-9`, `line-height-normal`, `li + li { margin-top: margin-0… margin-2 }`. El tipo (`A:203` `.esc-t`) es un `mlt-etiqueta-seccion` con tono.

## Referencia del prototipo

`A:154-209`. Capturas: `A-explorador_casos-CU-04.png`, `A-explorador_casos-CU-04-escenarios.png`, `A-explorador_casos-CU-01.png`, `A-explorador_casos-ESC-22.png`, y `B-recorrido_CU-04-*.png` (solo para el árbol).

## Criterios de aceptación

- El árbol del caso se ve como el del prototipo: las pantallas se enlazan con líneas grises con punta, las notas de cada paso salen a los lados con su número rojo y una **flecha roja con punto** hacia lo que señalan; las ramas
  alternativas son discontinuas y de número gris.
- Los escenarios son tarjetas con barra izquierda verde (feliz), roja (error), gris (alternativa) o indigo (pantalla) y su lista de pasos y de lo que se espera ver.
- Al redimensionar la ventana las flechas siguen apuntando bien (la medición no se rompe).
- Sin `px`/hex fuera de tokens de diseño comentados; cada `.scss` < 4 kB.

## Tests esperados

Ninguno nuevo. Los specs de `caso-arbol` (y su `arbol.ts`), `caso-pane` y `escenario` siguen en verde.

## Fuera de alcance de la tarea

La lógica de medición de flechas (`caso-arbol.ts`/`arbol.ts`); el boceto (21); `mlt-tarjeta-pantalla` (20); `mlt-pestanas` (10).
