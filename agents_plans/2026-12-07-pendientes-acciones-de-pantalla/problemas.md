---
description: problema de human-markdown que dejó a la vista la revisión de arquitectura de las acciones de pantalla - la regla de qué es una acción de la persona está en el back y en el front con verbos distintos. Solo dice el problema y la solución; cómo se hace se decidirá en otro plan.
sources:
  - resource: /agents_plans/2026-12-07-acciones-de-pantalla/diseno.md
---

# Pendientes de las acciones de pantalla

Salen de la revisión de arquitectura del front de los cambios del plan
[acciones de pantalla](/agents_plans/2026-12-07-acciones-de-pantalla/diseno.md). Ese plan los dejó fuera,
así que aquí solo se dicen **el problema y la solución**. **Cómo** se hace cada uno lo decidirá otro plan.

## 1. La regla de qué es una acción de la persona está en dos sitios

### Problema

Para saber en qué pantalla ocurre un paso, el back (`back/src/conversion/pantalla-del-paso.ts`) decide si el
paso es una acción de la persona con los verbos `pulsa`, `toca` y `selecciona`. Después escribe el resultado
en `ocurreEn` y el front solo lo lee, como pide la ADR-05 («la regla está en un solo sitio»).

Pero el árbol del caso de uso del front (`front/.../caso-arbol/arbol.ts`, `USER_ACT` y `esAccionDeUsuario`)
también decide si un paso es una acción, y lo hace con **otra lista**, que además tiene `elige`, `escribe`,
`rellena`, `marca`, `introduce` y `pestaña`. Con ella elige qué notas son acciones y adónde lleva el paso.

Así, en un mismo paso los dos pueden decidir distinto. Por ejemplo, en P-02, «Elige la cuenta -> P-04»:

- el back no lo toma como acción y dice que ocurre en P-04;
- el árbol sí lo toma como acción y lo dibuja como si se eligiera en P-04, apuntando al boceto de P-04.

Ya no es solo un fallo del dibujo: `build` exige que P-04 declare la operación de ese paso, cuando la persona
la lanza desde P-02. Es la misma regla en dos sitios, justo lo que la ADR-05 quería evitar.

### Solución

Que **solo el back** decida si un paso es una acción de la persona, con **una sola lista de verbos**, y que
mande la respuesta en `spec.json` junto a `ocurreEn`. El front deja de interpretar el texto del paso y lee lo
que dice el back.

Unificar las dos listas cambia en qué pantalla ocurren algunos pasos de las especificaciones que ya existen.
Por eso hay que decidir qué lista se queda, y documentarlo en la ADR-05 y en
`agents_wiki/human-markdown/back/conversion.md`.

