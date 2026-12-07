---
description: Tarea 09 de la Fase 2 - features/contexto/componentes/contexto-seccion, la tarjeta con check de revisado y los párrafos de «Qué es» y «Qué duele hoy» de la vista Contexto.
---

# 09 · `mlt-contexto-seccion`

## Objetivo

La vista Contexto enseña dos tarjetas («Qué es» y «Qué duele hoy»), cada una con su check de revisado y sus párrafos con referencias.
Es un componente de feature para que la página solo coloque componentes (Fase 3).

## Ficheros a crear

- `front/src/app/features/contexto/componentes/contexto-seccion/contexto-seccion.{ts,html,spec.ts}`

## Contrato

```ts
readonly titulo = input.required<string>();        // «Qué es» / «Qué duele hoy»
readonly clave = input.required<string>();         // `seccion:Resumen` | `seccion:Problema` (clave de revisión)
readonly parrafos = input.required<string[]>();    // m.texto.resumen / m.texto.problema
readonly destacado = input(false);                 // «Qué es» va con el texto destacado (`.lead` del prototipo)
readonly dolor = input(false);                     // «Qué duele hoy» lleva borde a la izquierda con tono `peligro`
readonly ask = input.required<string>();           // «sección «Qué es»» / «sección «Qué duele hoy»»
```

Plantilla: `mlt-tarjeta [titulo]="titulo()" [ask]="ask()" [borde]="dolor() ? 'izquierdo' : 'ninguno'" [tono]="dolor() ? 'peligro' : 'neutro'"` con, en la ranura
`[inicio]`, `mlt-revision-check [clave]="clave()"`. Dentro, un `mlt-texto [destacado]="destacado()"` por cada párrafo (`@for`, `track $index`) con `mlt-texto-enlazado [texto]`.
Si no hay párrafos: `mlt-nota` «Sin texto.».

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): vista `contexto` en `RENDER` (≈ línea 810): dos `div.card[data-ask]`, `h3.rev-h` con
`revCheck`, párrafos con `linkify`. Captura `A-explorador_contexto.png`.

## Criterios de aceptación

- El `data-ask` llega al elemento raíz de la tarjeta; el check usa `clave`; los párrafos pasan por `mlt-texto-enlazado`.
- Reutiliza `mlt-tarjeta`, `mlt-texto` y `mlt-revision-check`; nada de HTML propio para el borde ni el título.

## Tests esperados

(Los escribe el paso de tests; `provideRouter([])` y un `RevisionService` falso.) Se crea con `setInput`; pinta un párrafo por elemento;
`dolor` pone el borde izquierdo de tono `peligro`; con `destacado` el texto va destacado; el `data-ask` está en el DOM.

## Fuera de alcance de la tarea

La página, el título y la descripción de la vista (Fase 3); estilos.
