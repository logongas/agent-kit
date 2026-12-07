---
description: Tarea 07 de la Fase 2 - features/pantalla/componentes/wireframe (mlt-wireframe y mlt-wireframe-componente), el boceto de baja fidelidad de una pantalla con sus 17 tipos de componente, el modo diálogo, sistema y miniatura, y los data-wf que usan las flechas del árbol de casos de uso.
---

# 07 · `mlt-wireframe` (boceto de una pantalla)

## Objetivo

Port de `renderWireframe()` y `renderComponent()` del prototipo: dibuja el boceto gris de una pantalla a partir de su modelo
(`Pantalla.filas`). Lo usan la ficha de pantalla (grande), `mlt-tarjeta-pantalla` (miniatura), el popover de referencias y, a través de
ella, el árbol de casos y el diagrama de pantallas. Es el componente que más desbloquea: por eso está en el grupo A.

## Ficheros a crear

- `front/src/app/features/pantalla/componentes/wireframe/wireframe.{ts,html,spec.ts}`
- `front/src/app/features/pantalla/componentes/wireframe-componente/wireframe-componente.{ts,html,spec.ts}`

Sin `.scss` (la estética `wf-*` es de la Fase 5).

## Contrato

```ts
// mlt-wireframe  (class Wireframe)
readonly pantalla = input.required<Pantalla>();   // de core/spec/modelo.ts. Para una pestaña concreta se pasa un elemento de
                                                   // `vistasDePestanas(scr)` (ya trae `pestana`, `filas` con lo común + la pestaña y `activa` marcada)
readonly mini = input(false);
// mlt-wireframe-componente  (class WireframeComponente) — recibe un `Componente` y pinta uno de los tipos
readonly componente = input.required<Componente>();
readonly id = input.required<string>();           // "<fila>.<columna>.<índice>" → va a [attr.data-wf]
```

**Estructura de `mlt-wireframe`** (clases `c-wireframe`, `c-wireframe--dialogo`, `c-wireframe--sistema`, `c-wireframe--mini`):

1. Cabecera:
   - `pantalla.sistema` → `div.c-wireframe__sistema-titulo` con el texto fijo «⚙ Sistema · no es una pantalla» (sin marco).
   - Sin `sistema` y sin `mini` → `div.c-wireframe__marco`: tres puntos de ventana y `«<id> · <nombre>»` + ` › <pestana>` si hay `pestana`.
   - Con `mini` → sin cabecera.
2. Cuerpo: `pantalla.filas` → fila (`@for`, `track $index`) → columna → componente (`mlt-wireframe-componente`). Con `pantalla.dialogo`:
   `div.c-wireframe__fondo > div.c-wireframe__dialogo` con el texto de `dialogo` como título y el cuerpo dentro. La colocación fila/columna
   usa `l-flex` (no `display:flex` propio).
3. Cada componente lleva `data-wf="<fila>.<columna>.<índice>"` (índices desde 0).

**Tipos de `Componente.tipo`** (`mlt-wireframe-componente`, un `@switch`; `t = textos`):

| tipo | pinta |
|------|-------|
| `titulo`, `texto`, `boton`, `enlace` | un bloque con `t[0]` (por defecto «Título», «», «Botón», «enlace») |
| `nota` | `mlt-texto-enlazado [texto]="t[0]"` |
| `campo`, `area`, `selector` | etiqueta (`t[0]`) y una caja de entrada vacía; modificadores `--area` y `--selector` |
| `dato` | etiqueta `t[0]` y valor `t[1]` en negrita |
| `pestanas` | un `span` por texto; el índice `activa ?? 0` lleva `c-wireframe__pestana--activa`; **cada `span` con `data-wf-item="<i>"`** |
| `menu` | un `span` por texto, **cada uno con `data-wf-item="<i>"`** |
| `tarjeta` | `t[0]` en negrita (mono) y el resto en `span` |
| `tabla` | cabecera con un `span` por `t[i]` y `max(3, alto||3)` filas; cada celda es una barra con ancho `40 + ((fila*17 + col*23) % 50)` % (determinista) |
| `lista` | un `div` por texto; sin textos, 3 vacíos |
| `imagen` | un recuadro con `t[0]` (por defecto «imagen») |
| `check` | una caja y `t[0]` |
| `cola` | un tubo con un sobre por texto en orden inverso (el `t[0]` es el último y lleva `--activo`, con `title`), una flecha, un motor «⚙ se lanza la acción» y, si hay `t[0]`, el pie «Se atiende: …» |
| otro | `«[tipo] textos»` en texto plano |

Para los demás tipos con `alto > 0` poner `[style.min-height.px]="alto * 22"` (calculado en el `.ts`, ningún `px` literal en el `.html`).
Los tipos que son destino de una flecha (`boton`, `enlace`, `campo`, `area`, `selector`, `check`, `tabla`, `lista`, `tarjeta`, `pestanas`,
`menu`) llevan siempre `data-wf` (todos lo llevan). Si el componente tiene `destino`, además `[attr.data-destino]`.

**`data-ask`**: el raíz de `mlt-wireframe` **no** lo pone (lo ponen quienes lo usan: tarjeta-pantalla, ficha, popover).

## Referencia del prototipo

`hs-core.js` (localizar por nombre): `renderComponent(c, opts)` (≈ 559-606), `vistasDePestanas` (≈ 607, ya portada en `modelo.ts`),
`renderWireframe(scr, opts)` (≈ 616-634). `hs-core.css` ≈ 41-114: clases `wf-*`; **sólo** para saber qué elementos hay (los estilos
son de la Fase 5). Capturas: `A-explorador_pantallas-P-04.png`, `A-explorador_pantallas-P-01.png`.

## Criterios de aceptación

- Un `Pantalla` sin filas pinta solo la cabecera; con `dialogo`, el fondo y el diálogo; con `sistema`, el título de sistema sin marco.
- Todos los tipos de la tabla se pintan; un tipo desconocido no rompe.
- Cada componente tiene `data-wf` con el formato `fila.columna.índice` y `pestanas`/`menu` tienen `data-wf-item`.
- `nota` pasa por `mlt-texto-enlazado` (nada de `innerHTML`).

## Tests esperados

(Los escribe el paso de tests; con `provideRouter([])` porque `mlt-texto-enlazado` usa `mlt-chip`.)
- `wireframe.spec.ts`: se crea con `setInput('pantalla', …)`; los `data-wf` de un boceto de 2 filas × 2 columnas; modo `dialogo`, `sistema` y
  `mini`; cabecera con `pestana`.
- `wireframe-componente.spec.ts`: un test por tipo (texto, `activa` en `pestanas`, `data-wf-item`, filas de `tabla`, orden inverso de `cola`,
  tipo desconocido).

## Fuera de alcance de la tarea

Estilos `wf-*`; `onNav`/clic por `destino` (el explorador no lo usa); resaltado `hot`; elegir a qué señala un paso (tarea 08); el
marco con borde.
