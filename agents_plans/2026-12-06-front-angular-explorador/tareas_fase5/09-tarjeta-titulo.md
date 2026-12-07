---
description: Tarea 09 de la Fase 5 - shared/ui/componentes - estilo de tarjeta (mat-card con título, icono, plegable, borde de tono, discontinua, pulsable) y de titulo (h1/h2 con icono y subtítulo).
---

# 09 · Tarjeta y título

## Objetivo

Los dos componentes más usados de todas las páginas: la tarjeta blanca con borde y sombra (`.card` del prototipo) y el título de la vista con su descripción.

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`: crear `tarjeta/tarjeta.scss` y `titulo/titulo.scss` y añadir `styleUrl` al `.ts` de cada uno.

## Contrato

- **`mlt-tarjeta`** (`tarjeta.html`: `mat-card.c-tarjeta.c-tarjeta--{tono}` con `--borde-izquierdo`, `--borde-superior`, `--discontinua`, `--pulsable`; `__cabecera` (con `l-flex`), `__icono`, `__titulo`, `__plegar`
  (botón con `mat-icon`), `__contenido` en `mat-card-content`; ranuras `[inicio]` y `[acciones]`):
  - Base = `.card` (`A:26`): fondo `blanco-9`, `border` `border-width-fino` `pizarra-8`, `border-radius-6`, `box-shadow-2`, `padding` 18/20 → `padding-8`/`padding-8`. La sombra y el radio ya salen de
    `mat.card-overrides` (tarea 03); el **borde** y el `padding` los pone este `.scss`. Si hace falta cambiar el color del contenedor por tono, se llama a `mat.card-overrides` **dentro del selector** (ADR-02).
  - `__cabecera`/`__titulo` = `.card h3` (`A:50`): `font-size-5` (13 → 14), `font-weight-bold`, mayúsculas, `letter-spacing-ancho`, `pizarra-5`; `margin-bottom: margin-4`. `__icono`: `icon-size-3` y `margin-right: margin-2`.
    `__plegar`: botón de icono sin fondo, `cursor: pointer`, `:focus-visible`; `mat-icon` con `icon-size-4`; gira con `--plegada` si la plantilla lo permite (si no, no se toca).
  - `--borde-izquierdo` = `.pain` (`A:49`) y `.esc` (`A:199`): `border-left` `border-width-grueso` en el color `fuerte` del tono. `--borde-superior` = `.rule` (`A:214`): `border-top` `border-width-grueso` en `fuerte`.
    Los tonos con `u.tonos-tokens('tarjeta')`/`u.tonos-estado('tarjeta')`: solo el `fuerte` (y `borde`) cambia; el fondo sigue blanco.
  - `--discontinua` = `.ab-no` (`A:122`): `border-style: dashed`, fondo `transparent`, color de texto `pizarra-5`. `--pulsable` = `.tile`/`.uc-row` (`A:29-30`, `A:241-242`): `cursor: pointer`,
    `:hover` con borde `principal-4` (`A:59`) y `box-shadow-3`, `transition` con `--mlt-sys-transicion-rapida`, `:focus-visible` contorno global.
  - El contenido proyectado dentro de otros componentes (`mlt-operacion`, `mlt-escenario`, `mlt-tarjeta-pantalla`, `mlt-progreso-grupo`, `mlt-contexto-seccion`, `mlt-accion-pantalla`) ajusta el aspecto de **su**
    tarjeta redefiniendo los tokens `--tarjeta-*` desde su `.scss` (por eso los tokens de diseño van en `.c-tarjeta`/`:host` y **no** en el estado privado). Documentar en la cabecera cuáles son.
- **`mlt-titulo`** (`div.c-titulo` + `--nivel-1|--nivel-2`; `h1|h2.c-titulo__encabezado` con un `mat-icon` dentro; `p.c-titulo__subtitulo`): `h1` = `font-size-9`, `h2` = `font-size-8`, `font-weight-bold`, `margin: 0 0 margin-2`
  (`A:22`); el icono (`mat-icon`) con `icon-size-5`, color `principal-4`, alineado con el texto (`vertical-align`, sin `flex` si se puede); `__subtitulo` = `.sub` (`A:23`): `pizarra-5`, `font-size-5`,
  `margin: 0 0 margin-9` (22 → 24), `line-height-normal`. El `b` proyectado dentro del subtítulo va en `pizarra-1`. El `data-ask` del host no cambia.

## Referencia del prototipo

`A:22-26`, `A:29-30`, `A:49-50`, `A:122`, `A:199-200`, `A:214`, `A:241-242`. Capturas: cualquiera, por ejemplo `A-explorador_contexto.png` (tarjetas) y `A-explorador_requisitos.png` (título).

## Criterios de aceptación

- Una `mlt-tarjeta` se ve como las tarjetas del prototipo (blanca, borde fino, esquinas 12, sombra suave); con `borde="izquierdo" tono="peligro"` lleva la barra roja de «Qué duele hoy»; `discontinua` es punteada;
  `pulsable` reacciona al ratón y al teclado; una plegable muestra el chevron.
- `mlt-titulo` nivel 1 y 2 con descripción y con icono.
- Sin `px`/hex fuera de tokens; cada `.scss` < 4 kB.

## Tests esperados

Ninguno nuevo. Los de `tarjeta` y `titulo` siguen en verde.

## Fuera de alcance de la tarea

Las fichas que la usan (tareas 18-23); `mat.card-overrides` global (03); los tonos (01).
