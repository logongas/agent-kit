---
description: La carpeta front/src/styles, qué va en cada una de sus seis carpetas, styles.scss y cómo se personaliza Angular Material
---

# La carpeta styles/

Todo el SASS global va en `/human-markdown/lib/front/src/styles/` y lo carga `/human-markdown/lib/front/src/styles.scss`. `ng build` lo
compila y lo mete en la página: no hay `styles.css` ni se instala SASS aparte. La
estructura es una adaptación del patrón 7-1 de
[Sass Guidelines](https://sass-guidelin.es/es/#arquitectura).

```
styles/
├─ s01_utilities/
│  ├─ _variables.scss         todas las escalas: colores, fuentes, tamaños, espacios, sombras, breakpoints
│  ├─ _functions.scss
│  ├─ _mixins.scss
│  └─ _index.scss
├─ s02_vendor/
│  ├─ material/
│  │  ├─ _sistema.scss        el mapa $sistema-material: los --mat-sys-* con nuestros tokens
│  │  ├─ _card.scss           mat.card-overrides
│  │  ├─ _dialog.scss         mat.dialog-overrides
│  │  └─ ...                  uno por componente de Material que se use
│  └─ _index.scss
├─ s03_base/
│  ├─ _system-tokens.scss     el :root con los --mlt-sys-*, generados con bucles desde _variables.scss
│  ├─ _reset.scss
│  ├─ _typography.scss
│  └─ _index.scss
├─ s04_components/            casi vacía: solo bloques c- que son solo CSS (_c-requisito-fila.scss)
│  └─ _index.scss
├─ s05_layouts/               _l-flex.scss, _l-rejilla.scss, _l-centrado.scss...
│  └─ _index.scss
└─ s06_global/                _g-caja.scss, _g-color.scss, _g-espaciado.scss, _g-tipografia.scss
   └─ _index.scss
```

- Las carpetas llevan una `s` y un número. El número fija el orden del CSS final; la `s` hace falta
  porque SASS usa el nombre de la carpeta como espacio de nombres en `@use`, y un nombre que empieza
  por número no es válido.
- Las seis carpetas existen siempre, aunque alguna solo tenga su `_index.scss` vacío.
- Cada `_index.scss` hace `@forward` de los ficheros de su carpeta.
- Todos los ficheros empiezan por `_` (parciales): no generan CSS propio.

## Qué va en cada carpeta

| Carpeta | Qué contiene |
|---------|--------------|
| `s01_utilities` | Herramientas de SASS: variables, funciones y mixins. No genera CSS. `_variables.scss` tiene las listas y mapas `$colores`, `$colores-semanticos`, `$fuentes`, `$font-sizes`, `$margins`, `$paddings`, `$border-radius`, `$widths`, `$breakpoints`... |
| `s02_vendor` | Librerías de terceros, cada una en su subcarpeta. Con Material, `material/` es **la carpeta que decide el aspecto de la app** |
| `s03_base` | `_system-tokens.scss` (los `--mlt-sys-*`), el reset y la tipografía |
| `s04_components` | Un fichero por bloque `c-` que **no** es un componente de Angular. Casi vacía: lo que tiene HTML es un componente de Angular y su CSS va en su propio `.scss`. Aquí va lo que ese `.scss` no alcanza porque lo pinta otro componente, como una clase de las filas de `mlt-tabla` |
| `s05_layouts` | Un fichero por bloque `l-` que no es de Angular (ver [layout.md](layout.md)) |
| `s06_global` | Un fichero por tipo de modificador global `g--`, con sus versiones responsivas al final (ver [globales.md](globales.md)) |

Un `.scss` que use algo de `s01_utilities` lo importa con:

```scss
@use "../s01_utilities/index" as utilidades;
```

Desde el `.scss` de un componente de Angular la ruta sube hasta `src`
(`@use "../../../../../styles/s01_utilities/index" as utilidades;` desde
`app/shared/ui/componentes/boton/`).

## styles.scss y el tema de Material

`styles.scss` carga las carpetas en orden y aplica el tema de Material. Justo después del tema,
`mat.theme-overrides` con el mapa `$sistema-material` de `s02_vendor/material/_sistema.scss` cambia
los System Tokens de Material (`--mat-sys-*`) por los nuestros. Ver
[examples/styles.scss](examples/styles.scss).

- `mat.theme` obliga a darle una paleta, pero `mat.theme-overrides` reescribe después todos los
  colores, así que **esa paleta no se ve en ningún sitio**. Los colores se cambian en
  `s01_utilities/_variables.scss`.
- `ng add @angular/material` escribe su código al principio de `styles.scss`. Los `@use` tienen que
  quedar arriba del todo; si no, `ng build` falla con `@use rules must be written before any other
  rules`.
- Las fuentes del texto y de los iconos las pone `ng add @angular/material` en `index.html`, no
  `s03_base/_typography.scss`.
- Los ficheros que genera `ng generate @angular/material:theme-color` van en
  `s02_vendor/material/`, pero no se cargan: solo sirven para consultar los System Tokens.

## Personalizar Material

- `material/_sistema.scss`: el mapa `$sistema-material` con los colores, la tipografía, las
  esquinas y las sombras de Material apuntando a `var(--mlt-sys-...)`.
- `material/_<componente>.scss`: uno por componente de Material que se usa, con su
  `mat.<componente>-overrides` dentro de `html { }` y todos los valores en `var(--mlt-sys-...)`
  (ver [examples/_card.scss](examples/_card.scss)). Cada uno se añade al `_index.scss` de
  `s02_vendor`.
- Si un cambio solo vale para una parte de la app, se llama al mismo `*-overrides` dentro de un
  selector, no se toca la clase interna de Material.
