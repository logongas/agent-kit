---
description: Tarea 06 de la Fase 4 - features/entidad/dialogos/dialogo-entidad con DialogoEntidad (la ficha de una entidad en grande, 1280 px) y DialogoEntidadService.open que recibe la entidad y el diagrama como señales para cambiar de contenido sin cerrarse.
---

# 06 · `dialogo-entidad` y su servicio

## Objetivo

La ficha de una entidad abierta desde un diagrama (`entidadDetalle` del prototipo, 6003-6033). El contenido ya existe: `mlt-ficha-entidad` (Fase 2). Esta tarea solo pone el marco y el servicio. La barra del marco dice **«Entidad»**
(decidido); la ficha pone debajo el nombre y el check.

## Ficheros a crear

- `front/src/app/features/entidad/dialogos/dialogo-entidad/dialogo-entidad.ts`, `.html`, `dialogo-entidad-service.ts` y los `.spec.ts`.

## Contrato

```ts
// dialogo-entidad-service.ts
@Injectable({ providedIn: 'root' })
export class DialogoEntidadService {
  /**
   * Abre la ficha de una entidad. Las señales permiten cambiar de entidad sin cerrar el diálogo; si `entidad()` pasa a `null` el contenido se vacía mientras se cierra.
   * `diagrama` es el nombre del diagrama de origen (los enlaces de la ficha a otras entidades se quedan en él, `?entidad=<destino>`).
   */
  open(configuracion: ConfiguracionDialogo, entidad: Signal<Entidad | null>, diagrama: Signal<string | null>): MatDialogRef<DialogoEntidad>;
  // MatDialog.open(DialogoEntidad, { data: { titulo: configuracion.titulo, entidad, diagrama } satisfies DatosDialogoEntidad, width: configuracion.width ?? '1280px', maxWidth: configuracion.maxWidth ?? '96vw',
  //   maxHeight: '92vh', ariaLabel: configuracion.titulo, autoFocus: 'dialog', closeOnNavigation: false })   // la URL, no el historial, cierra (ver tareas.md)
}

// dialogo-entidad.ts (sin selector; clase DialogoEntidad; imports Dialogo, FichaEntidad)
export interface DatosDialogoEntidad { titulo: string; entidad: Signal<Entidad | null>; diagrama: Signal<string | null>; }
```

```html
<mlt-dialogo [titulo]="datos.titulo">
  @if (datos.entidad(); as e) {
    <mlt-ficha-entidad [entidad]="e" [diagrama]="datos.diagrama()" />
  }
</mlt-dialogo>
```

`Entidad` es el tipo de `core/spec/modelo.ts` (el que recibe `mlt-ficha-entidad`). El título de la barra («Entidad») lo pasa **quien abre** en `configuracion.titulo` (tarea 11); el servicio lo copia a los datos porque el contenido no recibe la `ConfiguracionDialogo`.

`mlt-ficha-entidad` ya lleva `data-ask` (`entidad X`) en su host, así que el robot funciona dentro del diálogo.

## Referencia del prototipo

`A-explorador.html` 5340-5362 (`openScrDlg`, `closeScrDlg`, `leaveScrDlg`: ✕, Esc y clic fuera cierran y vuelven a la vista), 1394-1413 (`.scr-dlg`: 1280 px, 92 vh), 6003-6033 (`entidadDetalle`), 6115 (`dataset.ask = 'entidad X'`).
Ejemplos de la wiki: `agents_wiki/front/dialogo/examples/dialogo-mensaje*.ts`.

## Criterios de aceptación

- El servicio abre un `MatDialog` con `width` 1280 px (por defecto), `maxWidth` en `vw`, `ariaLabel` = `configuracion.titulo` y `closeOnNavigation: false`; devuelve el `MatDialogRef`.
- Cambiar la señal `entidad` cambia la ficha sin cerrar; con `null` no pinta la ficha y no lanza.
- La × del marco, Esc y el fondo cierran (comportamiento de Material).

## Tests esperados

(Los escribe el paso de tests.) `dialogo-entidad.spec.ts` (con `SpecService` falso y `Especificacion` mínimo, `provideRouter([])`, falsos de `RevisionService`/`PosicionesService` si la ficha los necesita): se crea con datos; pinta la ficha de la entidad; con la señal en `null` no pinta nada; al cambiar la señal cambia el nombre. `dialogo-entidad-service.spec.ts`: `open` devuelve un ref; el `MatDialog` recibe el `ariaLabel` y `closeOnNavigation: false`
(espía de `MatDialog.open` o inspección de `ref.componentInstance`/`ref.id`).

## Fuera de alcance de la tarea

Abrirlo desde la URL (tarea 11); cambios en `mlt-ficha-entidad` (el input `diagrama` ya existe).
