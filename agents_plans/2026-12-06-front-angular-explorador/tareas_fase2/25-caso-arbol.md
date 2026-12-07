---
description: Tarea 25 de la Fase 2 - features/caso-uso/componentes/caso-arbol (mlt-caso-arbol), el flujo de un caso de uso como árbol de pantallas con una nota por paso a izquierda o derecha, flechas rojas SVG hacia lo que señala cada nota, ramas grises y alternativas discontinuas.
---

# 25 · `mlt-caso-arbol`

## Objetivo

Port de `casoArbol(c)`, `layoutCutNode()` y el `ResizeObserver`: el dibujo del flujo de un caso de uso. La lógica pura ya está en `arbol.ts` (tarea 08); aquí
va el componente: pintar el árbol con plantillas, medir el DOM y dibujar las flechas.

## Ficheros a crear

- `front/src/app/features/caso-uso/componentes/caso-arbol/caso-arbol.{ts,html,scss,spec.ts}` (el `.scss` es **estructural**: ver abajo)
- `front/src/app/features/caso-uso/componentes/caso-arbol/caso-arbol-nodo.{ts,html,spec.ts}` si hace falta un componente recursivo para el nodo (selector
  `mlt-caso-arbol-nodo`); también vale una `<ng-template>` recursiva con `ngTemplateOutlet`. Usar lo que dé menos código.

## Contrato

```ts
// mlt-caso-arbol (class CasoArbol) — inyecta SpecService
readonly caso = input.required<CasoUso>();
```

`arbol = computed(() => construirArbol(spec.m, caso()))` (tarea 08). Raíz `c-caso-arbol` (con el `<svg>` por nodo, ver abajo).

**Nodo** (`NodoArbol`): bloque `c-caso-arbol__nodo` con tres zonas en una cuadrícula de 3 columnas, y un `<svg class="c-caso-arbol__flechas">` superpuesto:
- Zona central: `mlt-tarjeta-pantalla [pantalla]="m.pantalla(nodo.pantalla)" [pestana]="nodo.pestana" [enlace]="rutaDePantalla(nodo.pantalla)"`.
- Zona izquierda: las notas de **alternativa** si `bifurca(nodo)`; zona derecha: **el resto**, ordenadas por `parseInt(n)` y luego por `String(n)` (la `3a` después de la `3`).
  (Sin bifurcación, todo va a la derecha.)
- Debajo, si `nodo.ramas.length`: por cada rama, una flecha gris (`c-caso-arbol__rama`, `--alternativa` si lo es, con el número del paso en un `mlt-contador [forma]="'circulo'"` solo si `bifurca`)
  y el nodo hijo (recursión).

**Nota** (`NotaArbol`): `[attr.data-ask]` `«paso <n>»` o `«alternativa <n>»`; clases `--alternativa` y `--entera`; contiene: «Alternativa» (`mlt-chip` `aviso` pequeño, solo alt.), el número del
paso (`mlt-contador [tono]="'peligro'" [forma]="'circulo'"`), el texto con `mlt-texto-enlazado`, un `mlt-ref` por cada `paso.rules` y, si `paso.accion` y existe esa operación
(`m.accion(...)`), `mlt-operacion-enlace [entidad] [nombre]`.

**Flechas rojas** (la parte de DOM): tras renderizar (`afterRenderEffect`/`afterNextRender`) y cada vez que cambie el tamaño (un `ResizeObserver` sobre la raíz, con
`requestAnimationFrame`, que **no hace nada si `clientWidth` es 0 o no ha cambiado** — pasa al cambiar de pestaña con el árbol oculto):
1. Para cada nodo con notas, se buscan los rectángulos del DOM (`getBoundingClientRect` relativos al nodo): el de cada nota y los de sus objetivos.
2. Objetivos de una nota: `entera` → el marco de la tarjeta; si no, `objetivosDelPaso(paso.text, componentesDeBoceto(filas de la vista de la pestaña), destino)` (tarea 08) y, por
   cada `Objetivo`, el elemento `[data-wf="<id>"]` dentro de la tarjeta (`[data-wf-item="<item>"]` hijo si trae `item`). Si no se encuentra ninguno, se usa el marco.
3. `calcularFlecha(rectNota, rectsObjetivo, lado)` (tarea 08) da la línea; se guarda en una señal `flechas` por nodo y el `<svg>` la pinta con un `<path d="M x0,y0 L x1,y1">`
   (clase `c-caso-arbol__flecha`, `marker-end` con punta roja) y un `<circle>` en `(x0,y0)`. El `<marker>` lleva un id único por instancia (como `mlt-diagrama`).

**`caso-arbol.scss` (única excepción a «sin `.scss`»)**: solo estructura necesaria para medir y dibujar: la cuadrícula de 3 columnas del nodo (`grid-template-columns` con `auto` al
centro y columnas laterales flexibles), `position: relative` en el nodo, el `<svg>` en `position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible`,
y el contenedor con `overflow-x: auto`. Sin colores, bordes, fuentes ni medidas de diseño (conectores, colores, tipografía: Fase 5).

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `casoArbol`, `layoutCutNode`, `draw`, `note` (≈ líneas 555-660); CSS `.cut`, `.cut-sub`, `.cut-node`, `.cut-side`, `.cut-mid`, `.cut-kids`,
`.cut-br`, `.cut-edge`, `.cut-lbl`, `.cut-arrow`. Capturas `A-explorador_casos-CU-04.png`, `A-explorador_casos-CU-03.png`, `A-explorador_casos-CU-05.png`.

## Criterios de aceptación

- El árbol sale de `construirArbol` (no hay lógica de árbol en el componente); a qué señala una nota sale de `objetivosDelPaso`; la flecha, de `calcularFlecha`.
- Las flechas se recalculan al cambiar el tamaño y se ignora el ancho 0.
- No hay `innerHTML`; las referencias son `mlt-ref` y las operaciones `mlt-operacion-enlace`.
- Con la pestaña seleccionada del `mlt-tarjeta-pantalla` el boceto es el de esa pestaña y los `data-wf` coinciden con `componentesDeBoceto`.

## Tests esperados

(Los escribe el paso de tests; `SpecService` falso con `Especificacion` mínimo; `RevisionService` falso; `provideRouter([])`; en jsdom no hay layout: simular
`getBoundingClientRect` y `ResizeObserver`, o probar solo lo que no los necesita.) Se crea con `setInput('caso', …)`; un nodo por pantalla del caso; las notas de alternativa a la izquierda
solo si bifurca; el orden `3`, `3a`; la nota enseña el número, los refs y el enlace de operación; con `getBoundingClientRect` simulado se dibuja una `<path>` por nota con objetivo; con ancho 0 no hay flechas.

## Fuera de alcance de la tarea

Las pestañas Flujo/Escenarios y la cabecera del caso (27); conectores y todo el aspecto (Fase 5); la lógica pura (08).
