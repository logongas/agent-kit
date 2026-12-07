---
description: Tarea 17 de la Fase 5 - features/referencia/componentes - estilo de ref, chip-tipo, texto-enlazado, ref-popover y operacion-enlace (los chips R-01/VAL-04, el texto con referencias y la ficha emergente).
---

# 17 · Referencia

## Objetivo

Estilar la feature `referencia`: los chips por tipo, el texto con negrita/cursiva y referencias, y el contenido del popover (la ficha emergente de una referencia, con su mini boceto). El **color** de un chip lo da
`mlt-chip` por su `tono` (RN acento, VAL peligro, resto neutro; `tonoDeTipo()` en `chip-tipo.ts`): aquí solo lo propio de cada componente.

## Ficheros a crear o modificar

En `front/src/app/features/referencia/componentes/`: crear `ref/ref.scss` (solo si hace falta), `chip-tipo/chip-tipo.scss` (solo si hace falta), `texto-enlazado/texto-enlazado.scss`, `ref-popover/ref-popover.scss` y
añadir `styleUrl` al `.ts` de cada uno que tenga `.scss`. `operacion-enlace` está en `features/entidad/componentes/operacion-enlace/` (`operacion-enlace.scss` si hace falta).

## Contrato

- **`mlt-ref`** (host de `mlt-chip` con `c-ref` y `c-ref--{tipo}`; `data-ref`, `[mono]`, `[pulsable]`): el aspecto es el de `mlt-chip` (tarea 07; `C:18-20`). `c-ref--*` son ganchos **sin estilo** salvo que algún tipo deba
  distinguirse más allá del tono (no: el prototipo usa gris para todos salvo RN/VAL, `C:5-7`). Solo `ref.scss` si hace falta un `display: inline-block`/`margin` del host dentro del texto (`vertical-align: 1px`, `C:18`
  ya lo pone el chip). Si no hace falta, **no se crea** el fichero (un componente sin reglas no necesita `.scss`).
- **`mlt-chip-tipo`** (`c-chip-tipo`, `--{tipo}`; chip sin popover): igual; en la lista de la vista partida lleva `margin-right: margin-4` (`A:235`) y **solo** eso si el ítem no lo resuelve (la tarea 10 pone el contenido
  antes del título; el margen lo pone `mlt-vista-partida-item`: coordinar leyendo `vista-partida-item.scss` ya hecho; si ya lo tiene, no repetirlo).
- **`mlt-operacion-enlace`** (`mlt-chip class="c-operacion-enlace"` con «entidad › nombre»): `mlt-chip` `enlace` con `mono`; sin `.scss` propio salvo el color del `›` (un `span` sin clase: no se añade).
- **`mlt-texto-enlazado`** (`span.c-texto-enlazado`, `__negrita` (`strong`), `__cursiva` (`em`)): `font-weight-bold` en la negrita (`font-weight-semibold` si el bold del texto base es muy pesado), `font-style: italic`
  en la cursiva; el host hereda tipografía (`font: inherit`) y color; sin `display` propio. Los `mlt-ref` dentro llevan `margin: 0 margin-2` para no tocar las palabras (`A:187`: `.ref { margin-left: 3px }`).
- **`mlt-ref-popover`** (`div.c-ref-popover` con `l-flex` y `col`; `__cabecera`, `__tipo` (`small`), `__ejemplos` (`ul`), `__pasos` (`ol`), `__espera` (`ul`); `l-flex` con `wrap ai-b g1` en varios sitios): es el contenido del
  `.hs-pop` (`C:30-38`). El contenedor (fondo, borde, radio, sombra) es de `mlt-popover` (tarea 12): aquí solo el contenido:
  - `__cabecera`: referencia + título; el título en `font-weight-bold`, `font-size-6` (`C:34` `.pop-h b { font-size: 15px }`); `__tipo` (`C:33`) `pizarra-5`, `font-size-3`.
  - `ul`/`ol` (`C:31`): `margin: margin-4 0`, `padding-left` de `padding-8` (20 px). `__ejemplos` `li` (`C:36` `.pop-ej li`): monoespaciada, `font-size-3`, `gris-3` (#444).
  - Las etiquetas (`mlt-etiqueta-seccion [como]="'p'"`) y los párrafos (`mlt-texto`) ya traen su estilo (tareas 06 y 08); `p { margin: margin-4 0 }` (`C:30`).
  - **Mini boceto** (`mlt-wireframe [mini]`): `C:37` `.pop-wf .wf-screen { transform: scale(.82); transform-origin: top left; width: 122% }` → un contenedor `__boceto` (añadirlo a la plantilla si hace falta) con
    `overflow: hidden` y el `transform: scale(<token>)` con el literal `0.82` como **token de diseño comentado** (`--ref-popover-escala-boceto: .82`, «medida del prototipo») y `width` = `calc(100% / escala)`.
  - El enlace «Ir a …» (`mlt-chip enlace iconoFinal`, `C:38` `.pop-go`): ocupa todo el ancho (`display: block; width: 100%` en el host del chip desde este `.scss`), centrado.
  - El popover vive dentro del overlay del CDK, **fuera del host de `mlt-ref`**: las reglas funcionan porque están en la plantilla de `mlt-ref-popover` (emulación de encapsulación); no usar `::ng-deep`.

## Referencia del prototipo

`C:17-38` (`.ref`, `.hs-pop`, `.pop-*`), `A:187`, `A:235`. Capturas: `A-explorador_resumen.png`, `A-explorador_casos-CU-01.png` (chips dentro de texto).

## Criterios de aceptación

- Un chip `VAL-04` es rojo, `RN-02` indigo, `R-01`/`CU-01`/`P-03` gris, todos monoespaciados y legibles dentro de una frase.
- El popover (con HMR activo, tras la tarea 04) muestra su ficha: cabecera, texto, ejemplos monoespaciados, pasos/ol, mini boceto reducido y el «Ir a …» a todo el ancho.
- `mlt-texto-enlazado` mezcla texto, negrita, cursiva y chips sin saltos de línea feos.
- Sin `px`/hex fuera de tokens; cada `.scss` < 4 kB.

## Tests esperados

Ninguno nuevo. Los de `ref`, `ref-popover`, `texto-enlazado`, `chip-tipo` y `operacion-enlace` siguen en verde.

## Fuera de alcance de la tarea

El arreglo NG0919 (04); `mlt-chip` y `mlt-popover` (07, 12); el boceto en sí (21).
