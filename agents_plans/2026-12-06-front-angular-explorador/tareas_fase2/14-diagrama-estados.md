---
description: Tarea 14 de la Fase 2 - features/estado/componentes/diagrama-estados (mlt-diagrama-estados), el diagrama de estados de una entidad sobre mlt-diagrama con inicio y fin, etiquetas con referencias y guarda, el campo que guarda el estado y posiciones guardadas.
---

# 14 · `mlt-diagrama-estados`

## Objetivo

Port de la vista `estados` (`RENDER_GRAPH.estados`): el diagrama de estados de una entidad con sus transiciones.

## Ficheros a crear

- `front/src/app/features/estado/componentes/diagrama-estados/diagrama-estados.{ts,html,spec.ts}`
- `front/src/app/features/estado/componentes/diagrama-estados/grafo-estados.ts` (+ `.spec.ts`): función **pura**.

## Contrato

```ts
// mlt-diagrama-estados (class DiagramaEstados) — inyecta SpecService y PosicionesService
readonly entidad = input.required<string>();      // nombre de la entidad (hay un `Estados` en m.estados)
```

- `clave` de posiciones: `'estados/' + entidad`. `mlt-diagrama [posicionesGuardadas]="posiciones.posiciones(clave())"
  (posicionesCambiadas)="posiciones.guardar(clave(), $event)"`.
- Encima del diagrama:
  - si `m.campoDeEstado(entidad)`: `mlt-nota` «Se guarda en el campo » + un `mlt-chip` neutro con `enlace` `rutaDeEntidad(entidad)` y el texto
    `«Entidad.campo»`;
  - si no: `mlt-aviso` «⚠️ <entidad> no tiene un campo enum con estos estados».
- `mlt-diagrama` con `[nodos]`, `[aristas]`, `[vertical]="true"`, `[colGap]="70"`, `[rowGap]="60"`, `[roots]="['__start']"`, `[fitLabels]="true"`,
  `[draggable]="true"`, `ask` `«estados de <entidad>»`.
- Plantilla `#caja` (`let-id`): `__start` → un punto (`mlt-punto [tono]="'oscuro'"`, `data-ask` «estado inicial»); `__end` → un punto con halo
  (`[halo]="true"`, `data-ask` «estado final»); otro → el nombre del estado en una píldora (`data-ask` `«estado <id>»`).
- Plantilla `#etiqueta` (`let-texto`): `mlt-texto-enlazado [texto]` + la guarda en cursiva entre corchetes. **Problema**: `#etiqueta` recibe un solo
  texto (`label`). Resolver así: la arista lleva `label` = `texto` si no hay guarda y `texto + '\n' + guarda` si la hay; la plantilla lo divide en la primera `\n`
  (`texto` enlazado y, en otra línea, la guarda en cursiva entre corchetes); documentar el convenio en un comentario del `.ts`.
- Sin transiciones o entidad inexistente: `mlt-nota` «No hay entidades con estados.».

### `grafo-estados.ts` (puro)

```ts
export const INICIO = '__start'; export const FIN = '__end';
export function nodoDeEstado(x: string, esOrigen: boolean): string;     // '[*]' → '__start' (origen) o '__end' (destino); el resto igual
export function estadosDe(st: Estados): string[];                        // conjunto de from/to sin '[*]'
export function grafoDeEstados(st: Estados): { nodos: { id: string }[]; aristas: AristaDiagrama[] };
//  nodos = conjunto de nodoDeEstado(from, true) y nodoDeEstado(to, false); aristas = {from, to, label: label + (guard ? '\n' + guard : '')}
```

`Estados` y `Transicion` son de `core/spec/modelo.ts`.

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): vista `estados` / `RENDER_GRAPH.estados` (≈ líneas 944-975), `statesOf`, `map`; CSS `.st`, `.dot`, `.end`.
Capturas `A-explorador_estados-Retencion.png`, `A-explorador_estados.png`.

## Criterios de aceptación

- `[*]` origen → `__start` y destino → `__end`; raíz del diagrama = `__start`.
- La etiqueta enlaza las referencias (`mlt-texto-enlazado`) y muestra la guarda cuando la hay.
- Sin `innerHTML`.

## Tests esperados

(Los escribe el paso de tests; `SpecService` y `PosicionesService` falsos; `provideRouter([])`.)
- `grafo-estados.spec.ts`: `nodoDeEstado`, `estadosDe`, `grafoDeEstados` con inicio, fin y guarda.
- `diagrama-estados.spec.ts`: se crea; aviso sin campo de estado y nota con él; cajas `__start`/`__end`/estado; `data-ask`; la clave `estados/X`.

## Fuera de alcance de la tarea

La lista de entidades con estados, la cabecera con check y botón (página, Fase 3); estilos `.st`.
