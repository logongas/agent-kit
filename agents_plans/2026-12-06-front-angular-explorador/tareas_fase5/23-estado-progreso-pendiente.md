---
description: Tarea 23 de la Fase 5 - features estado, progreso y pendiente - estilo de diagrama-estados (nodos y etiquetas), progreso-grupo (tarjeta con rueda), progreso-total (cifra grande, barra y exportar) y pendiente-item (fila con acciones), con los matButton de texto pasados a outlined.
---

# 23 · Estado, progreso y pendiente

## Objetivo

Los cuatro componentes que cierran las vistas «Estados», «Progreso» y «Pendiente de decidir».

## Ficheros a crear o modificar

Crear (y añadir `styleUrl` al `.ts` de cada uno):

- `front/src/app/features/estado/componentes/diagrama-estados/diagrama-estados.scss`
- `front/src/app/features/progreso/componentes/progreso-grupo/progreso-grupo.scss`
- `front/src/app/features/progreso/componentes/progreso-total/progreso-total.scss`
- `front/src/app/features/pendiente/componentes/pendiente-item/pendiente-item.scss`

**Cambios sobre la Fase 2** (plantillas): en `progreso-total.html` el botón «Exportar» y en `pendiente-item.html` el botón «Corregir»/secundarios pasan de `matButton` (texto) a `matButton="outlined"` (`A:136`, `A:248`: borde fino y
fondo blanco); los de acción principal siguen `matButton="filled"`. Actualizar sus `.spec.ts` solo si comprueban el atributo, sin debilitarlos.

## Contrato

- **`mlt-diagrama-estados`** (`c-diagrama-estados` con `l-flex col g2`; `__etiqueta` (`span` `l-flex col`), `__guarda` (`em`); los estados son `mlt-chip forma=pildora tono=acento` y inicio/fin `mlt-punto tono=oscuro` (con `halo` el final),
  dentro de `mlt-diagrama vertical fitLabels`): es `.st` (`A:225-227`).
  - Un estado (`mlt-chip` pildora): `.st` = fondo `blanco-9`, borde `border-width-medio` en `pizarra-5` (`--c-P` gris), `font-weight-bold`, `padding-4`/`padding-7`: se consigue con el chip `tono` `neutro` + `invertido` **no**:
    redefinir los tokens `--chip-tono-acento-*` desde este `.scss` **solo para los estados** (clase `__estado` en el chip, añadirla a la plantilla): fondo `blanco-9`, borde `pizarra-5`, texto `pizarra-1`. (Alternativa: usar el tono `neutro`
    con `font-weight-bold`: la elige quien implementa y lo anota.)
  - Inicio (`A:226`, 22 px) y fin (`A:227`, 26 px con anillo): `mlt-punto` genérico no sirve exacto; el `span` envolvente de la plantilla lleva su clase (`__inicio`/`__fin`, añadir) con `width`/`height` literales comentados,
    `border-radius: 50%`, fondo `pizarra-1`, el final con `border` `border-width-grueso` `pizarra-1` y un anillo blanco (`box-shadow: 0 0 0 <width-1> <blanco-9> inset`: tokens de diseño comentados).
  - `__etiqueta` (arista: `A:122` `.hs-edge-label`; texto y `__guarda`): `__guarda` en `pizarra-5`, `font-style: italic`, `font-size-1`.
- **`mlt-progreso-grupo`** (`c-progreso-grupo` sobre `mlt-tarjeta [titulo]`; `__tipo` (`<a>` `l-flex`) con `mlt-progreso-rueda`; `mlt-nota` en la ranura `acciones`; `mlt-rejilla estrecho`; `mlt-chip aviso pequeno`): es `.pg-gcard` y `.pg-mini`
  (`A:42-47`): `margin-bottom: margin-7`; `__tipo` (`.pg-mini`): `flex-direction: column` por `l-flex--direction-column` (ya en la plantilla: si no, añadir clases `l-flex`), `align-items: center`, `text-align: center`, `gap: margin-2`,
  `padding-4`, `border-radius-5`, `cursor: pointer`, `font-size-5`, `text-decoration: none`, color heredado; `:hover`: fondo `pizarra-9` y el título `.t` (`font-weight-semibold`) en `principal-4` (`A:47`); `:focus-visible` contorno global.
  El chip de «cambiada(s)» (`A:36` `.pg-cambio`): ya `mlt-chip aviso pequeno`.
