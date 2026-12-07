---
description: Tarea 06 de la Fase 5 - shared/ui/componentes - estilo de aviso, nota, texto, mensajes y llamada (bloques de texto con tono) y cambio sobre cargando para que use mlt-mensajes en vez de repetir la lista de errores.
---

# 06 · Bloques de texto con tono

## Objetivo

Estilar los cinco componentes que pintan texto con o sin tono (`mlt-aviso`, `mlt-nota`, `mlt-texto`, `mlt-mensajes`, `mlt-llamada`) y quitar la duplicación entre `mlt-mensajes` y los errores de `mlt-cargando`.

## Ficheros a crear o modificar

- Crear `aviso/aviso.scss`, `nota/nota.scss`, `texto/texto.scss`, `mensajes/mensajes.scss`, `llamada/llamada.scss` (en `front/src/app/shared/ui/componentes/<x>/`) y añadir `styleUrl` a su `.ts`.
- **Cambio sobre la Fase 0/1**: `cargando/cargando.html` (líneas 3-8) sustituye `<div class="c-cargando__errores" role="alert"><p>…</p></div>` por `<mlt-mensajes [mensajes]="errores()" />` y
  `cargando.ts` importa `Mensajes` (`../mensajes/mensajes`). Sin `cargando.scss` (no hace falta); se borra la clase `c-cargando__errores`.

## Contrato

- **`mlt-aviso`** (`c-aviso`, `c-aviso--{tono}`, `tono` por defecto `aviso`; `role="alert"` solo con `peligro`): caja con `fondo`, `borde` y `texto` del tono (`u.tonos-tokens('aviso')` / `u.tonos-estado('aviso')`),
  `padding-6`/`padding-7`, `border-radius-5`, `border-width-fino`, `font-size-5`. Prototipo: avisos tipo «⚠ no existe en la spec» (sin regla propia); usa el aspecto de `.hs-rev.cambio` (`C:170`) para `aviso`.
- **`mlt-nota`** (`p.c-nota`): `font-size-3`, color `pizarra-5` (el `.hint` / `.sub` del prototipo, `A:23`, `A:67`), `margin: 0`.
- **`mlt-texto`** (`p.c-texto`, `--destacado`): `font-size-5`, `line-height-normal`, `margin: 0`; `--destacado` = `.lead` (`A:48`): `font-size-7`, `line-height-relaxed`.
- **`mlt-mensajes`** (`ul.c-mensajes[role=alert]`, `li.c-mensajes__item`): lista sin viñetas, color `peligroso-3`, `font-size-5`, `padding-left` del sistema; ahora lo reutiliza `mlt-cargando`.
- **`mlt-llamada`** (`div.c-llamada` con `--{tono}`, `--cita`, `--mono`, `--discontinua`; `__prefijo`, `__comilla`): es la nota con barra lateral del prototipo:
  - base: `border-left` `border-width-grueso` en `fuerte`, fondo `pizarra-9` (o `fondo` del tono), `padding-4`/`padding-6`, radio `0 radius-4 radius-4 0`, `font-size-5` (`A:114` `.acc-rule` barra `RN`/acento,
    `A:118` `.scr-alt .msg` barra `line`, `A:141` `.rr .msg` barra `VAL`/peligro con fondo `peligroso-9`);
  - `--cita`: las `«»` (`__comilla`) en `pizarra-5`; `--mono`: `font-family` monoespaciada y `font-size-3` (`A:143` `.rr .eg`, «p. ej.»); `--discontinua`: `border-left-style: dashed` (`A:122`);
  - `__prefijo` en `pizarra-5` (`A:142`: «Si no: «»).
- Todos con `u.tonos-*` cuando tengan `--{tono}` (`aviso`, `llamada`).

## Referencia del prototipo

`A:23`, `A:48`, `A:67`, `A:113-119`, `A:122-123`, `A:141-145`, `C:170`.

## Criterios de aceptación

- `mlt-llamada tono="peligro" cita prefijo="Si no:"` se ve como la nota roja de una regla (barra roja, fondo claro, «Si no: «…»»); `tono="acento"` como el `acc-rule` de regla de negocio; `mono` y `discontinua` se notan.
- `mlt-aviso` tiene los seis tonos distintos y legibles.
- Los errores de carga salen con el mismo estilo que `mlt-mensajes`.
- `ng build` sin avisos; sin `px`/hex fuera de tokens.

## Tests esperados

`cargando.spec.ts` (si existe; no tenía spec) o un test nuevo mínimo: con `errores` salen los `mlt-mensajes` con esos textos y con `cargando=true` sale `mat-progress-bar`. Los de `aviso`, `nota`, `texto`,
`mensajes` y `llamada` siguen en verde.

## Fuera de alcance de la tarea

Tonos y mixins (tarea 01); el contenido que usa estos componentes; `mlt-cargando` aparte de sus errores.
