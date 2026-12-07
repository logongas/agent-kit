---
description: Tarea 08 de la Fase 1 - la feature referencia con mlt-ref (chip de referencia R-01, VAL-04…) y mlt-texto-enlazado (texto con negrita, cursiva y referencias), sin popover.
---

# 08 · Feature `referencia`: `mlt-ref` y `mlt-texto-enlazado`

Depende de la tarea 09 (`mlt-chip`).

## Objetivo

Sustituir `linkify()` del prototipo (que devolvía HTML) por dos componentes: `mlt-texto-enlazado` pinta un texto de la spec
partido en segmentos y `mlt-ref` pinta cada referencia como un chip. **Nada de `innerHTML`.**

## Ficheros a crear o modificar

- `front/src/app/features/referencia/componentes/ref/ref.ts` / `.html` / `.spec.ts`
- `front/src/app/features/referencia/componentes/texto-enlazado/texto-enlazado.ts` / `.html` / `.spec.ts`

Sin `.scss`. No hay `paginas/` ni ruta: `referencia` no es una opción del menú. **No se crea el popover** (es de la Fase 2:
`componentes/ref-popover/` + un servicio que lo carga con `import()` perezoso).

## Contrato

Lo que ya existe en `front/src/app/core/spec/referencias.ts` (no modificarlo): `partirTexto(texto)` → `Segmento[]`,
`Segmento = { tipo: 'texto'; texto; negrita?; cursiva? } | { tipo: 'ref'; id }`, `tipoRef(id)`, `NOMBRES_TIPO`, `TIPOS_REF`.

**`mlt-ref`** (`Ref`):

- Input `id = input.required<string>()` (p. ej. `VAL-04`).
- Plantilla: `<mlt-chip [tono]="tono()" mono pulsable [titulo]="nombreTipo()" [attr.data-ref]="id()" class="c-ref" [class]="'c-ref--' + tipo()"
  (click)="pulsar($event)">{{ id() }}</mlt-chip>`. **Usa `mlt-chip` (tarea 09), no pinta su propio chip**: lo único propio de `ref`
  es el mapa tipo → tono (`RN` → `acento`, `VAL` → `peligro`, el resto → `neutro`) y la clase `c-ref--<TIPO>` (`--R`, `--VAL`…), que
  deja la puerta a diferenciar más tipos en la Fase 5. Con `pulsable`, `mlt-chip` pinta un `<button>`: el teclado (Enter, Espacio)
  funciona sin código extra.
- Output `pulsada = output<{ id: string; elemento: HTMLElement; doble: boolean }>()`: se emite al pulsar; `doble` es `true` si
  `evento.detail === 2` (doble clic = «ir a», clic = popover en la Fase 2). El componente hace `preventDefault` y
  `stopPropagation` del evento para que la fila o la tarjeta que lo contenga no reaccione.
- `protected tipo = computed(() => tipoRef(this.id()))`, `nombreTipo = computed(() => NOMBRES_TIPO[tipo()] ?? tipo())`, `tono = computed(…)` con el mapa de arriba.

**`mlt-texto-enlazado`** (`TextoEnlazado`):

- Input `texto = input<string | null | undefined>()`.
- `segmentos = computed(() => partirTexto(this.texto()))`; plantilla con `@for (s of segmentos(); track $index)` y `@switch
  (s.tipo)`: texto con `<strong>`/`<em>` según `negrita`/`cursiva` o texto plano; `ref` → `<mlt-ref [id]="s.id" />`. Sin
  `innerHTML`.
- BEM `c-texto-enlazado`. Es inline (para que quepa dentro de un párrafo, una celda o una etiqueta de diagrama).
- `(pulsada)` de los `mlt-ref` no se reexpone: en la Fase 2 `mlt-ref` hablará con su servicio.

## Referencia del prototipo

- `linkify()`: `/home/logongas/Documentos/desarrollo/human-spec/prototipos/src/hs-core.js` 33-40 (escape, `**`, `*`, quita
  paréntesis de `(ID)`, convierte referencias en `<a class="ref ref-TIPO" data-ref>`); tipos y regex 14-17.
- CSS del chip: `hs-core.css` (`.ref`, `.ref-*`, hacia las líneas 18-25; colores: gris `#64748b` casi todos, `RN` acento `#4f46e5`, `VAL` alerta `#dc2626`).
- Comportamiento al pulsar: `hs-core.js` 952-983 (`installRefPopover`: clic = popover, doble clic = `onOpen`); ruta de «ir a»:
  `A-explorador.html` 380-383 (la traducción id → URL es de la Fase 3).
- Nombres de tipo: `hs-core.js` 929 (`TYPE_NAMES`), ya en `NOMBRES_TIPO`.

## Criterios de aceptación

- `<mlt-texto-enlazado texto="Se aplica **siempre** y *a veces* VAL-04" />` pinta un `<strong>`, un `<em>` y un `mlt-ref` con
  `VAL-04`. Lo que va entre `**` es negrita aunque parezca una referencia (`**VAL-04**` no crea `mlt-ref`: así lo parte `partirTexto`).
- Un texto sin referencias no crea ningún `mlt-ref`; un `null`/`undefined` no pinta nada.
- `mlt-ref` con `id="VAL-04"` lleva `c-ref--VAL`, `data-ref="VAL-04"`, `title="Validación"`, y por debajo un `mlt-chip` con tono `peligro`; `RN-02` con tono `acento`; `R-01` con `neutro`.
- Un clic emite `pulsada` con `doble:false`; un `click` con `detail: 2` emite `doble:true`.
- No hay `innerHTML`; `features/referencia` solo importa de `core/spec/referencias`, `shared/ui` (`mlt-chip`) y Angular.

## Tests esperados

- «Se crea» de `Ref` (`setInput('id', 'R-01')`) y de `TextoEnlazado` (`setInput('texto', 'x')`).
- `Ref`: clase por tipo para `R`, `VAL`, `RN`, `RUI`; `data-ref`; `pulsada` con clic y doble clic (`new MouseEvent('click', {detail: 2})`);
  Enter también emite.
- `TextoEnlazado`: texto con negrita, cursiva y dos referencias → estructura esperada (`strong`, `em`, 2 `mlt-ref`); `(CU-02)` entre
  paréntesis sale sin paréntesis; texto vacío.

## Fuera de alcance de la tarea

El popover de referencias y su servicio, el helper que traduce un id a ruta, el destacado `flash`, el color de los chips y la
traducción de `mlt-ref` a un enlace de verdad (Fases 2, 3 y 5).
