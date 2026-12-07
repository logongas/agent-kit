---
description: Tarea 11 de la Fase 4 - cambio sobre DiagramaEntidadPagina (Fase 3) - abre DialogoEntidadService desde la URL ?entidad= con detalleEnUrl, y al cerrar vuelve al mismo diagrama sin el parámetro.
---

# 11 · Página Diagramas de entidades abre el detalle

## Objetivo

En la Fase 3 pulsar una caja solo navega a `/diagramas-entidades/<diagrama>?entidad=X` y la resalta. Ahora, cuando la URL lleva `?entidad=X` (por pulsar una caja, por un enlace o por carga directa) se abre el diálogo con su ficha; al cerrarlo
la URL vuelve al mismo diagrama sin parámetro (ADR-08). Cambio sobre **código anterior**: `abrirDetalle` y el resaltado se mantienen.

## Ficheros a modificar

- `front/src/app/features/diagrama-entidad/paginas/diagrama-entidad-pagina/diagrama-entidad-pagina.ts` (y su `.spec.ts`, ampliado sin debilitar los actuales). El `.html` no cambia.

## Contrato

La página sigue siendo la misma (inputs `diagrama` y `entidad`, `activo`, `abrirDetalle`, resaltado). Se añade:

```ts
private readonly dialogoEntidad = inject(DialogoEntidadService);       // de features/entidad/dialogos/dialogo-entidad/dialogo-entidad-service (otra feature: permitido)

/** La entidad del `?entidad=` resuelta contra la spec; `null` si no hay parámetro o no existe. */
private readonly entidadDelDetalle = computed(() => { const n = this.entidad(); return n ? (this.spec.m.entidades.find((e) => e.nombre === n) ?? null) : null; });
private readonly diagramaDelDetalle = computed(() => this.activo().nombre);

constructor() {
  afterRenderEffect(() => this.lienzo()?.resaltar(this.entidad() ?? null));      // ya existe
  detalleEnUrl({
    elemento: this.entidadDelDetalle,
    abrir: (entidad) => this.dialogoEntidad.open({ titulo: 'Entidad' }, entidad, this.diagramaDelDetalle),
    cerrar: () => void this.router.navigate(rutaDeDiagrama('entidades', this.activo().nombre), { replaceUrl: true }),   // sin queryParams: quita ?entidad=
  });
}
```

`detalleEnUrl` es de `core/navegacion/detalle-en-url` (tarea 03). `diagramaDelDetalle` es una `computed` para que el diálogo la lea (`Signal<string | null>`); el comentario de `abrirDetalle` («el diálogo… es de otra fase») se actualiza.

## Referencia del prototipo

`A-explorador.html` 6112-6117 (`OPEN['diagramas-entidades']`: abre la ficha de la entidad en el diagrama actual si está en él, si no en el primero que la tenga: lo hace `diagramaActivo`), 5359 (`leaveScrDlg`: volver al diagrama), 5340-5344.

## Criterios de aceptación

- `?entidad=Cuenta` (carga directa) abre el diálogo «Entidad» con la ficha de Cuenta y la caja resaltada.
- Pulsar una caja navega a `?entidad=X` y abre el diálogo; pulsar un chip de relación dentro de la ficha (`?entidad=Y`) cambia el contenido **sin cerrar ni reabrir**.
- ×, Esc y clic en el fondo cierran y la URL queda `/diagramas-entidades/<diagrama>` (el diagrama de `activo()`), sin añadir entrada al historial; **atrás** del navegador (parámetro desaparece) cierra sin navegar de más.
- Un `?entidad=` que no existe en la spec no abre ningún diálogo (y no lanza).
- Al salir de la página (un enlace de la ficha a `/entidades/X` o al menú) el diálogo se cierra.
- El resto del comportamiento de la página no cambia.

## Tests esperados

(Los escribe el paso de tests; los actuales siguen verdes.) `diagrama-entidad-pagina.spec.ts`: falso de `DialogoEntidadService` (`open: vi.fn(() => ({ close: vi.fn(), afterClosed: () => subject }))`): con `setInput('entidad', 'Cuenta')` se llama a `open` con título «Entidad» y señales que valen la entidad y el diagrama; con una entidad inexistente no se llama;
cerrar el diálogo (emitir `afterClosed`) navega a `rutaDeDiagrama('entidades', …)` con `replaceUrl: true` (espía de `Router.navigate`); cambiar `entidad` a `undefined` cierra el diálogo y no navega.

## Fuera de alcance de la tarea

El diálogo y su servicio (06); el helper (03); la página de pantallas (12).
