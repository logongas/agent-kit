---
description: Tarea 14 de la Fase 1 - mlt-boton-flotante (botón circular con icono, fijo o en línea, el botón del agente) y mlt-campo-edicion (campo de texto o área con etiqueta y Ctrl+Enter).
---

# 14 · `mlt-boton-flotante` y `mlt-campo-edicion`

## Objetivo

El botón circular que el robot 🤖 (Fase 4) usará para «decirle cosas al agente», y el campo de texto que usarán `pendiente-item`
(Fase 2) y el diálogo de petición (Fase 4). Genéricos: no saben nada del agente ni de la spec.

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`: `boton-flotante/` y `campo-edicion/`, con `.ts`, `.html` y `.spec.ts`. Sin `.scss`.

## Contrato

**`mlt-boton-flotante`** (`BotonFlotante`):

- Inputs: `etiqueta = input.required<string>()` (`aria-label` y tooltip), `icono = input<string>()` (nombre de Material Symbols; si no
  hay, el contenido proyectado, p. ej. el emoji 🤖), `posicion = input<'en-linea' | 'fija'>('en-linea')` (`fija` = esquina
  inferior derecha de la ventana), `tamano = input<'normal' | 'pequeno'>('normal')`, `activo = input(false)`,
  `deshabilitado = input(false)`, `ask = input<string>()`.
- Plantilla: `<button type="button" class="c-boton-flotante" …>` con `<mat-icon>` o `<ng-content />`. Sin `output`: el `click` nativo
  llega al host. Clases `c-boton-flotante--fija`, `--pequeno`, `--activo`.
- Es una pieza propia (no `matFab`) para poder usarse con el sistema de botones del front (ADR-04); la posición `fija` solo
  se declara con una clase (la estructura mínima `position: fixed` va en la Fase 5 junto al resto del estilo).

**`mlt-campo-edicion`** (`CampoEdicion`) — por dentro `mat-form-field` + `matInput`:

- Inputs: `etiqueta = input.required<string>()`, `tipo = input<'texto' | 'area'>('texto')`, `filas = input(3)`,
  `marcador = input<string>()` (placeholder), `deshabilitado = input(false)`, `ask = input<string>()`.
- `valor = model('')`.
- Output `enviar = output<void>()` con **Ctrl+Enter / Cmd+Enter** (solo en `area`).
- No incluye la variante de contraseña que menciona la wiki: no hace falta todavía.

## Referencia del prototipo

- Botón: `.hs-ask-btn` y `.hs-ask-fab` en `hs-core.css` (~139-143, botón circular y FAB); `installAsk` en `hs-core.js` (~1060-1130)
  es el **robot** (Fase 4): no se porta aquí, solo el botón.
- Campo: `.todo textarea` (`A-explorador.html`, vista Pendiente, ~983: Ctrl+Enter envía) y `.hs-ask-dlg textarea` (`hs-core.js`
  ~1069-1071).

## Criterios de aceptación

- `mlt-boton-flotante` con `icono` pinta `mat-icon`; sin él, proyecta el contenido; `aria-label` = `etiqueta`; `deshabilitado` desactiva
  el botón.
- `mlt-campo-edicion` con `tipo='area'` pinta `textarea` con `filas`; `valor` es un `model` (escribir actualiza el signal);
  Ctrl+Enter emite `enviar`; con `tipo='texto'` no.
- Solo imports de Angular, Material (`MatFormField`, `MatInput`, `MatIcon`) y `FormsModule` si hace falta para el `model`.

## Tests esperados

- «Se crea» de los dos (`setInput`).
- Botón: icono frente a contenido proyectado, `aria-label`, deshabilitado. Campo: `area` frente a `texto`, `valor` en los dos sentidos,
  Ctrl+Enter (`KeyboardEvent` con `ctrlKey`).

## Fuera de alcance de la tarea

El robot (hover, contexto por `data-ask`, `core/peticion`), el diálogo de petición y el estilo.
