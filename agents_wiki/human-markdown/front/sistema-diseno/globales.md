---
description: Los modificadores globales g-- (una propiedad con un token de sistema y !important), sus versiones @tablet, @desktop y @fulldesktop, y cómo se generan con bucles
---

# Modificadores globales

Un modificador global (prefijo `g--`) es una clase que se puede poner a cualquier elemento y que
solo cambia **una propiedad** con un token de sistema. Sustituyen al atributo `style`, que es
tedioso y no permite valores responsivos (ADR-05 de [../ADR.md](../ADR.md)):

```html
<button boton class="g--font-size-5 g--padding-4">Aceptar</button>
```

```css
.g--font-size-5 { font-size: var(--mlt-sys-font-size-5) !important; }
.g--padding-4   { padding: var(--mlt-sys-padding-4) !important; }
```

- Llevan siempre `!important`: tienen que ganar al CSS del componente.
- Se usan sin excesos: para ajustar, no para construir componentes a base de clases.
- Van en `s06_global`, un fichero por tipo: `_g-caja.scss`, `_g-color.scss`, `_g-espaciado.scss`,
  `_g-tipografia.scss`.

## Qué clases hay

Todas se generan con bucles sobre las mismas escalas de `s01_utilities/_variables.scss` que los
tokens de sistema, así el número de la clase es el del token:

| Clases | Propiedad |
|--------|-----------|
| `g--font-size-1` a `-11` | `font-size` |
| `g--font-<nombre>` | `font-family` (`sans-serif`, `serif`, `monospace`) |
| `g--margin-N`, `g--margin-horizontal-N`, `g--margin-vertical-N`, `g--margin-top-N`, `-bottom-`, `-left-`, `-right-` (N de 0 a 10) | `margin` |
| Las mismas con `padding` | `padding` |
| `g--color-<color>-N`, `g--background-color-<color>-N`, `g--border-color-<color>-N` | Color de texto, fondo y borde, para los colores y los semánticos |

Ver [examples/_g-espaciado.scss](examples/_g-espaciado.scss).

## Responsivos

Cada clase tiene una versión por breakpoint con el sufijo `@tablet` (≥ 576px), `@desktop`
(≥ 768px) o `@fulldesktop` (≥ 992px), dentro de su media query:

```html
<p class="g--font-size-4 g--font-size-8@fulldesktop">Hola mundo</p>
```

- Se generan con el mapa `$breakpoints` de `_variables.scss`; para añadir un breakpoint basta con
  añadirlo al mapa.
- En SASS la `@` se escapa en el nombre de la clase: `.g--font-size-#{$i}\@#{$nombre}`.
- Van en el mismo fichero que la clase base, **después** de las clases base y también con
  `!important`. Si van antes o sin `!important`, gana siempre la base y no hacen nada.

Es la técnica responsiva **externa y escalonada**: decide quien usa el componente y por tramos de
pantalla, como Tailwind o Bootstrap. Las otras tres (interna fluida con `vw` o `clamp()`, interna
escalonada con media queries en el componente, externa fluida con anchos mínimos y máximos) se usan
cuando el propio componente tiene que decidir.
