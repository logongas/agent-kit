---
description: Tarea 08 de la Fase 2 - features/caso-uso/componentes/caso-arbol/arbol.ts, la parte pura del árbol del caso de uso (construir el árbol de pantallas y notas, a qué componente del boceto señala cada paso, la pestaña de cada paso y la geometría de las flechas rojas), con tests.
---

# 08 · Árbol del caso de uso: parte pura (`arbol.ts`)

## Objetivo

Separar de `casoArbol()`/`layoutCutNode()` del prototipo todo lo que **no** necesita DOM, para poder probarlo: construir el árbol de
nodos «pantalla + pestaña» con sus notas y ramas, decidir a qué elementos del boceto señala cada nota y calcular la flecha roja entre
una nota y lo que señala. El componente (medir, pintar, `ResizeObserver`) es la tarea 25.

## Ficheros a crear

- `front/src/app/features/caso-uso/componentes/caso-arbol/arbol.ts`
- `front/src/app/features/caso-uso/componentes/caso-arbol/arbol.spec.ts` (lo escribe el paso de tests)

No lleva Angular; solo importa de `core/spec/modelo` y `core/spec/referencias` (`normalizar`).

## Contrato

```ts
export interface NotaArbol { paso: Paso; alternativa: boolean; entera: boolean /* señala el marco entero */; destino: string | null; }
export interface RamaArbol { paso: Paso | null; alternativa: boolean; nodo: NodoArbol; }
export interface NodoArbol { pantalla: string; pestana: string | null /* null = la primera */; notas: NotaArbol[]; ramas: RamaArbol[]; }

export const esAccionDeUsuario = (texto: string): boolean;
//  /\b(pulsa|toca|selecciona|elige|escribe|rellena|marca|introduce|pestaña)\b/i  (USER_ACT del prototipo)
export function pestanaDelPaso(m: Especificacion, pantalla: string, paso: Paso): string | null;
//  de las pestañas de la pantalla, las que aparecen como palabra (normalizada) en el texto del paso; su nombre solo si es exactamente UNA
export function construirArbol(m: Especificacion, caso: CasoUso): NodoArbol;
export const bifurca = (nodo: NodoArbol): boolean;   // ramas.length > 1

/** Un componente del boceto con su id `"<fila>.<columna>.<índice>"`. */
export interface ComponenteWf { id: string; tipo: string; textos: string[]; destino?: string; }
export function componentesDeBoceto(filas: Filas): ComponenteWf[];          // recorre filas → columnas → índice (desde 0)
export interface Objetivo { id: string; item?: number /* data-wf-item en pestanas/menu */; }
export function objetivosDelPaso(texto: string, componentes: ComponenteWf[], destino: string | null): Objetivo[];

export interface Rect { l: number; r: number; t: number; b: number; }
export interface Flecha { x0: number; y0: number; x1: number; y1: number; }
export function unirRects(rs: Rect[]): Rect;
export function calcularFlecha(nota: Rect, objetivos: Rect[], lado: 'izquierda' | 'derecha'): Flecha | null;  // null sin objetivos
```

### Algoritmo de `construirArbol` (port de `casoArbol`)

- `nodo(pantalla, pestana=null) = { pantalla, pestana, notas: [], ramas: [] }`. `raiz = nodo(m.pantallaDelPaso(caso, 0))` (o
  `caso.pantallas[0]` si no hay pasos). `cur = raiz`. `pasoEn: Record<número, NodoArbol>`.
- Por cada paso `i`: `at = m.pantallaDelPaso(caso, i)`. Si `at !== cur.pantalla`: nuevo nodo `nx`, `cur.ramas.push({paso: null, alternativa: false, nodo: nx})`,
  `cur = nx`. `pasoEn[parseInt(p.n)] = cur`.
  - Si **no** `esAccionDeUsuario(p.text)`: `cur.notas.push({paso: p, alternativa: false, entera: true, destino: null})` y siguiente paso.
  - Si es acción: `despues` = pantalla del paso siguiente (`m.pantallaDelPaso(caso, i+1)`), o, si es el último, `p.screen ?? at`.
    `cur.notas.push({paso: p, alternativa: false, entera: false, destino: despues})`.
    - Si `despues !== cur.pantalla`: nuevo nodo, `cur.ramas.push({paso: p, alternativa: false, nodo: nx})`, `cur = nx`, siguiente paso.
    - Si no, `tab = pestanaDelPaso(m, cur.pantalla, p)`; si hay `tab` y es distinta de la actual (`cur.pestana ?? primera pestaña`): nodo de la
      misma pantalla con `pestana` (`null` si es la primera), `cur.ramas.push({paso: p, ..., nodo: nx})`, `cur = nx`.
