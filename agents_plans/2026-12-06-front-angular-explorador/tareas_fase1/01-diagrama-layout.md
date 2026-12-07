---
description: Tarea 01 de la Fase 1 - diagrama-layout.ts, la parte pura (sin DOM) del diagrama - capas, posiciones, rutas, puertos, etiquetas, resaltado, zoom y arrastre, con sus tests de Vitest.
---

# 01 · `diagrama-layout.ts` (parte pura del diagrama)

## Objetivo

Port **sin DOM** de `layeredGraph()` (`hs-core.js`): todo el cálculo (capas, posiciones, rutas, puertos, etiquetas, resaltado,
zoom, arrastre) como funciones puras y testeables. Lo usa la tarea 02 (`mlt-diagrama`). Aquí no hay `@Component`.

## Ficheros a crear o modificar

- `front/src/app/shared/ui/componentes/diagrama/diagrama-layout.ts`
- `front/src/app/shared/ui/componentes/diagrama/diagrama-layout.spec.ts` (los escribe el paso de tests; lo que debe cubrir está
  en «Tests esperados»)

No importa de nada de la app (solo TypeScript puro).

## Contrato

Tipos exportados (nombres en español, los de la tarea 02 los importan tal cual):

```ts
export interface Caja { x: number; y: number; w: number; h: number }
export type Medidas = Record<string, { w: number; h: number }>;
export interface AristaDiagrama {
  from: string; to: string;
  label?: string; labelBack?: string;
  both?: boolean; cls?: string;
  ends?: { from?: string; to?: string };   // multiplicidades UML en los extremos
}
export type Lado = 'L' | 'R' | 'T' | 'B';
export type Relacion = 'right' | 'left' | 'below' | 'above';
export interface Ruta { indice: number; arista: AristaDiagrama; kind: 'loop' | 'back' | Relacion; lados?: [Lado, Lado]; pts?: [Punto, Punto] }
export interface Punto { x: number; y: number }
```

Funciones exportadas (firmas orientativas; se pueden ajustar si hace falta, manteniendo el comportamiento y avisando en el
resumen final):

1. `calcularProfundidad(ids, aristas, { roots?, longest? }) → Record<id, number>`: BFS por aristas salientes desde las raíces
   (por defecto, los nodos sin arista entrante que no sea bucle; los no alcanzados valen 0); con `longest`, relajación
   `depth[to] = max(depth[to], depth[from]+1)` para aristas no bucle, repetida `n` veces.
2. `agruparCapas(ids, depth) → string[][]`: respeta el orden de `ids` dentro de cada capa y **tolera capas vacías** (sin
   `-Infinity`).
3. `calcularHuecos(capas, depth, aristas, { colGap, fitLabels, vertical }, medirEtiqueta) → number[]`: `colGap` por capa; con
   `fitLabels`, y solo para aristas entre capas contiguas, `max(colGap, vertical ? alto+40 : ancho+50)` de la etiqueta.
   `medirEtiqueta(arista) → {w, h}` lo da quien llama (en el componente sale del DOM).
4. `colocarCapas(capas, medidas, huecos, { rowGap, pad, vertical }) → Record<id, Caja>`: capa a capa desde `pad`; cada capa
   centrada respecto a la más alta; en vertical se intercambian los ejes.
5. `combinarGuardadas(pos, guardadas) → { pos, custom }`: mezcla solo `{x, y}`; `custom = guardadas tiene alguna clave`.
6. `relacionCajas(a, b) → Relacion`: huecos `gx`, `gy` entre rectángulos; `right`/`left` si `gx > 24 && gx >= gy`; si no, `below`/`above`.
7. `cruzaCaja(pos, x, y1, y2, ignorar) → boolean` y `puedeRutaPorDebajo(arista, a, b, pos, { custom, backBelow }) → boolean`
   (falso si `custom`, si no hay `backBelow` o si `both`; verticales a `cx(a)-12` y `cx(b)+12` sin atravesar otras cajas).
8. `elegirRutas(aristas, pos, { custom, backBelow }) → Ruta[]`: descarta aristas sin caja; `from === to` → `loop`; `left` con
   ruta por debajo → `back`; si no, el tipo de `relacionCajas` con `lados` `right:[R,L] left:[L,R] below:[B,T] above:[T,B]`.
9. `repartirPuertos(rutas, pos) → Ruta[]`: agrupa los enganches por caja y lado, ordena por la coordenada del otro extremo y
   reparte `f = (i+0.5)/n` (uno solo → centro). Lados L/R: `top = y + min(30, h·0.3)`, `span = y + h - 10 - top`. Lados T/B:
   `left = x + 20`, `span = w - 40`.
10. `trazarRuta(ruta, pos, { vertical, backN }) → { d: string, segmentos, maxX?, maxY? }`: cúbicas para `right/left/below/above`
    (`dx = max(40, |Δx|/2)`, `dy = max(30, |Δy|/2)`), bucle (bajo la caja, o por la derecha en vertical) y ruta `back` por
    debajo con esquinas `Q` de radio 14 y `backN` para escalonar rutas paralelas (18 px).
11. `puntoEnRuta(segmentos, distancia) → {x, y, nx, ny}` y `longitudRuta(segmentos)`: muestreo de las curvas (N tramos) que
    sustituye a `getTotalLength`/`getPointAtLength`; devuelve también la normal.
