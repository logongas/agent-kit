---
description: Tarea 09 de la Fase 4 - cambio sobre mlt-titulo (Fase 1) - el host lleva data-ask «título «…»» (con un input ask que lo sustituye) para que el robot pueda pedir un cambio sobre un título, como el prototipo con h1-h4.
---

# 09 · `mlt-titulo` con `data-ask`

## Objetivo

La wiki de dominio (`peticion-de-cambio.md`) cuenta «título» entre las piezas con robot y el prototipo etiquetaba los `h1`-`h4` como `título «…»`. Hoy `mlt-titulo` no lleva `data-ask`. Cambio sobre **código anterior**: la API se mantiene.

## Ficheros a modificar

- `front/src/app/shared/ui/componentes/titulo/titulo.ts` (y su `titulo.spec.ts`, ampliado por el paso de tests sin debilitar los actuales).

## Contrato

```ts
// titulo.ts
/** Sustituye al `data-ask` automático (`título «…»`); `''` lo quita. */
readonly ask = input<string>();
protected readonly askEfectivo = computed(() => this.ask() ?? `título «${resumir(this.titulo())}»`);   // resumir: recorta a 60 caracteres con «…»
// host: { '[attr.data-ask]': 'askEfectivo() || null' }
```

`resumir` es una función local (como `short` del prototipo, `hs-core.js` 1016: máximo 60 caracteres, `slice(0, max - 1) + '…'`); si ya existe un helper equivalente en `shared/ui`, usarlo.

Cuidado: `mlt-cabecera-panel` y las fichas ya llevan su `data-ask` en el host y **contienen** un `mlt-titulo`; el robot sube por `closest('[data-ask]')`, así que verá `entidad Cuenta › título «Cuenta»` como el prototipo; es lo esperado.

## Referencia del prototipo

`hs-core.js` 1016-1017 (`short`) y 1019, 1033-1037 (`askLabel`: `título «…»` para `h1, h2, h3, h4`).

## Criterios de aceptación

- `mlt-titulo` sin `ask` lleva `data-ask="título «<titulo>»"` (recortado a 60 caracteres); con `ask="x"`, `x`; con `ask=""`, ninguno.
- Ninguna página ni test existente se rompe (revisar los `.spec.ts` que buscan `data-ask` exacto; si alguno asume que no hay ninguno dentro de un título, ajustarlo sin debilitarlo).

## Tests esperados

(Los escribe el paso de tests.) `titulo.spec.ts`: el atributo automático, el recorte de un título largo, el `ask` explícito y el vacío.

## Fuera de alcance de la tarea

El robot (tarea 10); el resto de componentes sin `data-ask`.
