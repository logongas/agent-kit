---
description: Cómo se hace un diálogo (componente de contenido dentro de mlt-dialogo y un servicio con open()), el marco mlt-dialogo, el diálogo de una ficha y ejemplos de mensaje y confirmación
---

# Diálogos

- [TEMA.md](TEMA.md) — Qué es un diálogo, sus dos piezas, cómo se crea, cómo se abre y el diálogo de una ficha.
- [templates/dialogo.ts](templates/dialogo.ts) — El componente `mlt-dialogo` y la interfaz `ConfiguracionDialogo`.
- [templates/dialogo.html](templates/dialogo.html) — La plantilla del marco: cabecera con título y botón de cerrar (salvo con `sinCabecera`) y el contenido.
- [templates/dialogo.scss](templates/dialogo.scss) — El CSS del marco, con sus tokens de diseño.
- [templates/_dialog.scss](templates/_dialog.scss) — `mat.dialog-overrides` para el contenedor de Material.
- [examples/dialogo-mensaje.ts](examples/dialogo-mensaje.ts) — Componente de un diálogo que solo enseña un texto.
- [examples/dialogo-mensaje.html](examples/dialogo-mensaje.html) — Su plantilla.
- [examples/dialogo-mensaje-service.ts](examples/dialogo-mensaje-service.ts) — Su servicio: devuelve el `MatDialogRef`.
- [examples/dialogo-confirmar.ts](examples/dialogo-confirmar.ts) — Componente de un diálogo que pregunta antes de una acción sin vuelta atrás.
- [examples/dialogo-confirmar.html](examples/dialogo-confirmar.html) — Su plantilla, con Cancelar y Aceptar.
- [examples/dialogo-confirmar-service.ts](examples/dialogo-confirmar-service.ts) — Su servicio: devuelve `Promise<boolean>`.
- [examples/uso.ts](examples/uso.ts) — Cómo se abren los dos desde una página.

Un diálogo es una ventana modal: se abre encima de la página y hasta que se cierra no se puede
tocar lo de debajo. Lo hace `MatDialog`, de Angular Material: pone el fondo oscuro, atrapa el foco,
cierra con Escape y se ocupa de la accesibilidad. Lo nuestro es solo el marco común y un servicio
por diálogo.

## El marco: mlt-dialogo

Se crea **una sola vez** y se copia tal cual, sin modificarlo:

- `templates/dialogo.ts`, `dialogo.html` y `dialogo.scss` en
  `/human-markdown/lib/front/src/app/shared/ui/componentes/dialogo/`.
- `templates/_dialog.scss` en `/human-markdown/lib/front/src/styles/s02_vendor/material/` (y su `@forward` en el
  `_index.scss` de `s02_vendor`).

Tiene dos funciones:

- Darle la **forma de ventana** a cualquier diálogo: cabecera con el título, botón × de cerrar y
  zona de contenido. Así todos los diálogos se ven igual. Con `sinCabecera` no pinta la cabecera
  (ni título ni ×), y el contenido tiene que poner su propia forma de cerrar.
- Definir `ConfiguracionDialogo` (`titulo`, `width?`, `maxWidth?`), que todos los servicios de
  diálogo reciben como primer argumento de su `open()`.

`_dialog.scss` personaliza solo el contenedor de Material (esquinas, color, sombra y su ancho
máximo, que se quita para que mande el `maxWidth` del `open()`); la cabecera y el contenido los pinta
`mlt-dialogo` con su propio CSS.

## Crear un diálogo nuevo

Un diálogo son **dos piezas** en la misma carpeta, `dialogo-<nombre>/`, dentro de
`features/<funcionalidad>/dialogos/` si es de una funcionalidad o de `shared/ui/dialogos/` si es
genérico (ver [Arquitectura](../arquitectura.md)):

- **El componente de contenido** (`dialogo-<nombre>.ts`, `.html` y, si hace falta, `.scss`): un
  componente sin selector. Su HTML va entero dentro de `<mlt-dialogo [titulo]="data.titulo">` y
  recibe los datos con `inject(MAT_DIALOG_DATA)`, tipados con una interfaz `DatosDialogo<Nombre>`.
- **El servicio** (`dialogo-<nombre>-service.ts`): `@Injectable({ providedIn: 'root' })` con un
  único método `open()`:
  - Su primer argumento es siempre la `ConfiguracionDialogo`; detrás van los argumentos propios
    del diálogo.
  - Abre el componente con `MatDialog.open`, con `width: configuracion.width ?? '480px'`,
    `maxWidth: configuracion.maxWidth ?? '90vw'`, `ariaLabel: configuracion.titulo` y
    `autoFocus: 'dialog'`.
  - `maxWidth` va siempre en `vw`, nunca en `%`.
  - Si el diálogo solo informa, devuelve el `MatDialogRef`. Si devuelve una respuesta, devuelve una
    `Promise` con ella, sacada de `afterClosed()` con `firstValueFrom`.
  - Si pregunta antes de una acción, lleva `role: 'alertdialog'`.

## Abrir un diálogo

La página (o cualquier componente) inyecta **el servicio del diálogo, nunca `MatDialog`** (ADR-03
de [../ADR.md](../ADR.md)), y llama a su `open()`:

```ts
private readonly dialogoConfirmarService = inject(DialogoConfirmarService);

async borrar(): Promise<void> {
  if (await this.dialogoConfirmarService.open({ titulo: 'Borrar' }, 'No se podrá recuperar.')) {
    // Aceptar
  }
}
```

Los botones de dentro del diálogo lo cierran con `[mat-dialog-close]="valor"`; ese valor es el que
llega a `afterClosed()`. La ×, Escape y el fondo lo cierran sin valor.

## El diálogo de una ficha

`dialogo-entidad` y `dialogo-pantalla` (en los `dialogos/` de su funcionalidad) enseñan en grande la
ficha que se abre desde un diagrama. La ficha ya trae su título, así que el marco va sin cabecera y
la × se proyecta en la de la ficha, que se queda fija mientras se desplaza lo de debajo (ADR-16 de
[../ADR.md](../ADR.md)):

```html
<mlt-dialogo [titulo]="datos.titulo" sinCabecera>
  @if (datos.entidad(); as e) {
    <mlt-entidad [artefacto]="e" [diagrama]="datos.diagrama()">
      <button acciones-cabecera matIconButton type="button" mat-dialog-close aria-label="Cerrar">
        <mat-icon>close</mat-icon>
      </button>
    </mlt-entidad>
  }
</mlt-dialogo>
```

- Su `.scss` quita el `padding` y la separación de `mlt-dialogo` y el borde, el radio y la sombra de
  la ficha, para que haya un solo marco, y pone `--ficha-entidad-cuerpo-overflow: auto` (o el de
  pantalla). Cómo se parte la ficha, en [Artefactos](../artefacto.md).
- Su `open()` usa `width` `1280px`, `maxWidth` `96vw` y `maxHeight` `92vh`, que es lo que hace que
  el cuerpo se desplace. El `ariaLabel` sigue siendo el título, aunque no se pinte.
- Lleva `closeOnNavigation: false`: quien decide cuándo se cierra es la URL (ADR-08 de
  [../ADR.md](../ADR.md)).

