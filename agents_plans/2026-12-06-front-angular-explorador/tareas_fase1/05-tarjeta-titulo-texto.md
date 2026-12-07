---
description: Tarea 05 de la Fase 1 - mlt-tarjeta (mat-card plegable con título e icono), mlt-titulo (h1/h2 con subtítulo y descripción) y mlt-texto (párrafo, normal o destacado).
---

# 05 · `mlt-tarjeta`, `mlt-titulo` y `mlt-texto`

## Objetivo

Tres componentes sencillos y genéricos que las fichas y las páginas usarán en todas partes.

## Ficheros a crear o modificar

Usa el tipo `Tono` de `shared/ui/tono.ts` (lo crea el orquestador antes del grupo A).

En `front/src/app/shared/ui/componentes/`:

- `tarjeta/tarjeta.ts` / `.html` / `.spec.ts`
- `titulo/titulo.ts` / `.html` / `.spec.ts`
- `texto/texto.ts` / `.html` / `.spec.ts`

Sin `.scss`.

## Contrato

**`mlt-tarjeta`** (`Tarjeta`) — por dentro `mat-card` (`MatCard`, `MatCardContent`; ya hay `_card.scss` en `s02_vendor`):

- Inputs: `titulo = input<string>()`, `icono = input<string>()` (nombre de Material Symbols), `plegable = input(false)`,
  `borde = input<'ninguno' | 'izquierdo' | 'superior'>('ninguno')` y `tono = input<Tono>('neutro')` (color del borde),
  `discontinua = input(false)` (borde discontinuo: operación «no permitida»), `pulsable = input(false)` (tarjeta clicable: añade
  `role="button"`, `tabindex="0"` y que Enter dispare el `click` del host; el `(click)` lo escucha quien la usa), `ask = input<string>()`.
- `plegada = model(false)` (estado de plegado; solo tiene efecto si `plegable`).
- Plantilla: cabecera con `<mat-icon>` si hay `icono`, el `titulo`, y si `plegable` un `<button type="button">` con
  `aria-expanded` y `aria-label` que alterna `plegada` (icono `expand_less`/`expand_more`); el contenido (`<ng-content />`) solo se
  pinta (`@if`) si no está plegada. Cabecera con dos ranuras: `<ng-content select="[inicio]" />` (antes del título: el check de
  revisado) y `<ng-content select="[acciones]" />` (al final). Clases `c-tarjeta--borde-<izquierdo|superior>`, `c-tarjeta--<tono>`,
  `c-tarjeta--discontinua`, `c-tarjeta--pulsable`.
- BEM: `c-tarjeta`, `__cabecera`, `__titulo`, `__contenido`.
- Cubre las tarjetas del prototipo: `.card`, `.pain` (borde izquierdo), `.ab`/`.ab-no` (discontinua), `.uc-row` (pulsable), `.esc` (borde
  de tono), `.pg-gcard` y `.ent-block` (con cabecera).

**`mlt-titulo`** (`Titulo`):

- Inputs: `titulo = input.required<string>()`, `nivel = input<1 | 2>(2)` (pinta `<h1>` o `<h2>` con `@if`/`@switch`),
  `icono = input<string>()`, `descripcion = input<string>()`.
- Subtítulo: `<p class="c-titulo__subtitulo">{{ descripcion() }}<ng-content /></p>` (un `ng-content` no puede ir dentro de un `@if`;
  `descripcion` es texto plano y el contenido proyectado permite un subtítulo con componentes, p. ej. `mlt-texto-enlazado`).
- BEM: `c-titulo`, `__encabezado`, `__subtitulo`, `c-titulo--nivel-1`/`--nivel-2`.

**`mlt-texto`** (`Texto`):

- Input: `destacado = input(false)` (el `.lead` del prototipo). Contenido proyectado en un `<p>`.
- BEM: `c-texto`, `c-texto--destacado`.

## Referencia del prototipo

`src/A-explorador.html`:

- Título de vista: `head(title, sub)` 394 (h2 + `p.sub`); la vista Progreso usa `h1` (`progresoHead`, 774). CSS aprox. 18 (h1 26 px, h2
  22 px) y `.sub`.
- Tarjeta: `.card` 21 (y `.card h3` ~65). El prototipo **no** tiene tarjeta plegable ni helper `card`: se crea nueva, con el
  comportamiento descrito arriba.
- Texto destacado: `.lead` 60.
- Arquitectura de la wiki: `agents_wiki/front/arquitectura.md` (tabla de `shared/ui/componentes`: `mlt-tarjeta` = «mat-card» +
  «título con icono y que se pueda plegar»; `mlt-titulo`, `mlt-texto` = HTML propio).

## Criterios de aceptación

- `borde`, `tono`, `discontinua` y `pulsable` se reflejan en las clases BEM; `pulsable` es operable con teclado.
- `mlt-tarjeta` plegable: al pulsar el botón, `plegada` cambia y el contenido desaparece/aparece; sin `plegable`, no hay botón.
- `mlt-titulo` con `nivel=1` pinta `h1`, con `nivel=2` pinta `h2`; el subtítulo con contenido proyectado se ve.
- `mlt-texto` con `destacado` añade `c-texto--destacado`.
- Ninguno importa nada fuera de `shared/ui`, Angular y Material.

## Tests esperados

- «Se crea» de los tres (`setInput` de `titulo`/`titulo`/`destacado`).
- Tarjeta: plegar y desplegar; `aria-expanded`; sin `plegable` no hay botón; clases de `borde`/`tono`/`discontinua`; `pulsable` con Enter.
- Título: `h1` frente a `h2`; con y sin `descripcion`.

## Fuera de alcance de la tarea

Estilos (tamaños, bordes, mayúsculas del `h3` de tarjeta), el `mlt-pagina`, y cualquier uso en páginas.
