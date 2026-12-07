---
description: Tarea 07 de la Fase 4 - features/pantalla/dialogos/dialogo-pantalla con DialogoPantalla (la ficha de una pantalla en grande, 1280 px) y DialogoPantallaService.open que recibe la pantalla como señal para cambiar de contenido sin cerrarse.
---

# 07 · `dialogo-pantalla` y su servicio

## Objetivo

La ficha de una pantalla abierta desde un diagrama (`pantallaDetalle`, `A-explorador.html` 6036-6078). El contenido ya existe: `mlt-ficha-pantalla` (Fase 2, con `mlt-dos-paneles`: datos + boceto + pendiente a la izquierda, «Qué puedes hacer aquí» y «Cómo se comporta» a la derecha).
Esta tarea solo pone el marco y el servicio. La barra del marco dice **«Pantalla»** (decidido).

## Ficheros a crear

- `front/src/app/features/pantalla/dialogos/dialogo-pantalla/dialogo-pantalla.ts`, `.html`, `dialogo-pantalla-service.ts` y los `.spec.ts`.

## Contrato

```ts
// dialogo-pantalla-service.ts
@Injectable({ providedIn: 'root' })
export class DialogoPantallaService {
  /** Abre la ficha de una pantalla; si `pantalla()` pasa a otra el contenido cambia sin cerrar, y con `null` se vacía mientras se cierra. */
  open(configuracion: ConfiguracionDialogo, pantalla: Signal<Pantalla | null>): MatDialogRef<DialogoPantalla>;
  // MatDialog.open(DialogoPantalla, { data: { titulo: configuracion.titulo, pantalla }, width: configuracion.width ?? '1280px', maxWidth: configuracion.maxWidth ?? '96vw',
  //   maxHeight: '92vh', ariaLabel: configuracion.titulo, autoFocus: 'dialog', closeOnNavigation: false })
}

// dialogo-pantalla.ts (sin selector; clase DialogoPantalla; imports Dialogo, FichaPantalla)
export interface DatosDialogoPantalla { titulo: string; pantalla: Signal<Pantalla | null>; }
```

```html
<mlt-dialogo [titulo]="datos.titulo">
  @if (datos.pantalla(); as p) {
    <mlt-ficha-pantalla [pantalla]="p" />
  }
</mlt-dialogo>
```

`Pantalla` es el tipo de `core/spec/modelo.ts` (el que recibe `mlt-ficha-pantalla`). La ficha lleva su `data-ask` (`pantalla P-nn · Nombre`) en el host. Sus chips de Datos van a `/entidades/<n>` (salen del diagrama: la página se destruye y cierra el diálogo, tarea 03).

## Referencia del prototipo

`A-explorador.html` 5340-5362 (cierre), 1394-1413 (`.scr-dlg`), 6036-6078 (`pantallaDetalle`), 6123 (`dataset.ask = 'pantalla P-nn · Nombre'`).
Ejemplos de la wiki: `agents_wiki/front/dialogo/examples/dialogo-mensaje*.ts`.

## Criterios de aceptación

- Igual que la tarea 06 con `pantalla`: 1280 px, `maxWidth` en `vw`, `closeOnNavigation: false`, devuelve el `MatDialogRef`, cambiar la señal cambia la ficha, `null` no pinta ni lanza.
- Una pantalla con diálogo (`dialogo:`) o `sistema` o sin filas se pinta igual que en `mlt-ficha-pantalla` (no se hace nada especial aquí).

## Tests esperados

(Los escribe el paso de tests.) `dialogo-pantalla.spec.ts` (`SpecService` falso, `Especificacion` mínimo con una pantalla, `provideRouter([])`, falsos de `RevisionService`/`PendienteService` si la ficha los usa): se crea; pinta la ficha; `null` no pinta; cambio de señal. `dialogo-pantalla-service.spec.ts`: igual que el de entidad.

## Fuera de alcance de la tarea

Abrirlo desde la URL (tarea 12); cambios en `mlt-ficha-pantalla`.
