---
description: Tarea 18 de la Fase 5 - features regla, requisito, contexto y actor - estilo de regla-fila, grupo-reglas, requisito-fila, contexto-seccion y actor-ficha (filas de listas con clave y cuerpo, secciones del contexto y ficha del actor).
---

# 18 · Reglas, requisitos, contexto y actor

## Objetivo

Los componentes de contenido más simples de las páginas de lista: la fila de una regla (VAL/RN/RES/CC/RUI), la de un requisito con su cobertura, las dos secciones del contexto y la ficha de un actor.

## Ficheros a crear o modificar

Crear (y añadir `styleUrl` al `.ts` de cada uno):

- `front/src/app/features/regla/componentes/regla-fila/regla-fila.scss` y `grupo-reglas/grupo-reglas.scss`.
- `front/src/app/features/requisito/componentes/requisito-fila/requisito-fila.scss`.
- `front/src/app/features/contexto/componentes/contexto-seccion/contexto-seccion.scss`.
- `front/src/app/features/actor/componentes/actor-ficha/actor-ficha.scss`.

## Contrato

Usar `l-flex`/`l-extremo` de las plantillas para colocar; aquí solo separación, bordes, tamaños de texto y estados.

- **`mlt-regla-fila`** (`c-regla-fila` + `l-flex`, `__clave`, `__cuerpo`, `__texto`, `__propietario`; con `mlt-revision-check`, `mlt-ref`, `mlt-texto-enlazado`, `mlt-nota`, `mlt-llamada` `peligro` «Si no:» y `mono` «p. ej.», `mlt-chip`):
  es `.rr` (`A:132-147`): `padding-4` vertical, `font-size-5`, `line-height-normal`; `__clave` ancho fijo para que los textos se alineen (`grid-template-columns: 88px 1fr` del prototipo: como no se coloca con `l-*`
  desde la plantilla, `__clave` lleva `min-width` de un token de diseño literal comentado `--regla-fila-ancho-clave: 88px`); `__propietario` (`A:146` `.own`): `font-size-3`; las filas consecutivas se separan con borde fino
  superior (`A:147` `.rule-list .rr + .rr`: `border-top` `pizarra-8` y `padding-top: padding-4`); **ese separador lo pone `mlt-grupo-reglas`** (abajo), no la fila.
- **`mlt-grupo-reglas`** (`div.c-grupo-reglas` con `mlt-etiqueta-seccion [como]="'h4'"` y filas): lista con las filas separadas (`mlt-regla-fila + mlt-regla-fila`: `border-top` fino `pizarra-8`, `padding-top`); el título lo pone
  `mlt-etiqueta-seccion` (tarea 08: `tono` `peligro` para VAL, `acento` para RN, `neutro` el resto: `A:130`).
- **`mlt-requisito-fila`** (`c-requisito-fila` + `l-flex` `wrap ai-b g2`, `--fuera`, `__clave`, `__texto`, `__cobertura`; con `mlt-revision-check`, `mlt-ref`, `mlt-texto-enlazado`, `mlt-chip` «sin cubrir», `mlt-operacion-enlace`):
  es `.req` (`A:53-56`): `padding` 12/4 (`padding-6`/`padding-2`), borde inferior fino `pizarra-8` (`:host:last-child` sin borde: usar `.c-requisito-fila` y quitarlo con `:last-child` en el padre si es posible; si no,
  dejar el borde en todas), `__texto` `font-size-5`, `__cobertura` (`A:54` `.cov`): `font-size-3`, `pizarra-5`, alineada a la derecha, ancho máximo `45%`; `--fuera`: `opacity: var(--mlt-sys-opacity-fuera)`;
  «sin cubrir» (`A:56` `.nocov`): `peligroso-4`, `font-weight-semibold` (ya es `mlt-chip` peligro: no repetir).
- **`mlt-contexto-seccion`** (`c-contexto-seccion` sobre un `mlt-tarjeta` con `borde` `izquierdo` y `tono` `peligro` para «Qué duele hoy»; `mlt-texto`, `mlt-nota`, `mlt-revision-check` en la ranura `inicio`): es
  `.lead` + `.pain` (`A:48-50`): la tarjeta ya pone el borde y el tono (tarea 09); aquí `margin-bottom: margin-7` y el texto principal `mlt-texto destacado` (`font-size-7`). Si no hace falta nada más, **no se crea el `.scss`**.
- **`mlt-actor-ficha`** (`c-actor-ficha` con `l-flex col g2`, `__cabecera` (check + título), `__fila` (`l-extremo`, uno por caso de uso con `mlt-tarjeta [pulsable]`)): es `.actor` y `.uc-row` (`A:51-52`, `A:241-242`):
  `__fila` es una tarjeta pulsable (la hace `mlt-tarjeta`); aquí `margin` entre filas y `padding` de la fila; el nombre del caso en `font-weight-semibold`.

## Referencia del prototipo

`A:48-56`, `A:130`, `A:132-147`, `A:241-242`. Capturas: `A-explorador_requisitos.png`, `A-explorador_reglas-VAL-04.png`, `A-explorador_contexto.png`, `A-explorador_actores-Cliente%20particular.png`.

## Criterios de aceptación

- La lista de requisitos tiene filas con línea fina, el chip a la izquierda, el texto en medio y la cobertura gris a la derecha; los «fuera de alcance» se ven atenuados.
- Las reglas se leen como el prototipo: etiqueta VAL roja / RN indigo, texto, «Si no: «…»» rojo, «p. ej.» mono; las filas se separan con línea.
- «Qué duele hoy» lleva borde izquierdo; el actor lista sus casos como filas clicables.
- Sin `px`/hex fuera de tokens de diseño comentados; cada `.scss` < 4 kB.

## Tests esperados

Ninguno nuevo. Los specs de los cinco componentes siguen en verde.

## Fuera de alcance de la tarea

Las páginas; `mlt-llamada`, `mlt-tarjeta`, `mlt-chip` (06, 07, 09); la lógica de cobertura.