- **`mlt-progreso-total`** (`c-progreso-total` con `l-flex wrap ai-c g3`, `__falta`, `__barra` (`mlt-progreso-barra grande`, `grow`), `__exportar` (botón); `mlt-texto destacado`, `mlt-nota`, `mlt-chip aviso`): es `.pg-total` y `.pg-key`
  (`A:37-41`): el **número grande** (`A:38` `b { font-size: 28px }` → `font-size-10`, `font-weight-bold`; el `mlt-texto destacado` de la plantilla: añadirle `class="c-progreso-total__numero"` y estilarla) con `margin-right: margin-7`;
  `__falta` `font-size-5`; `__barra` `flex: 1` (ya por `l-flex__area--grow`); la leyenda de colores (`A:39-41` `.pg-key`: cuadraditos verde/ámbar) **si la plantilla la tiene** (comprobar `progreso-total.html`; si no, no se añade).
  El botón es `matButton="outlined"` (`A:136`).
- **`mlt-pendiente-item`** (`c-pendiente-item` con `l-flex g2`, `__cuerpo` (`l-flex col g1`), `__texto` (`l-flex wrap ai-b g1`), `__acciones` (`l-flex g1`, x2); `mlt-check automatico`, `mlt-ref`, `mlt-nota`, `mlt-texto-enlazado`,
  `mlt-campo-edicion area`, `mlt-mensajes`, tres `matButton`): es `.todo` (`A:244-257`): `padding-6` vertical (14 → 12), borde inferior fino `pizarra-8` (`:last-child` sin borde: con `:host:last-child` **no** funciona porque el host está
  en la lista de la página; dejar el borde en todas), `__texto` `font-size-6` (`A:246` 15 → 16), `line-height-normal`; `__acciones` (`A:247`): `justify-content` al final por `l-flex--justify-content-flex-end` en la plantilla;
  el estado «enviado/decidido» (`A:255-256` `.todo.sent`): el texto de la pregunta en `pizarra-5` y se ocultan las acciones y el campo (**ya lo hace el `@if`**; solo el color con una clase `--enviado` si la plantilla la tiene: si no, añadirla
  `[class.c-pendiente-item--enviado]`). Botones: «Confirmar» y «Enviar» `filled`, «Corregir» `outlined` (`A:249`: `.go` relleno, el otro con borde), `:disabled` `opacity-deshabilitado` (Material ya lo hace).

## Referencia del prototipo

`A:34-47`, `A:225-227`, `A:244-257`. Capturas: `A-explorador_estados-Retencion.png`, `A-explorador_progreso1.png`…`progreso4.png`, `A-explorador_pendiente.png`.

## Criterios de aceptación

- El diagrama de estados dibuja los estados como píldoras con borde, el inicio como punto oscuro y el final como diana; las etiquetas de transición muestran la guarda en cursiva gris.
- El progreso muestra la cifra grande y la barra gruesa arriba y una tarjeta por grupo con sus ruedas clicables en rejilla; el hover resalta la rueda y su nombre.
- Pendiente: cada pregunta es una fila con el check automático, el texto, la caja de respuesta y los botones (el principal relleno indigo, el secundario con borde); una ya enviada se ve atenuada sin botones.
- Sin `px`/hex fuera de tokens de diseño comentados; cada `.scss` < 4 kB.

## Tests esperados

Ninguno nuevo. Los specs de los cuatro componentes (y de `estado-pagina`, `progreso-pagina`, `pendiente-pagina`) siguen en verde; si cambian por las clases nuevas, se actualizan sin debilitarlos.

## Fuera de alcance de la tarea

`mlt-progreso-barra`/`mlt-progreso-rueda` (11); `mlt-diagrama` (13); `mat.button-overrides` (03); la lógica de decisión/envío.
