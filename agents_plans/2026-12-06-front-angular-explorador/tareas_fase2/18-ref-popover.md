---
description: Tarea 18 de la Fase 2 - features/referencia/componentes/ref-popover (mlt-ref-popover), la ficha emergente de una referencia con su contenido según el tipo (requisito, reglas, caso de uso, escenario, pantalla con miniatura, supuesto y pregunta) y el botón «Ir a…».
---

# 18 · `mlt-ref-popover` (la ficha de una referencia)

## Objetivo

Port de `refCard(model, id)` de `hs-core.js`: lo que se ve al pulsar una referencia (`R-01`, `VAL-04`, `CU-02`…). Es solo la **ficha** (contenido);
abrirla al pulsar una referencia es la tarea 26 (cambio sobre `mlt-ref`). Se carga con `@defer`, así que puede importar `mlt-wireframe` sin crear
un ciclo (ver «Comprobación» de `tareas.md`).

## Ficheros a crear

- `front/src/app/features/referencia/componentes/ref-popover/ref-popover.{ts,html,spec.ts}`

## Contrato

```ts
// mlt-ref-popover (class RefPopover) — inyecta SpecService
readonly id = input.required<string>();
readonly ir = output<void>();           // se emite al pulsar «Ir a …» (quien lo abre cierra el popover)
```

Resolver `x = spec.m.byId[id]` (el modelo ya indexa todo); si no existe: cabecera con el id y `mlt-aviso` «No existe en la spec ⚠️».

**Cabecera** (todos): `mlt-ref [id]` (chip), `NOMBRES_TIPO[tipo]` (y, en reglas, ` · ` + `propietarioDeRegla(regla)`) y un título en negrita
según el tipo. **Cuerpo** por tipo (`@switch` sobre `tipoRef(id)`):

| tipo | título | cuerpo |
|------|--------|--------|
| `R` | — | texto enlazado; «Prioridad:» con un `mlt-chip` (`imprescindible` → `peligro`, `deseable` → `aviso`, `fuera de alcance` → `neutro`); «Lo cubren:» con un `mlt-ref` por cada caso de uso y regla de `coberturaDeReq` |
| `VAL`, `RN`, `RES`, `RUI` | el texto enlazado | si hay `mensaje`, «Si no se cumple» + mensaje; los `ejemplos` (lista mono, enlazados); «Escenarios:» con un `mlt-ref` por cada `m.escenariosDeRegla(id)` |
| `CC` | el campo | «Cuándo» + `cuando` enlazado; «Cálculo» + `calculo` enlazado; ejemplos (sin escenarios) |
| `CU` | el nombre | `ol` con el texto enlazado de cada paso; «Escenarios:» con un `mlt-ref` por `m.escenariosDe(id)` |
| `ESC` | el nombre | caso (`mlt-ref`) y tipo; «Partida» si hay; «Se espera» con lista de `espera[].text` enlazados; «Prueba:» con un `mlt-ref` por regla de `prueba` |
| `P` | el nombre | si `pantalla.filas.length`, `mlt-wireframe [pantalla] [mini]="true"` (si no, nada) |
| `S`, `Q` | — | el texto enlazado |

Al final, **si hay ruta** (`rutaDeReferencia(id)` no es `null`): un `mlt-chip [enlace]="ruta" [tono]="'acento'" [iconoFinal]="'arrow_forward'"` con el texto
«Ir a <id>», que al pulsarse emite `ir`.

Etiquetas pequeñas con `mlt-etiqueta-seccion [como]="'p'"`; listas de refs con `l-flex`. No usa `innerHTML`.

## Referencia del prototipo

`hs-core.js` (localizar por nombre): `refCard(model, id)`, `ejemplos(x)`, `chips(label, ids)`, `installRefPopover` (≈ líneas 933-983). CSS `.pop-h`, `.pop-k`,
`.pop-ej`, `.pop-wf`, `.prio-*`. `NOMBRES_TIPO` está en `core/spec/referencias.ts`.

## Criterios de aceptación

- Una ficha por cada tipo de la tabla; un id inexistente no rompe.
- «Ir a» usa `rutaDeReferencia` (no construye rutas) y emite `ir`.
- Los `mlt-ref` de dentro son los mismos del resto de la app.

## Tests esperados

(Los escribe el paso de tests; `SpecService` falso con un `Especificacion` mínimo; `provideRouter([])`.) Se crea; un test por tipo (R con prioridad y cobertura,
VAL con mensaje y escenarios, CC, CU con pasos, ESC, P con wireframe, S/Q); id inexistente; el enlace «Ir a» tiene el `href` esperado y emite `ir`.

## Fuera de alcance de la tarea

Abrirla al pulsar una referencia, doble clic y cierre (26); el `mlt-popover` (Fase 1); estilos.
