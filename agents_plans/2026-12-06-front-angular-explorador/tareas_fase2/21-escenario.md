---
description: Tarea 21 de la Fase 2 - features/caso-uso/componentes/escenario (mlt-escenario), un escenario de un caso de uso con su tipo, qué regla prueba, partida, pasos y qué se espera.
---

# 21 · `mlt-escenario`

## Objetivo

Port de `escenarioEl(e)` y `stepLinks(p)`: un escenario (el caso de uso con datos concretos).

## Ficheros a crear

- `front/src/app/features/caso-uso/componentes/escenario/escenario.{ts,html,spec.ts}`

## Contrato

```ts
readonly escenario = input.required<Escenario>();      // de core/spec/modelo.ts
```

Raíz con `[attr.id]="escenario().id"` (ancla del `flash`) y `[attr.data-ask]` `«escenario <id> · <nombre>»`. Se pinta con `mlt-tarjeta [borde]="'izquierdo'" [tono]`,
con el tono según `tipoEsc`: `feliz` → `exito`, `error` → `peligro`, `alternativa` → `neutro`, `pantalla` → `acento`.

- Cabecera: `mlt-revision-check [clave]="id"`, `mlt-ref [id]`, el nombre en negrita y la etiqueta del tipo (`ESC_TIPOS`: feliz «Camino feliz», error «Error», alternativa
  «Alternativa», pantalla «Lo que se ve») en un `mlt-etiqueta-seccion`/`mlt-chip` del mismo tono.
- «Prueba» (solo si `prueba.length`): un `mlt-ref` por cada id.
- «Partida» (solo si hay): `mlt-texto-enlazado`.
- «Pasos»: `ol` con, por cada paso, `mlt-texto-enlazado` del texto + **enlaces del paso** (`stepLinks`): si el paso tiene `accion`, un `mlt-operacion-enlace [entidad] [nombre]`;
  si tiene `screen` y el texto **no** lo contiene, « → » + `mlt-ref [id]="screen"`.
- «Se espera»: `ul` con lo mismo para cada elemento de `espera`.
- Las etiquetas de sección («Prueba», «Partida», «Pasos», «Se espera») son `mlt-etiqueta-seccion`.

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `escenarioEl`, `stepLinks`, `ESC_TIPOS` (≈ líneas 659-675); CSS `.esc`, `.esc-h`, `.esc-t`, `.esc-prueba`, `.t-feliz|error|alternativa|pantalla`.
Capturas `A-explorador_casos-ESC-22.png`, `A-explorador_casos-CU-04-escenarios.png`.

## Criterios de aceptación

- Un tono por tipo de escenario; el check usa la clave `ESC-nn`; el id y el `data-ask` están en el raíz.
- Los pasos con operación enlazan con `mlt-operacion-enlace` y los que señalan pantalla (no citada en el texto) con `mlt-ref`.

## Tests esperados

(Los escribe el paso de tests; `RevisionService` falso; `provideRouter([])`.) Se crea; un escenario por tipo (tono); «Prueba» y «Partida» solo si existen; paso con operación y con
pantalla; `espera` con lista; `data-ask` e `id`.

## Fuera de alcance de la tarea

El panel con pestañas (27); estilos.