12. `posicionEtiquetas(ruta, trazo, { vertical }) → { etiqueta: Punto, extremos: [Punto, Punto] }`: etiqueta en el punto medio de
    la longitud; multiplicidades a 16 px del inicio y del final, desplazadas 11 px por la normal (−3 px en vertical).
13. `calcularLienzo(pos, extras, pad) → { ancho, alto }`: máximos de `x+w`, `y+h` y de los `maxX`/`maxY` de las rutas, más `pad`.
14. `calcularResaltado(id | null, aristas, { directional }) → { near: Set<string>, aristas: { on, dir: '' | 'fwd' | 'rev' }[] }`:
    - normal: activa las aristas que tocan `id`; `near` = `id` y sus extremos;
    - `directional`: solo activa las que **salen** de `id` (`dir 'fwd'`) o las `both` que **llegan** a `id` (`dir 'rev'`);
      las que solo llegan no se activan.
15. `calcularZoom(ancho, disponible, fit = true) → number`: `max(0.6, disponible/ancho)` solo si `ancho > disponible`; si no, 1.
16. `moverCaja(pos, id, origen, delta, zoom) → { pos, empuje }`: `nx = ox + dx/zoom`, `ny = oy + dy/zoom`; si `nx < 0` o `ny < 0`,
    **desplaza todas las demás cajas** `max(0,-nx)` y `max(0,-ny)` para que nada quede en negativo. No muta la entrada.
17. `normalizarPosiciones(pos) → Record<id, {x, y}>` (redondeadas; sin `w` ni `h`).
18. `direccionAutoScroll(cx, cy, rect, altoVentana) → { hx, vy }` con borde 50 px y paso 14 px (borde horizontal: el
    contenedor; vertical: la ventana).
19. Una función que encadene las anteriores, `calcularDiagrama(entrada) → { pos, rutas con trazo, huecos, ancho, alto, custom }`,
    para que el componente haga una sola llamada.

## Referencia del prototipo

`/home/logongas/Documentos/desarrollo/human-spec/prototipos/src/hs-core.js`, función `layeredGraph` (635-924):

- BFS y `longest`: 646-658. Capas, medidas y huecos: 660-671. Posiciones iniciales: 672-682. Guardadas: 684-691 (`custom`: 699).
- `relation`: 708-713. `crossesBox`/`backRoute`: 715-723. Elección de ruta: 724-732. Puertos repartidos: 734-757.
- Trazado de `d`: 761-791 (bucle vertical 764-768, bucle 769-772, `back` 773-781, horizontal 784-786, vertical 787-790).
- Etiqueta: 801-810. Multiplicidades: 811-822. Tamaño final: 824-828. Resaltado: 831-857. Zoom: 859-862.
- Arrastre: `apply` 876-889, `autoScroll` 891-900, umbral de 4 px en 901-906.

## Criterios de aceptación

- Ninguna función usa `document`, `window`, `localStorage`, `requestAnimationFrame` ni nada del navegador; el fichero se importa
  en un test sin `TestBed`.
- Las funciones no mutan sus entradas (devuelven objetos nuevos).
- `agruparCapas` con una capa vacía no produce `-Infinity` ni `NaN` en ninguna salida posterior.
- Con las mismas entradas que el prototipo (mismos tamaños de caja, `colGap`, `rowGap`, `pad`) las posiciones iniciales coinciden
  con las de `layeredGraph`.

## Tests esperados

`diagrama-layout.spec.ts`, solo lógica pura (sin `TestBed`):

- `calcularProfundidad`: cadena `a→b→c` da 0,1,2; raíz por defecto ignora bucles; no alcanzados valen 0; diamante con `longest`
  coloca el nodo final en la capa más profunda; `roots` explícito.
- `agruparCapas`: orden estable; hueco de capa sin `-Infinity`.
- `calcularHuecos`: sin `fitLabels` = `colGap`; con `fitLabels` crece solo entre capas contiguas.
- `colocarCapas`: horizontal y vertical (ejes intercambiados), capa centrada.
- `combinarGuardadas`: `{}` → `custom` falso; con claves → `custom` verdadero y solo `x`,`y` mezclados.
- `relacionCajas`: umbral 24, `gx >= gy`, `above`/`below`.
- `elegirRutas`: bucle, `back` solo con `backBelow` y sin `custom`/`both`, arista a un nodo inexistente descartada.
- `repartirPuertos`: un enganche en el centro; tres repartidos con `f = (i+0.5)/n` y ordenados por el otro extremo.
- `trazarRuta`/`puntoEnRuta`/`posicionEtiquetas`: `d` empieza por `M`; la longitud de una recta coincide con la distancia; el punto
  medio de una recta es el centro; las multiplicidades quedan a 16 px de los extremos.
- `calcularResaltado`: normal, `directional` (solo salientes; `both` entrante con `dir 'rev'`), `null` sin resaltado.
- `calcularZoom`: 1 si cabe; proporcional; nunca por debajo de 0,6; `fit=false` → 1.
- `moverCaja`: desplazamiento normal, empuje de las demás cajas con `nx<0`/`ny<0`, zoom ≠ 1, no muta.
- `normalizarPosiciones`: redondeo y sin `w`/`h`.
- `direccionAutoScroll`: cerca de cada borde y en el centro.

## Fuera de alcance de la tarea

El componente, su plantilla, el SCSS, `ResizeObserver`, eventos `pointer*`, `localStorage` y el servicio de posiciones.
