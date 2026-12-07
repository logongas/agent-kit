---
description: Tarea 24 de la Fase 5 - cambio sobre las páginas de diagramas de entidades y de pantallas - el data-ask de cada diagrama de la lista pasa de «diagrama X» a «diagrama «X»» como el prototipo.
---

# 24 · `ask` de los diagramas con comillas

## Objetivo

La Fase 3 dejó anotado que el `data-ask` de los ítems de la lista de diagramas sale `diagrama X` y el prototipo usa `diagrama «X»` (con las comillas latinas). Lo lee el robot (`contextoDe`) para construir «Sobre qué» (`vista «…» › diagrama «Cuentas» › …`).

## Ficheros a crear o modificar

- `front/src/app/features/diagrama-entidad/paginas/diagrama-entidad-pagina/diagrama-entidad-pagina.html` (línea 15: `[ask]="'diagrama ' + d.nombre"`).
- `front/src/app/features/diagrama-pantalla/paginas/diagrama-pantalla-pagina/diagrama-pantalla-pagina.html` (línea 13: `[ask]="'diagrama ' + d.nombre"`).
- Sus `.spec.ts` si comprueban el texto.

## Contrato

- El valor pasa a `'diagrama «' + d.nombre + '»'` en las dos plantillas. Comprobar el prototipo (`A:845-860`, `ask:` de los items de los diagramas) para confirmar el texto exacto y, si el de las pantallas difiere, usar el de cada vista.
- Nada más cambia (inputs, rutas, lógica).

## Referencia del prototipo

`A:838-860` (el `ask` de `splitView` de datos y de diagramas).

## Criterios de aceptación

- `grep -rn "'diagrama '" front/src/app` ya no encuentra esos dos usos.
- En navegador, el botón 🤖 sobre un ítem de la lista de diagramas abre el diálogo con «Sobre qué» = `vista «Diagramas de entidades» › diagrama «…»`.

## Tests esperados

Actualizar (sin debilitar) las expectativas de `diagrama-entidad-pagina.spec.ts` y `diagrama-pantalla-pagina.spec.ts` si leen el atributo `data-ask`.

## Fuera de alcance de la tarea

El resto de `ask` de las páginas (están bien); el robot.
