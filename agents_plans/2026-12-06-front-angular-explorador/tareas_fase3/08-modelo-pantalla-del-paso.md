---
description: Tarea 08 de la Fase 3 - corrección en core/spec/modelo.ts - Especificacion.pantallaDelPaso ya no lanza TypeError cuando el índice es mayor que el número de pasos (alternativas «7b» en un caso de 5 pasos).
---

# 08 · `pantallaDelPaso` robusto

## Objetivo

Código de la Fase 0/2 que la Fase 2 dejó anotado sin corregir: `Especificacion.pantallaDelPaso(c, i)` recorre `c.pasos[k]` hasta `k < i`; con `i > c.pasos.length`
(una alternativa «7b» en un caso de 5 pasos, vía `pantallaDeAlternativa`) accede a `undefined.screen` y lanza `TypeError`. `mlt-caso-arbol` lo llama con datos
reales en el navegador, así que se corrige antes de ver la vista de Casos de uso.

## Ficheros a modificar

- `front/src/app/core/spec/modelo.ts` (`pantallaDelPaso`, ≈ línea 426)
- `front/src/app/core/spec/modelo.spec.ts` (ampliar sin debilitar nada)

## Contrato

La firma no cambia: `pantallaDelPaso(c: CasoUso, i: number): string`. Cambia el comportamiento solo fuera de rango:

- El recorrido se limita a `Math.min(i, c.pasos.length)` pasos: un `i` mayor que el número de pasos devuelve la pantalla en la que queda el caso tras el último paso (la del último
  `screen` visto),. El prototipo nunca llama con `i` fuera de rango; aquí se decide la salida segura.
- Con `i < 0` se comporta como `i = 0`. Un caso sin pasos devuelve `c.pantallas[0]`.
- `pantallaDeAlternativa` y `accionesEnPantalla` no cambian.

## Referencia del prototipo

`m.pantallaDelPaso` y `m.pantallaDeAlternativa` en `hs-core.js` (≈ líneas 369-376).

## Criterios de aceptación

- `m.pantallaDelPaso(caso, caso.pasos.length + 5)` no lanza y devuelve una pantalla del caso.
- Todos los resultados que ya daba para `0 ≤ i < pasos.length` son idénticos.

## Tests esperados

En `modelo.spec.ts`: fuera de rango por encima y por debajo, caso sin pasos, y que los índices válidos siguen igual.

## Fuera de alcance de la tarea

`huella()` (el comentario dice «cada línea» y recorta el texto entero; no afecta a nada).
