---
description: Tarea 01 de la Fase 2 - cambia los inputs booleanos de los componentes genéricos de shared/ui (y revision-check) a booleanAttribute para poder escribir `<mlt-chip mono pulsable>`, sin cambiar su API ni su comportamiento.
---

# 01 · Booleanos con `booleanAttribute`

## Objetivo

Hoy solo `mlt-tabla` y `mlt-columna` usan `booleanAttribute`; el resto de componentes de `shared/ui` obliga a escribir
`[pulsable]="true"`. Unificar: todo input booleano acepta también el atributo suelto (`<mlt-chip mono pulsable>`). Es un cambio
**sobre la Fase 1**: la API no cambia (`[x]="true"` y `[x]="false"` siguen valiendo) y los tests existentes no se debilitan.

## Ficheros a modificar

Solo el `.ts` de cada componente (y `tabla.html`, ver abajo). Para cada input booleano `x = input(false)` pasa a
`x = input(false, { transform: booleanAttribute })` (importar `booleanAttribute` de `@angular/core`); los que tienen valor por
defecto `true` (`arrows`, `ajustar`) conservan el `true`.

Ficheros bajo `front/src/app/shared/ui/componentes/` (confirmar leyendo cada uno que no se ha olvidado ninguno):

- `boton-flotante/boton-flotante.ts`: `activo`, `deshabilitado`.
- `campo-edicion/campo-edicion.ts`: `deshabilitado`.
- `cargando/cargando.ts`: `cargando`.
- `check/check.ts`: `deshabilitado`, `automatico`.
- `chip/chip.ts`: `mono`, `invertido`, `tachado`, `pulsable`.
- `contador/contador.ts`: `invertido`.
- `diagrama/diagrama.ts`: `vertical`, `longest`, `directional`, `backBelow`, `fitLabels`, `draggable`, `arrows` (defecto `true`), `ajustar`
  (defecto `true`).
- `fila-dato/fila-dato.ts`: `mono`.
- `llamada/llamada.ts`: `cita`, `mono`, `discontinua`.
- `punto/punto.ts`: `halo`.
- `tarjeta/tarjeta.ts`: `plegable`, `discontinua`, `pulsable` (no `plegada`: es un `model()` y no admite transformación).
- `texto/texto.ts`: `destacado`.
- `shared/common/revision-check/revision-check.ts`: `sinTotal`.

Además, dos arreglos de estilo anotados en la Fase 1:

- `tabla/tabla.html`: `*ngTemplateOutlet` → `[ngTemplateOutlet]` (como en el resto de plantillas); si hace falta, ajustar el `imports` del
  `.ts`.
- `diagrama/diagrama-layout.ts` exporta una interfaz `Punto` que choca de nombre con la clase `Punto` de `mlt-punto`: no se cambia
  nada del código, pero **no** renombrar (otras tareas importan `Punto` de `diagrama-layout`); solo comprobar que ningún fichero
  los importa los dos sin alias.

## Contrato

Ninguna API cambia salvo que cada input booleano acepta además el atributo sin valor (`''` → `true`). Valores por defecto, nombres y
tipos iguales.

## Referencia del prototipo

No aplica (es una refactorización de código ya hecho). Referencia de estilo: `tabla/tabla.ts` y `columna/columna.ts`.

## Criterios de aceptación

- Ningún input booleano de los ficheros listados queda sin `booleanAttribute`.
- `ng build` sin errores; todos los `.spec.ts` existentes siguen pasando sin tocarlos.
- Las plantillas existentes que escriben `[x]="true"` no se modifican (siguen compilando).

## Tests esperados

(Los escribe el paso de tests.) Añadir a los `.spec.ts` de `chip`, `tarjeta`, `check`, `llamada`, `contador`, `punto`, `fila-dato`,
`texto`, `boton-flotante`, `campo-edicion` y `diagrama` **un test por componente** con un host de prueba que use el **atributo suelto**
(`<mlt-chip mono pulsable>…`) y compruebe la clase o el elemento resultante; y que con `[x]="false"` no se aplica. No quitar ni
cambiar los tests existentes.

## Fuera de alcance de la tarea

Cambiar nombres de inputs, valores por defecto, `model()` (`plegada`, `abierto`, `valor`, `activa`) o tocar cualquier otra cosa de
esos componentes; usar la forma corta en plantillas ya escritas.
