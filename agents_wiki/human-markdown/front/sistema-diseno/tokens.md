---
description: Tokens de sistema --mlt-sys-* (cuáles hay y cómo se generan), tokens de diseño de un componente, su estado privado y qué pueden cambiar los modificadores
---

# Tokens

Un componente tiene tres clases de variables CSS, y sus propiedades CSS solo usan las dos últimas:

| | Token de sistema | Token de diseño | Estado privado |
|-|------------------|-----------------|----------------|
| Qué guarda | Un valor del sistema | Una decisión del diseñador sobre el componente | Cómo está el componente ahora |
| Nombre | `--mlt-sys-*` | `--<componente>-*` | `--<componente>-privateState-*` |
| Dónde se define | `:root`, en `s03_base/_system-tokens.scss` | Al principio del bloque del componente | Debajo de los tokens de diseño |
| Su valor | Sale de las escalas de `_variables.scss` | Uno solo; por defecto un token de sistema | Depende de los modificadores |
| Quién lo cambia | Las escalas de SASS | Quien personaliza el componente | Solo los modificadores del componente |
| Ejemplo | `--mlt-sys-color-peligroso-5` | `--boton-color-peligrosa` | `--boton-privateState-background-color` |

Es lo mismo que hace Angular Material: `--mat-sys-primary` es un token de sistema y
`--mat-button-filled-container-color` uno de diseño.

## Tokens de sistema

Los genera `s03_base/_system-tokens.scss` con bucles a partir de las listas y mapas de
`s01_utilities/_variables.scss` (ver [examples/_variables.scss](examples/_variables.scss) y
[examples/_system-tokens.scss](examples/_system-tokens.scss)). Para cambiar el sistema se cambian
las variables de SASS, nunca los tokens a mano.

| Tokens | Valores |
|--------|---------|
| `--mlt-sys-color-<color>-1` a `-9` | `gris`, `blanco`, `rojo`, `naranja`, `verde`, `azul`, `amarillo`: los colores de Tailwind 4 del tono 900 (1, el más oscuro) al 100 (9) |
| `--mlt-sys-color-<semántico>-1` a `-9` | `principal` → azul, `alternativo` → naranja, `peligroso` → rojo. No tienen valor propio: cada tono apunta al mismo tono de su gama, según `$colores-semanticos` |
| `--mlt-sys-font-<nombre>` | `sans-serif`, `serif`, `monospace`, y `--mlt-sys-font-default` = sans-serif |
| `--mlt-sys-font-size-1` a `-11` | 10px a 30px, de 2 en 2 |
| `--mlt-sys-margin-0` a `-10` y `--mlt-sys-padding-0` a `-10` | 0px a 40px, de 4 en 4 |
| `--mlt-sys-border-radius-1` a `-4` | 1px, 2px, 4px, 6px |
| `--mlt-sys-width-0` a `-11` | 0px, 1px, 4px y de 4 en 4 hasta 40px |

Los ficheros que se copian tal cual (el marco de los diálogos y los overrides de Material) usan
además `--mlt-sys-font-weight-*`, `--mlt-sys-line-height-*`, `--mlt-sys-box-shadow-*` y
`--mlt-sys-border-width-*`: tienen que existir también en `_variables.scss` y en
`_system-tokens.scss`.

Los componentes usan los colores **semánticos**: el botón es `principal`, no `azul`. Para que el
principal sea verde basta con cambiar `azul` por `verde` en `$colores-semanticos`.

## Tokens de diseño y estado privado

El bloque de un componente tiene siempre este orden (ver
[examples/_c-boton.scss](examples/_c-boton.scss)):

1. **Tokens de diseño** (`--boton-*`): todo lo que el diseñador puede decidir, junto al principio.
   **Un token tiene un único valor**: si hay tres colores (normal, alternativa, peligrosa) hay tres
   tokens; si hay tres tamaños, un token por tamaño (`--boton-font-size-s`, `-m`, `-l`).
2. **Estado privado** (`--boton-privateState-*`): qué token le toca ahora, con el valor por
   defecto (normal, primaria, tamaño m). Es lo que necesita el CSS para funcionar y no le interesa
   al diseñador.
3. **Propiedades CSS**: solo usan tokens de diseño y estado privado, nunca un `--mlt-sys-*` ni un
   número.
4. **Modificadores** (`&--funcion-peligrosa`, `&--importancia-secundaria`, `&--size-l`) y
   pseudoclases (`&:hover`): **solo cambian el estado privado**, nunca los tokens ni las
   propiedades CSS.

Para saber si una variable es token o estado: si su valor depende del modificador que lleve el
componente, es estado. `--boton-color-peligrosa` vale siempre rojo; `--boton-privateState-color`
vale el color que le toque según su función.

Cosas que salen de estas reglas:

- Cada grupo de modificadores es un grupo de estado y no toca las variables de los otros grupos, por
  eso se combinan: un botón puede ser peligroso, secundario y pequeño a la vez.
- `:hover` no sabe qué función tiene el componente. Por eso el modificador de función deja
  preparado en el estado el color de hover que le toca (`--boton-privateState-color-hover`) y el
  `:hover` solo lo copia a `--boton-privateState-color`.
- El color oscuro del hover **se elige de la paleta** (el tono 4 de la misma gama en vez del 5), no
  se calcula.
- `transparent` no es un token: es una palabra clave de CSS y no hay nada que elegir.
- Los nombres de las variables distinguen mayúsculas: es `privateState`, no `privatestate`.

## Personalizar un componente

Se redefinen sus **tokens de diseño** desde fuera, nunca su estado privado:

```css
.c-aviso .c-boton {
  --boton-color-peligrosa: var(--mlt-sys-color-peligroso-3);
}
```

Si se redefine `--boton-privateState-background-color`, el fondo de un botón secundario, que tenía
que ser transparente, se pinta, y el borde y el texto se quedan como estaban.
