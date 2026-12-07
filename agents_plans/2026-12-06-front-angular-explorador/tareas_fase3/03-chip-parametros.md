---
description: Tarea 03 de la Fase 3 - cambio sobre shared/ui/componentes/chip - nuevo input parametros (queryParams) para que un chip enlace a una URL con parámetros de consulta, necesario para abrir el detalle de un diagrama.
---

# 03 · `mlt-chip` con `parametros`

## Objetivo

Cambio sobre la Fase 1. El enlace de una relación dentro de un diagrama es `/diagramas-entidades/<diagrama>?entidad=Cuenta` (decisión de la fase) y
`mlt-chip` solo admite `enlace` (ruta). Se añade el input `parametros`.

## Ficheros a modificar

- `front/src/app/shared/ui/componentes/chip/chip.ts`
- `front/src/app/shared/ui/componentes/chip/chip.html`
- `front/src/app/shared/ui/componentes/chip/chip.spec.ts` (actualizar/ampliar sin debilitar nada)

## Contrato

```ts
readonly parametros = input<Params>();   // `Params` de @angular/router: parámetros de consulta del enlace
```

- En `chip.html`, el `<a>` pasa a `[routerLink]="destino" [queryParams]="parametros()"`. Sin `parametros` el enlace es idéntico al de hoy.
- El resto de la API (inputs, outputs, clases `c-chip*`, `data-ask`) **no cambia**. `shared/ui` ya importa de `@angular/router` (`RouterLink`); no importa nada de `core/`.

## Referencia del prototipo

No aplica (en el prototipo la URL era un solo segmento).

## Criterios de aceptación

- `<mlt-chip [enlace]="['/diagramas-entidades','D']" [parametros]="{ entidad: 'Cuenta' }">` pinta un `<a>` con `href="/diagramas-entidades/D?entidad=Cuenta"`.
- Todos los usos existentes de `mlt-chip` siguen igual (build y tests en verde).

## Tests esperados

En `chip.spec.ts`: el `href` lleva el queryParam; sin `parametros` no lleva `?`; un `parametros` sin `enlace` no pinta `<a>`.

## Fuera de alcance de la tarea

Usarlo (tarea 09).
