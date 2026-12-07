---
description: Tarea 23 de la Fase 2 - features/actor/componentes/actor-ficha (mlt-actor-ficha), la ficha de un actor con su check, quién es, y los casos de uso y operaciones sueltas que puede hacer, cada uno como una fila pulsable.
---

# 23 · `mlt-actor-ficha`

## Objetivo

Port del panel de la vista `actores`: el actor con su descripción y la lista de lo que puede hacer (casos de uso y operaciones que no están en ningún caso).

## Ficheros a crear

- `front/src/app/features/actor/componentes/actor-ficha/actor-ficha.{ts,html,spec.ts}`

## Contrato

```ts
// mlt-actor-ficha (class ActorFicha) — inyecta SpecService y Router
readonly actor = input.required<SpecActor & { puede: string[] }>();     // un elemento de `Especificacion.actores`
```

Raíz `[attr.data-ask]` `«actor <nombre>»`.

- Cabecera: `mlt-revision-check [clave]="'actor:' + nombre"` y `mlt-titulo [nivel]="2" [titulo]="nombre"`.
- Línea de descripción (`mlt-nota`) con las partes presentes unidas por « · »: «Se identifica con <identifica>», «Sistema externo» (si `externo`), «Puede: <puedeLibreDeActor>» (si hay),
  y la `nota` (enlazada con `mlt-texto-enlazado`).
- Un `mlt-tarjeta [pulsable]="true"` por cada **caso de uso** de `m.casosDeActor(nombre)`: `ask` `«caso de uso <id> · <nombre>»`; cabecera con `mlt-ref [id]` y el nombre en negrita
  y, a la derecha, `mlt-ref` de sus `requisitos`; debajo, `mlt-nota` «N pasos · N alternativas» (`cuantos`). Al pulsar: navega a `rutaDeCaso(id)` **salvo** si el clic viene de
  un `a` o `mlt-ref` (comprobar con `(evento.target as Element).closest('a, .c-ref')`).
- Lo mismo por cada **operación suelta** de `m.operacionesSueltasDeActor(nombre)`: `ask` `«acción <nombre> de <entidad>»`, título `Entidad › nombre` en negrita, `mlt-ref` de sus
  `requisitos` y `mlt-nota` «N validaciones · N reglas»; navega a `rutaDeEntidad(entidad)`.
- Si no hay ninguna de las dos: `mlt-nota` «Este actor no tiene casos de uso.».

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): vista `actores` (≈ líneas 900-921), `resumen(a)`, `item(...)`; CSS `.ab.uc-row`. Captura `A-explorador_actores-VISA.png`.

## Criterios de aceptación

- Reutiliza `mlt-tarjeta` pulsable (no `div` propios con borde); la lógica de qué casos y operaciones salen es de `Especificacion` (tarea 02).
- Un clic en una referencia de dentro de una fila **no** navega a la fila.

## Tests esperados

(Los escribe el paso de tests; `SpecService` falso con `Especificacion` mínimo; `Router` espiado; `RevisionService` falso; `provideRouter([])`.) Se crea; fila de caso de uso con sus contadores y
requisitos; operación suelta; clic en la fila navega a `/casos/CU-02`, clic en un `mlt-ref` no; actor sin nada → «Este actor no tiene casos de uso.»; línea de descripción con sus partes.

## Fuera de alcance de la tarea

La lista de actores (vista partida, página); estilos.
