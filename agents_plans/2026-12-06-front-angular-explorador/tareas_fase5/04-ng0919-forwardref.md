---
description: Tarea 04 de la Fase 5 - cambio sobre features/referencia y features/pantalla - rompe el ciclo de imports ref → ref-popover → texto-enlazado/wireframe → ref con forwardRef para que el popover de referencias abra en ng serve (NG0919) sin perder su chunk perezoso.
---

# 04 · Arreglo de NG0919 en el popover de referencias

## Objetivo

En `ng serve` pulsar un chip `[data-ref]` no abre el popover y la consola da `NG0919: Cannot read @Component metadata`. Hay un **ciclo de imports de módulos TS** entre cinco ficheros y, con el HMR de plantillas
(activo por defecto en `ng serve`), el compilador no difiere las dependencias del `@defer`, así que `Ref` llega `undefined` según el orden de evaluación. Con `ng build` y `ng test` el compilador difiere
`RefPopover` y no pasa. Hay que arreglarlo sin perder el chunk perezoso de `RefPopover` (comprobado antes del arreglo: `chunk-…js` «ref-popover», ~29 kB, y `Ref`/`TextoEnlazado`/`ChipTipo` en un chunk compartido).

## Ficheros a crear o modificar

- `front/src/app/features/referencia/componentes/ref/ref.ts` (línea 21: `imports: [Chip, Popover, RefPopover]`).
- `front/src/app/features/referencia/componentes/ref-popover/ref-popover.ts` (línea 19: `imports: [Aviso, Chip, EtiquetaSeccion, Texto, Wireframe, Ref, TextoEnlazado]`).
- `front/src/app/features/referencia/componentes/texto-enlazado/texto-enlazado.ts` (línea 9: `imports: [Ref]`).
- `front/src/app/features/pantalla/componentes/wireframe-componente/wireframe-componente.ts` (línea 12: `imports: [TextoEnlazado]`).
- `front/src/app/features/pantalla/componentes/wireframe/wireframe.ts` (línea 10: `imports: [NgTemplateOutlet, WireframeComponente]`).

## Contrato

El ciclo (hallado por componentes fuertemente conexas del grafo de imports, solo estos cinco ficheros):

```
ref.ts:9 → ref-popover.ts:13 → ref.ts
ref.ts:9 → ref-popover.ts:14 → texto-enlazado.ts:4 → ref.ts
ref.ts:9 → ref-popover.ts:12 → wireframe.ts:5 → wireframe-componente.ts:4 → texto-enlazado.ts:4 → ref.ts
```

- **Arreglo mínimo**: poner `forwardRef(() => X)` en cada elemento de `imports` que cierra el ciclo (`forwardRef` de `@angular/core`): `Ref`: `forwardRef(() => RefPopover)`; `RefPopover`:
  `forwardRef(() => Wireframe)`, `forwardRef(() => Ref)`, `forwardRef(() => TextoEnlazado)`; `TextoEnlazado`: `forwardRef(() => Ref)`; `WireframeComponente`: `forwardRef(() => TextoEnlazado)`;
  `Wireframe`: `forwardRef(() => WireframeComponente)`. Hay que envolverlos **todos**: qué clase llega `undefined` depende del orden de evaluación, que cambia con la página que importe primero.
- **Comprobar que no se pierde el chunk perezoso**: tras el cambio, `ng build --configuration development` debe seguir sacando `RefPopover` en su propio chunk y `ref.js` (o el chunk compartido de `Ref`) **sin**
  `import` estático de `ref-popover` (solo el `import()` del `@defer`). Se comprueba mirando la salida del build (lista de chunks) y, si hace falta, con `npx ngc -p tsconfig.app.json --outDir /tmp/ngc-fase5` y un `grep`.
- **Si `forwardRef(() => RefPopover)` dentro de `imports` hace que el compilador deje de diferir `RefPopover`** (el chunk desaparece o `ref` lo importa estático): probar a dejar `RefPopover` sin `forwardRef`
  en `ref.ts` (es la arista que el `@defer` ya corta en `build`) y envolver solo el resto; si tampoco, pasar a la alternativa: `import()` dinámico real al abrir la primera vez y pintarlo con
  `NgComponentOutlet`, **sin `@defer`**, manteniendo el contrato de `mlt-ref` (input `id`, output `pulsada`, popover con «Ir a»). Anotar en el informe cuál se aplicó y por qué.
- **Confirmar la causa antes de dar el arreglo por bueno**: arrancar `cd front && npx ng serve` **con HMR activo** (no `--no-hmr`), cargar `/casos/CU-01` en Chromium con Playwright (`playwright-core` en un directorio
  fuera del repo, headless con `--no-sandbox`), pulsar un chip `[data-ref]` y comprobar que aparece el popover y que la consola **no** da NG0919. Antes del arreglo debe fallar (si no falla, es que la causa es otra: parar e
  informar). Matar el servidor al terminar.

## Referencia del prototipo

No aplica (arreglo de código).

## Criterios de aceptación

- Con `ng serve` y HMR activo, pulsar un chip de referencia en `/casos/CU-01` abre el popover con su ficha y la consola queda sin NG0919.
- `ng build --configuration development` sin avisos de circularidad y con `RefPopover` en un chunk propio.
- `ng test --watch=false` en verde (`ref.spec.ts`, `ref-popover.spec.ts`, `texto-enlazado.spec.ts`, `wireframe*.spec.ts` sin cambios de expectativas).

## Tests esperados

Ninguno nuevo si se aplica `forwardRef` (el spec de `ref` ya comprueba que un clic abre el popover). Si se pasa a `import()` dinámico, los tests de `ref` se **actualizan sin debilitarlos** (sigue siendo «un clic
abre el popover con la ficha», «Ir a» navega y Escape lo cierra).

## Fuera de alcance de la tarea

Estilar el popover (tarea 17); cambiar el contenido de la ficha; desactivar el HMR en `angular.json` (descartado: se pierde el recambio en caliente de toda la app).
