---
description: El SASS del front - carpeta styles/ (s01 a s06), tokens de sistema --mlt-sys-*, tokens de diseño y estado privado de cada componente, globales g--, layouts l- y cómo se personaliza Angular Material
---

# Sistema de diseño

- [TEMA.md](TEMA.md) — Las capas del sistema y las reglas que valen para todo el CSS.
- [carpetas.md](carpetas.md) — La carpeta `styles/`, qué va en cada una de sus seis carpetas, `styles.scss` y cómo se personaliza Angular Material.
- [tokens.md](tokens.md) — Tokens de sistema (`--mlt-sys-*`), tokens de diseño (`--<componente>-*`) y estado privado (`--<componente>-privateState-*`) de un componente.
- [globales.md](globales.md) — Los modificadores globales `g--`, sus versiones responsivas `@tablet`, `@desktop` y `@fulldesktop`, y cómo se generan.
- [layout.md](layout.md) — Los bloques de layout `l-` (flex, columnas) y sus reglas.
- [examples/styles.scss](examples/styles.scss) — El `styles.scss` del front: carga de carpetas y tema de Material.
- [examples/_variables.scss](examples/_variables.scss) — Las escalas de SASS de las que salen todos los tokens de sistema.
- [examples/_system-tokens.scss](examples/_system-tokens.scss) — El `:root` con los `--mlt-sys-*` generados con bucles.
- [examples/_c-boton.scss](examples/_c-boton.scss) — Un componente completo con tokens de diseño, estado privado y modificadores.
- [examples/_g-espaciado.scss](examples/_g-espaciado.scss) — Globales de margin y padding, con sus versiones responsivas.
- [examples/_l-flex.scss](examples/_l-flex.scss) — Bloques de layout `l-flex` y `l-columns`.
- [examples/_card.scss](examples/_card.scss) — Personalización de un componente de Material con `mat.card-overrides`.

## Las capas

```
Escalas de SASS (_variables.scss)
  └─▶ Tokens de sistema  --mlt-sys-*            valores globales: colores, fuentes, tamaños, espacios
        ├─▶ System Tokens de Material --mat-sys-*   (mat.theme-overrides)
        ├─▶ Tokens de componente de Material         (mat.<componente>-overrides)
        ├─▶ Tokens de diseño  --<componente>-*      decisiones del diseñador sobre un componente propio
        │     └─▶ Estado privado  --<componente>-privateState-*   lo eligen los modificadores
        │           └─▶ Propiedades CSS
        └─▶ Globales g--  y  layouts l-              se usan en las plantillas
```

El prefijo `mlt` es el de nuestro sistema, como `mat` es el de Angular Material; `sys` dice que el
token es de todo el sistema. Los componentes de Angular usan el selector `mlt-*`.

## Reglas para todo el CSS

- **Ningún número mágico**: todo valor es un `var(--mlt-sys-...)` o un token de diseño que sale de
  uno. Solo se escriben palabras clave de CSS (`transparent`, `0`, `auto`).
- **Los colores se usan por su función**: `principal`, `alternativo` y `peligroso`, no `azul` o
  `rojo`. Para cambiar un color de toda la app se cambia en `s01_utilities/_variables.scss`.
- **BEM** con prefijo de tipo de bloque: `c-` componente, `l-` layout y `g--` modificador global.
- **Material se cambia solo con sus `*-overrides`**, nunca con las clases internas `.mdc-*` o
  `.mat-mdc-*` (ADR-02 de [../ADR.md](../ADR.md)).
- Un componente se hace **de una de las dos formas, no de las dos**: solo CSS
  (`styles/s04_components/_c-boton.scss` y `class="c-boton"`) o componente de Angular
  (`app/shared/ui/componentes/boton/` con su `.scss` y `<button boton>`). Lo mismo con los layouts.
- El `.scss` de un componente de Angular se escribe igual que un fichero de `s04_components`: BEM,
  tokens de diseño y estado privado. Las páginas no tienen `.scss`: colocan con `l-` y ajustan con
  `g--`.
