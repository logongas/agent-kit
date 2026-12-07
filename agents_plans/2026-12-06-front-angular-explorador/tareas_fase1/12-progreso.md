---
description: Tarea 12 de la Fase 1 - mlt-progreso-barra y mlt-progreso-rueda, genéricos, que comparten el mismo color de rojo a verde según lo hecho (función colorProgreso); salen de la Fase 2.
---

# 12 · `mlt-progreso-barra` y `mlt-progreso-rueda`

**Decisión del usuario:** la barra total usa **el mismo degradado rojo → verde que la rueda** (una sola función compartida), no los tres
tramos verde/naranja/gris del prototipo.

## Objetivo

La barra total y la rueda de progreso de la vista Progreso. No saben de revisiones: reciben números. **Salen de la lista de la
Fase 2** (que los llamaba `rueda-progreso` y «barra total»): la Fase 2 solo hace la parte de dominio (`mlt-progreso-grupo`, «Exportar
spec.json») usando estos.

## Ficheros a crear o modificar

En `front/src/app/shared/ui/componentes/`: `progreso-barra/` y `progreso-rueda/`, con `.ts`, `.html` y `.spec.ts`. Sin `.scss`.
Usan `Tono` de `shared/ui/tono.ts`.

## Contrato

**Compartido** — `front/src/app/shared/ui/progreso-color.ts` (lo crea esta tarea; lo importan la barra y la rueda):

- `colorProgreso(valor, total) → { trazo: string; pista: string }` (pura, exportada y testeada): matiz `h = round(120 · valor / total)`
  (0 si `total` es 0), `trazo = hsl(h 75% 42%)`, `pista = hsl(h 70% 90%)`. Los tres «colores» que se ven (rojo, amarillo, verde) son
  los tercios del recorrido, cada uno con degradado dentro de su tramo. Es un color que sale del dato, no un valor de diseño
  (por eso no es un `Tono`).

**`mlt-progreso-barra`** (`ProgresoBarra`):

- Inputs: `valor = input.required<number>()`, `total = input.required<number>()`, `alto = input<'normal' | 'grande'>('normal')`,
  `titulo = input<string>()`.
- Plantilla: pista (`c-progreso-barra__pista`, color `pista`) con un relleno (`__relleno`) de ancho `[style.width.%]` = `valor/total·100`
  (0 si `total` es 0) y color `trazo`; `role="progressbar"`, `aria-valuemin=0`, `aria-valuemax=total`, `aria-valuenow=valor`.
- BEM `c-progreso-barra`, `__pista`, `__relleno`, `c-progreso-barra--grande`.
- **No hay segmentos ni leyenda** (se pierde la distinción verde/naranja/gris del prototipo; lo «cambiado» se avisa aparte con
  `mlt-aviso`, Fase 2).

**`mlt-progreso-rueda`** (`ProgresoRueda`):

- Inputs: `valor = input.required<number>()` (lo hecho), `total = input.required<number>()`, `tamano = input<'normal' | 'grande'>('normal')`,
  `titulo = input<string>()`. Contenido proyectado opcional en el centro.
- **Centro** (como `pgRing`): lo que **falta** (`total - valor`), o `✓` cuando no falta nada y `total > 0`. No es `valor`.
- **Color** (como `pgRing`): `colorProgreso(valor, total)` de `shared/ui/progreso-color.ts`: `trazo` en el arco y en el número del
  centro, `pista` en el círculo de fondo.
- Arco: circunferencia `2π·40` (viewBox 100) con `stroke-dasharray` proporcional a `valor/total`, girado −90°; no se pinta el arco si
  `valor` es 0; trazo redondeado.
- Lo de «cambiadas» (revisadas pero modificadas después) **no va en la rueda**: en el prototipo es un aviso aparte debajo
  (`pgCambio`: «⚠ 2 cambiadas»), que en la Fase 2 será un `mlt-aviso` en `mlt-progreso-grupo`.
- Implementación: SVG propio (`circle` + `text`). Se puede basar en `mat-progress-spinner` determinado (ADR-01) **solo si** admite color
  dinámico y texto central sin hacks; si no, SVG propio, dejando el motivo en un comentario.
- `role="img"` con `aria-label` («faltan 3 de 12» / «las 12 revisadas»).
- BEM `c-progreso-rueda`, `__pista`, `__arco`, `__centro`.

## Referencia del prototipo

Capturas: `/home/logongas/Documentos/desarrollo/human-spec/prototipos/capturas/A-explorador_progreso2.png` (ruedas en distintos estados:
rojo, naranja, amarillo-verde y verde con `✓`) y `A-explorador_progreso.png` (todas rojas, con el centro = lo que falta).

`src/A-explorador.html` (líneas aproximadas): `pgBar` (~748) y `.pg-bar` (tres tramos por estado de revisión; **no se porta**: la barra usa el degradado de la rueda), `.pg-key` (leyenda, tampoco); `pgRing` (~786)
con el color por `hsl` (matiz = 120·ok/total, centro = `falta` o `✓`), y su uso en `.pg-mini` (~805). `.pg-total` (cifra + barra + botón) es único y lo monta la feature.

## Criterios de aceptación

- El relleno de la barra mide `valor/total` del ancho (0 con `total = 0`, sin `NaN`) y tiene el mismo color que la rueda con los mismos datos.
- `colorProgreso(0, n)` da matiz 0 (rojo), `colorProgreso(n, n)` matiz 120 (verde) y el matiz crece con `valor`; con `total = 0` no hay `NaN`.
- El centro enseña lo que falta, y `✓` cuando está completa; el centro proyectado lo sustituye.
- Solo imports de Angular, `shared/ui/progreso-color.ts` y, si se usa, `MatProgressSpinner`. No depende de otras tareas.

## Tests esperados

- «Se crea» de los dos (`setInput`).
- `progreso-color.spec.ts`: `colorProgreso` con valor 0, un tercio (matiz 40), dos tercios (matiz 80), total (matiz 120) y `total = 0`.
- Barra: ancho del relleno, `aria-valuenow`, `total=0`, color igual al de la rueda. Rueda:  centro = `total - valor`; `✓` completo; centro
  proyectado; arco ausente con `valor = 0`; `aria-label`.

## Fuera de alcance de la tarea

La estética final (Fase 5), `mlt-progreso-grupo`, la barra total con «Exportar» y los cálculos de progreso (`core/revision`).
