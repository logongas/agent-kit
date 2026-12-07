---
description: Tarea 26 de la Fase 2 - cambio sobre la Fase 1 en features/referencia - mlt-ref abre mlt-ref-popover en un mlt-popover cargado con @defer (clic abre, doble clic navega), sin servicio y sin ciclo de imports, manteniendo el output pulsada.
---

# 26 · `mlt-ref` abre el popover de la referencia

## Objetivo

En la Fase 1 `mlt-ref` solo emite `pulsada`. Ahora, al pulsarlo **abre la ficha** (`mlt-ref-popover`, tarea 18) y, con doble clic, **navega** a la pieza. Es un **cambio sobre código de la Fase 1**
(`features/referencia/componentes/ref/`): se mantiene su API (`id`, `pulsada`) y se **amplían** los tests, sin debilitar ninguno.

Decisión del usuario: el popover se carga con `@defer` dentro de `mlt-ref`, sobre `mlt-popover` (Fase 1), **sin servicio ni `import()` manual**.

## Ficheros a modificar

- `front/src/app/features/referencia/componentes/ref/ref.ts` y `ref.html` (y su `ref.spec.ts`, que lo actualiza el paso de tests).
- **No** tocar `texto-enlazado` (usa `mlt-ref` y le llega el comportamiento solo).

## Contrato

- API sin cambios: `id = input.required<string>()`, `pulsada = output<RefPulsada>()`, `RefPulsada`.
- Nuevo estado interno: `protected readonly abierta = signal(false)`; `protected readonly ancla = inject(ElementRef).nativeElement` (el host `mlt-ref`);
  inyecta `Router`.
- `pulsar(evento)` (ya existente): sigue haciendo `preventDefault`/`stopPropagation` y emitiendo `pulsada`; **además**:
  - `detail === 2` (doble clic) → `router.navigate(rutaDeReferencia(id))` si la ruta no es `null`, y `abierta.set(false)`;
  - si no → `abierta.update(v => !v)`. (`mlt-popover` documenta que el ancla es quien lo alterna.)
- Plantilla: el `mlt-chip` actual **y**
  ```html
  <mlt-popover [ancla]="ancla" [(abierto)]="abierta" [titulo]="nombreTipo()">
    @defer (when abierta()) {
      <mlt-ref-popover [id]="id()" (ir)="abierta.set(false)" />
    }
  </mlt-popover>
  ```
  (`mlt-popover` es de `shared/ui/componentes/popover/popover`; revisar su API real en el código antes de enlazar: `ancla` requerido, `abierto` es `model`.) El popover solo monta
  su contenido cuando está abierto.
- **Sin ciclos**: `ref.ts` importa `RefPopover` **solo** para el `@defer` (Angular lo saca del bundle principal); no se importa `RefPopover` en ningún otro sitio
  de `ref.ts`. Comprobar que `ng build` no avisa de dependencias circulares.

## Referencia del prototipo

`hs-core.js`: `installRefPopover(model, onOpen)` (≈ líneas 952-983): clic = ficha con «Ir a …»; doble clic (`e.detail === 2`) = ir; cierra con Escape, clic fuera y scroll (lo hace `mlt-popover`).

## Criterios de aceptación

- Un clic abre/cierra el popover; un doble clic navega a la ruta del id y lo cierra; `pulsada` se sigue emitiendo con `doble` correcto.
- `ng build --configuration development` sin avisos de dependencias circulares y con `RefPopover` en un chunk perezoso (no en el principal).
- No hay servicio nuevo ni `Overlay`/`ComponentPortal` manual.

## Tests esperados

(Los escribe el paso de tests; actualizar `ref.spec.ts` sin quitar los de ahora: `provideRouter([])` y un `SpecService` falso para el contenido.) Un clic emite `pulsada` con `doble: false` y abre el
popover (se crea `mlt-ref-popover` tras `whenStable`); el segundo clic lo cierra; `new MouseEvent('click', { detail: 2 })` navega (espiar `Router.navigate`) y emite `doble: true`;
un id desconocido con doble clic no navega; `preventDefault`/`stopPropagation` siguen funcionando.

## Fuera de alcance de la tarea

La ficha (18); el popover genérico (Fase 1); cualquier servicio de popover; estilos.