- Alternativas: por cada `a` de `caso.alternativas`: `desde = pasoEn[parseInt(a.n)] ?? raiz`, `a_ = a.screen ?? desde.pantalla`;
  `desde.notas.push({paso: a, alternativa: true, entera: false, destino: a_})`; si `a_ !== desde.pantalla`,
  `desde.ramas.unshift({paso: a, alternativa: true, nodo: nodo(a_)})` (las alternativas van primero = a la izquierda). Si es la misma
  pantalla solo hay nota, sin rama.
- La primera pestaña de una pantalla es `m.pantalla(id)?.pestanas[0]?.nombre`.

### `objetivosDelPaso` (port de `hotTargets`)

Con `norm = normalizar(texto)` y solo los tipos «calientes» (`boton, enlace, campo, area, selector, check, tabla, lista, tarjeta, pestanas, menu`):

- `pestanas` y `menu`: cada texto `t[i]` normalizado que aparezca como **palabra** en el paso es un objetivo `{id, item: i}`.
- Resto: etiqueta = `normalizar(textos[0])`; si no hay, se ignora; para `campo`, `area`, `selector`, `check` solo cuenta su **primera palabra**.
  Es objetivo `{id}` si la palabra tiene ≥ 3 caracteres y aparece como palabra en el paso.
- «Aparece como palabra» = `w.length > 1` y regex con límites `(^|[^a-z0-9])w([^a-z0-9]|$)` (escapar `w`).
- Si no hay ninguno y `destino` no es nulo: el primer componente con `componente.destino === destino` (`{id}`). Si tampoco, `[]`.

### `calcularFlecha` (port de `layoutCutNode`)

Con `u = unirRects(objetivos)`, `cy = (u.t + u.b) / 2`; `y0 = clamp(cy, nota.t + 12, nota.b - 12)`; `x0 = lado === 'izquierda' ? nota.r : nota.l`;
`x1 = lado === 'izquierda' ? u.l - 3 : u.r + 3`; devuelve `{x0, y0, x1, y1: cy}`. El componente pintará `M x0,y0 L x1,y1` y un círculo en `(x0,y0)`.

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `USER_ACT`, `normTxt`, `hasWord`, `HOT_TYPES`, `hotTargets`, `pestanaDelPaso`, `casoArbol`,
`layoutCutNode` (≈ líneas 510-660). Capturas `A-explorador_casos-CU-04.png`, `A-explorador_casos-CU-03.png`.

## Criterios de aceptación

- Funciones puras sin Angular ni DOM; `construirArbol` no muta el modelo.
- `componentesDeBoceto` da los mismos ids que pondrá `mlt-wireframe` (`"f.c.k"`, tarea 07).

## Tests esperados

(Los escribe el paso de tests; con un `Especificacion` mínimo construido en el test.)
- `esAccionDeUsuario` y `pestanaDelPaso` (una sola pestaña nombrada → su nombre; dos o ninguna → `null`).
- `construirArbol`: caso lineal en una pantalla (1 nodo, notas); caso que cambia de pantalla (rama con paso); paso que no es acción →
  nota `entera`; alternativa a otra pantalla (rama antes que las normales) y a la misma (solo nota); cambio de pestaña dentro de la
  pantalla; `bifurca`.
- `objetivosDelPaso`: campo por primera palabra, pestaña por texto con `item`, `destino` como último recurso, palabras de menos de 3
  letras ignoradas, sin objetivos → `[]`.
- `calcularFlecha`: lado izquierdo y derecho, `y0` acotado a la nota, sin objetivos → `null`, unión de dos rectángulos.

## Fuera de alcance de la tarea

El componente, medir rectángulos del DOM, el `<svg>`, `ResizeObserver` y los conectores (tarea 25); `mlt-wireframe` (07).
