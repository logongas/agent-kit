---
description: Tarea 04 de la Fase 4 - shared/common/robot/robot-objetivo.ts con la lógica pura del robot (qué pieza hay bajo el ratón, dónde se pone el botón y cómo se llama la vista) y su spec.
---

# 04 · Lógica pura del robot

## Objetivo

Port de la parte del prototipo que decide **sobre qué pieza** sale el robot y **dónde** (`ASK_SEL`, `ASK_SKIP`, la colocación del `hover`), más el nombre de la vista para el contexto. Se separa del componente (tarea 10)
para probarla sin DOM complejo.

## Ficheros a crear

- `front/src/app/shared/common/robot/robot-objetivo.ts` (TS puro, sin Angular) y su `robot-objetivo.spec.ts`. (El componente `mlt-robot` de la tarea 10 es `robot.ts` en la misma carpeta.)

## Contrato

```ts
import { OPCIONES_MENU, OpcionMenu } from '../menu-lateral/opciones-menu';

/** El atributo que excluye un trozo del DOM del robot (el propio robot y el diálogo de petición). */
export const ATRIBUTO_SIN_ROBOT = 'data-sin-robot';

/**
 * La pieza sobre la que sale el robot: el `[data-ask]` más cercano al `destino` hacia arriba.
 * Devuelve `null` si el `destino` está dentro de `[data-sin-robot]`, dentro de un boceto grande (`.c-wireframe` sin `.c-wireframe--mini`), si no hay `[data-ask]`,
 * o si ninguno tiene tamaño. Un `[data-ask]` sin tamaño (`tieneTamano` falso: host `display: inline` vacío) se salta y se sigue hacia arriba.
 */
export function objetivoDeRobot(destino: EventTarget | null, tieneTamano?: (el: Element) => boolean): HTMLElement | null;
//  tieneTamano por defecto: getBoundingClientRect() con width > 0 y height > 0.

/** Dónde poner el botón pequeño: esquina superior derecha de la pieza, sin salirse de la ventana. */
export function posicionDeRobot(rect: { right: number; top: number }, ventana: { ancho: number; alto: number }): { left: number; top: number };
//  left = min(ancho - 30, max(4, rect.right - 14)); top = min(alto - 30, max(4, rect.top - 10))   (como el prototipo)

/** El título del menú de la vista de una URL (`/diagramas-entidades/Cuentas?entidad=X` → «Diagramas de entidades»); `'Explorador'` si no coincide con ninguna opción. */
export function nombreDeVista(url: string, opciones?: readonly OpcionMenu[]): string;
```

`opciones` por defecto `OPCIONES_MENU`. `nombreDeVista` quita `?query`, `#hash` y el `/` inicial, toma el primer segmento (decodificado) y busca la opción por `id`.

## Referencia del prototipo

`hs-core.js` líneas 995-1000 (`ASK_SEL`, `ASK_SKIP`), 1108-1122 (`mouseover`: salta el boceto no mini y los `.hs-ask-ui`; coloca `hover` con `r.right - 14`, `r.top - 10` y `min/max` con la ventana) y 1027-1033 (`askContext`: el nombre de la vista sale del menú). El boceto: `features/pantalla/componentes/wireframe/wireframe.html` (`c-wireframe`, `c-wireframe--mini`).

## Criterios de aceptación

- `objetivoDeRobot` devuelve el `[data-ask]` más cercano; el del propio `destino` si lo tiene; `null` dentro de `[data-sin-robot]` y dentro de `.c-wireframe` grande; sí dentro de `.c-wireframe--mini`.
- Salta un `[data-ask]` sin tamaño y devuelve el siguiente ancestro con tamaño.
- `posicionDeRobot` clava los valores en los bordes (izquierdo 4, derecho `ancho - 30`, arriba 4, abajo `alto - 30`).
- `nombreDeVista('/pendiente/S-01')` = «Pendiente»; `'/casos/ESC-11'` = «Casos de uso»; una URL vacía o desconocida = «Explorador».

## Tests esperados

(Los escribe el paso de tests.) Con DOM de jsdom montado a mano (`document.body.innerHTML`) y `tieneTamano` inyectado (jsdom devuelve rectángulos vacíos): los casos de arriba; `posicionDeRobot` con las cuatro esquinas; `nombreDeVista` con query, hash, segmento codificado y desconocido.

## Fuera de alcance de la tarea

El componente y los eventos (tarea 10); calcular el contexto (ya lo hace `contextoDe` de `core/peticion/peticion.ts`).
