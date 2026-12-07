---
description: Los bloques de layout l- (l-flex, l-columns), el padre y sus áreas, y las reglas para crear uno nuevo
---

# Bloques de layout

Un bloque de layout (prefijo `l-`) coloca a otros elementos con flex o grid. Los componentes de
Material no se colocan solos, por eso los `l-` y los `g--` son lo más usado en las plantillas de las
páginas. Van en `s05_layouts`, un fichero por bloque, o en `app/shared/ui/layout/` si son un
componente de Angular (nunca de las dos formas).

## Reglas

- Siempre con dos clases de elementos: el **padre** (`l-flex`) y sus hijos, las **áreas**
  (`l-flex__area`), como en grid.
- Las áreas se llaman `__area` o `__area-<nombre>` (`l-extremo__area-izquierda`). Poner la clase
  de área es opcional si no aporta nada.
- El CSS solo cambia la posición (y a veces el tamaño) de las áreas: nunca colores, fuentes ni
  nada del aspecto.
- Un área puede ser directamente un componente (`<button class="l-extremo__area-derecha c-boton">`),
  porque sus propiedades no chocan, o contener otro bloque de layout.
- Los modificadores van en el padre (`l-flex--direction-row`, `l-flex--justify-content-center`,
  `l-flex--gap-3`) o en el área (`l-flex__area--grow2`, `l-columns__area--span2`).

## Los bloques

- `l-flex`: `display: flex` con modificadores con el nombre de la propiedad y su valor
  (`l-flex--direction-row`, `l-flex--justify-content-flex-end`) y de separación con los tokens de
  margin (`l-flex--gap-3`).
- `l-columns`: `display: grid` con `l-columns--1` a `--12` (`repeat(N, 1fr)`, generados con un
  bucle) y `l-columns__area--span2` para que un área ocupe dos columnas.
- `l-extremo`: un área pegada a la izquierda y otra a la derecha.

Ver [examples/_l-flex.scss](examples/_l-flex.scss).

```html
<div class="l-flex l-flex--justify-content-flex-end l-flex--gap-3">
  <button matButton type="button">Cancelar</button>
  <button matButton="filled" type="button">Aceptar</button>
</div>
```
