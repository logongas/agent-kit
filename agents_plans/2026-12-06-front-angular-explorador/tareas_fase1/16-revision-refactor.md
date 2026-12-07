---
description: Tarea 16 de la Fase 1 - refactorizar mlt-revision-check y mlt-revision-progreso (Fase 0, shared/common) para que usen mlt-check y mlt-contador por debajo, sin cambiar su API.
---

# 16 · Refactor de `mlt-revision-check` y `mlt-revision-progreso`

## Objetivo

Que haya una sola forma de pintar un check y un contador: los dos componentes de `shared/common` de la Fase 0 pasan a usar `mlt-check`
(tarea 10) y `mlt-contador` (tarea 09) en su plantilla. **Su API pública no cambia**: lo que se hizo con ellos sigue valiendo.

## Ficheros a crear o modificar

Modificar:

- `front/src/app/shared/common/revision-check/revision-check.ts` y `.html`
- `front/src/app/shared/common/revision-progreso/revision-progreso.ts` y `.html`

Crear: `revision-check.spec.ts` y `revision-progreso.spec.ts` en sus carpetas.

No tocar `core/revision/*` ni a quien use estos componentes (todavía nadie).

## Contrato

Se mantiene todo lo que ya expone (leer el código actual antes de cambiar nada):

- `mlt-revision-check`: inputs `clave` (requerido) y `sinTotal`; `host: { '[hidden]': '!existe()' }`; el `titulo` y el estado salen de
  `RevisionService`; al pulsar, `preventDefault`, `stopPropagation` y `revision.toggle(clave)`.
- `mlt-revision-progreso`: input `claves`; `host: { '[hidden]': '!progreso().total' }`; texto «hechos/total» y título.

Cambia solo la plantilla:

- `revision-check.html`: `<mlt-check [estado]="estado()" [titulo]="titulo()" (alternado)="alternar($event)">` y, si `conHijos()`,
  `<mlt-revision-progreso [claves]="clave()" />` proyectado dentro. Se importa `Check` de
  `../../ui/componentes/check/check`. Se quita el `<button>` propio y las clases `c-revision-check__boton*`; se mantiene `c-revision-check`
  en el host.
- `revision-progreso.html`: `<mlt-contador [valor]="progreso().hechos + '/' + progreso().total" [tono]="hecho() ? 'exito' : 'neutro'"
  [titulo]="titulo()" />`. Se importa `Contador`.
- `shared/common` puede importar de `shared/ui` (permitido).

## Referencia

Código actual de los dos componentes (`front/src/app/shared/common/revision-check/`, `revision-progreso/`) y tareas 09 y 10.

## Criterios de aceptación

- Los dos compilan y conservan sus selectores, inputs y comportamientos (ocultarse sin clave o sin total; toggle al pulsar; progreso
  del grupo al lado cuando hay hijos).
- `mlt-revision-check` ya no contiene un `<button>` propio ni `@switch` de símbolos; `mlt-revision-progreso` ya no pinta el texto por su
  cuenta.
- Ni `core/` ni otros componentes se modifican.

## Tests esperados

Necesitan datos: `RevisionService` depende de `SpecService`. En los tests se **sustituye `RevisionService`** por un doble con
`has`, `estado`, `que`, `fecha`, `progreso` y `toggle` (`{ provide: RevisionService, useValue: … }`), sin HTTP.

- «Se crea» de los dos (`setInput('clave', 'R-01')` / `setInput('claves', ['R-01'])`).
- `mlt-revision-check`: pinta `mlt-check` con el estado del servicio; al pulsar llama a `toggle`; con `has() === false` el host está oculto;
  `sinTotal` oculta el progreso.
- `mlt-revision-progreso`: pinta «hechos/total» con el tono `exito` cuando están todos.

## Fuera de alcance de la tarea

Cualquier cambio en `core/revision`, estilos y el uso de estos componentes en páginas.
