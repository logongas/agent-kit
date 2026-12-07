---
description: Tarea 03 de la Fase 1 - copiar el marco mlt-dialogo desde la plantilla de la wiki a shared/ui/componentes/dialogo, sin modificarlo.
---

# 03 · `mlt-dialogo`

## Objetivo

Tener el marco común de todos los diálogos (cabecera con título y botón de cerrar, y contenido) y la interfaz
`ConfiguracionDialogo` que usarán los servicios de diálogo de la Fase 4. **Se copia tal cual, sin modificar.**

## Ficheros a crear o modificar

Crear (copia literal de `agents_wiki/front/dialogo/templates/`):

- `front/src/app/shared/ui/componentes/dialogo/dialogo.ts` ← `templates/dialogo.ts`
- `front/src/app/shared/ui/componentes/dialogo/dialogo.html` ← `templates/dialogo.html`
- `front/src/app/shared/ui/componentes/dialogo/dialogo.scss` ← `templates/dialogo.scss`
- `front/src/app/shared/ui/componentes/dialogo/dialogo.spec.ts` (paso de tests)

**No tocar** `front/src/styles/s02_vendor/material/_dialog.scss` ni `s02_vendor/_index.scss`: ya existen y ya hacen `@forward`
(`_dialog.scss` coincide con `templates/_dialog.scss`; solo comprobarlo con `diff`).

## Contrato

- Selector `mlt-dialogo`, clase `Dialogo`, `ViewEncapsulation.None`, `host: { class: 'c-dialogo' }`.
- Input `titulo = input.required<string>()`.
- Exporta `interface ConfiguracionDialogo { titulo: string; width?: string; maxWidth?: string }`.
- Usa `MatDialogClose`, `MatIcon` y `MatIconButton` (`matIconButton`) con `<mat-icon>close</mat-icon>`.

## Referencia

`agents_wiki/front/dialogo/TEMA.md` (sección «El marco: mlt-dialogo») y `agents_wiki/front/dialogo/templates/`. El prototipo no
tiene un equivalente directo (`.scr-dlg`, `src/A-explorador.html` 385-392); no se porta nada de él.

## Criterios de aceptación

- Los tres ficheros son idénticos a los de la plantilla (`diff` sin diferencias).
- `ng build` compila con el componente en la carpeta indicada.
- Un `mlt-dialogo` dentro de un `MatDialog` pinta el título y el botón × (que cierra con `mat-dialog-close`).

## Tests esperados

- «Se crea» con `setInput('titulo', 'Título')`; el `<h2>` contiene el título.
- Dentro de un `MatDialog` (abierto con un componente de prueba que usa `<mlt-dialogo titulo="x">contenido</mlt-dialogo>`): el
  contenido se proyecta y el botón de cerrar existe con `aria-label="Cerrar"`. Si abrir un `MatDialog` real en jsdom da
  problemas, vale con el test de «se crea» y el del título, dejando el motivo anotado.

## Fuera de alcance de la tarea

Los servicios y los componentes de contenido de cada diálogo (`dialogo-entidad`, `dialogo-pantalla`, `dialogo-peticion`: Fase 4);
cualquier cambio de estilo (el SCSS de la plantilla ya es el definitivo).
