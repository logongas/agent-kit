---
description: Tarea 15 de la Fase 1 - los layouts de shared/ui/layout mlt-pagina (contenedor de una página), mlt-dos-paneles (izquierda y derecha apiladas en vertical, para fichas y modales) y mlt-rejilla (tarjetas en auto-fill), y cuándo usar l-flex en vez de un layout propio.
---

# 15 · Layouts `mlt-pagina`, `mlt-dos-paneles` y `mlt-rejilla`

## Objetivo

Los contenedores que solo colocan a otros: la ficha en dos columnas (datos a la izquierda, boceto o relaciones a la derecha, cada
columna con sus piezas apiladas en vertical) y la rejilla de tarjetas. Se usan en las fichas de entidad y de pantalla, en sus diálogos
y en la vista Progreso.

## Ficheros a crear o modificar

En `front/src/app/shared/ui/layout/` (carpeta nueva, la que prevé `agents_wiki/front/arquitectura.md`):

- `pagina/pagina.ts` / `.html` / `.scss` / `.spec.ts`
- `dos-paneles/dos-paneles.ts` / `.html` / `.scss` / `.spec.ts`
- `rejilla/rejilla.ts` / `.html` / `.scss` / `.spec.ts`

Según `agents_wiki/front/sistema-diseno/layout.md`, un layout que es componente lleva su `.scss` en su carpeta (no en `s05_layouts`)
y **solo cambia posición y tamaño**, nunca colores ni fuentes. Bloque `l-dos-paneles` / `l-rejilla`, áreas `__area-*`. Los valores
sueltos (relación 5fr/6fr, ancho mínimo de la rejilla) van como tokens de diseño `--dos-paneles-*` / `--rejilla-*` con el valor
literal en la cabecera del bloque (decisión de `tareas.md` del plan).

## Cuándo layout propio y cuándo `l-flex`

Se revisó el CSS del prototipo. **Casi todo el `display: flex` (≈60 usos: filas con `align-items: center`, pilas en columna, `wrap`,
`space-between`, `baseline`) lo cubren `l-flex` y `l-extremo`** de `s05_layouts`, que ya tienen todos los modificadores que hacen
falta: **no se crea un componente de layout para eso** (ni se añade CSS de colocación a un componente). Reglas:

- Fila alineada, pila vertical con separación, cabecera con acciones a la derecha → `l-flex` / `l-extremo` en la plantilla.
- Rejilla de columnas iguales → `l-columns`.
- **Componente de layout** solo cuando la colocación es **compleja y se repite** (rejilla con columna de ancho fijo y `sticky`,
  dos columnas con scroll propio, auto-fill, contenedor de página): `mlt-vista-partida`, `mlt-dos-paneles`, `mlt-rejilla` y
  `mlt-pagina`.
- Casos que **no** son layout común y se quedan donde están: la rejilla `body` del prototipo (es el `mat-sidenav` de
  `main-layout`), la de `.cut-node` (interna del árbol del caso de uso), `.rr`/`.wt` (es `mlt-fila-dato`) y la fila de requisito
  `.req` (columnas fijas `18px 56px 1fr 45%`): en la Fase 2 se resuelve con `l-flex` y áreas; **si hace falta que las columnas
  queden alineadas entre filas, se añade entonces un bloque `l-` de rejilla con pistas fijas** (ver la regla de «cualquier fase»
  en `tareas.md`).

## Contrato

**`mlt-pagina`** (`Pagina`): contenedor de una página (el que usan los ejemplos de `agents_wiki/front/arquitectura.md`), host `l-pagina`.

- Inputs: `ancho = input<'completo' | 'limitado'>('completo')` (ancho máximo opcional con `--pagina-ancho-maximo`),
  `separacion = input<'normal' | 'estrecha'>('normal')`.
- Proyección: `<ng-content />`. CSS: columna flex con `gap` entre sus hijos (cada sección de la página), con el relleno de la
  página con tokens de sistema, y el ancho máximo centrado si es `limitado`. Es el `.view` del prototipo.
- Pasa a ser el único sitio que fija el relleno de una página: `main-layout` (Fase 0) **no se toca** en esta fase; la Fase 3 decidirá si
  `c-main-layout__pagina` lo cede.

**`mlt-dos-paneles`** (`DosPaneles`): host `l-dos-paneles`.

- Inputs: `separacion = input<'normal' | 'estrecha'>('normal')` (se traduce a `gap` con tokens de sistema), `ask = input<string>()`.
- Proyección: `<ng-content select="[izquierda]" />` dentro de `<div class="l-dos-paneles__area-izquierda">` y
  `<ng-content select="[derecha]" />` en `__area-derecha`. Cada área es una columna flex (`flex-direction: column`, `gap`) para que lo
  que se proyecta se apile en vertical, con **scroll independiente** (`overflow: auto`, `min-height: 0`) y `min-width: 0`.
- CSS: rejilla de dos columnas `5fr 6fr` (`--dos-paneles-columnas`), y bajo un ancho de pantalla, una sola columna.

**`mlt-rejilla`** (`Rejilla`): host `l-rejilla`.

- Inputs: `anchoMinimo = input<'estrecho' | 'normal' | 'ancho'>('normal')` y `separacion = input<'normal' | 'estrecha'>('normal')`.
- Proyección: `<ng-content />`. CSS: `display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--rejilla-ancho-minimo), 1fr))`.

## Referencia del prototipo

`src/A-explorador.html` (líneas aproximadas; buscar por clase): `.scr-dlg-b` (~97-100, rejilla `minmax(320px,5fr) 6fr` con la columna
izquierda gris y scroll independiente), `.det`; rejillas `auto-fill minmax(...)`: `.grid`, `.tiles`, `.actors`, `.rules`, `.pg-gtipos`
(~20, 21, 44, 204, 41; las que se usan de verdad son `.pg-gtipos` y `.pg-gcard`).

## Criterios de aceptación

- `mlt-pagina` apila sus hijos con separación y limita el ancho solo con `ancho='limitado'`.
- Los hijos con atributo `izquierda` y `derecha` caen en su área; cualquier otro hijo no se proyecta.
- Las áreas de `mlt-dos-paneles` son columnas flex con scroll propio.
- Ninguna regla de los `.scss` toca color, fuente, borde o sombra.
- `ng build` no avisa por presupuesto de estilos.

## Tests esperados

- «Se crea» de los tres.
- Host de test con contenido `izquierda`/`derecha` y comprobación de la proyección y de las clases `l-*`; `separacion` y `anchoMinimo`
  cambian la clase modificadora.

## Fuera de alcance de la tarea

La ficha concreta (Fase 2), el fondo gris de la columna izquierda y el aspecto, y la vista partida (tarea 04).
