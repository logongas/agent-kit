# Comprobación de la app

Hecha con el ejemplo construido y abierto con `file://`, en Chromium (Playwright), con ratón y teclado, a 1600×900 y 1280×800. También con el ejemplo sin vistas, con el grafo pequeño de los tests, que tiene una pieza borrada y un fichero renombrado, y con `localStorage` fallando o sin existir.

En «Cómo», **mirado** es que se ha abierto la captura en este repaso; **recorrido**, que lo ha hecho un script en este repaso, leyendo la página; **tests**, que lo comprueban los de la app; e **informe**, que se midió en una tarea anterior y no se ha repetido.

**Resultado: la app cumple el [anexo 3](../diseno/3-app.md), con las discrepancias y decisiones de [su plan](../tareas-3-app.md).** Se ha arreglado un fallo. Consola sin errores y nada pedido por la red.

## La pantalla

| Punto | Cómo | Resultado |
|---|---|---|
| Las cinco zonas | Mirado, junto a `app-pantalla.png` | Bien. El menú es una lista simple, como dice el anexo |
| Menú | Tests, mirado | Bien. «Todo el código» y las 13 vistas, en el orden del JSON |
| Sin vistas | Mirado | Bien. Solo «Todo el código», y el mapa funciona |
| Cambiar de vista | Tests | Bien. Quita lo seleccionado y deja los filtros |
| Ventana estrecha | Mirado a 900×600 | Bien. Por debajo de 1000 px, desplazamiento horizontal |

## Los filtros

| Punto | Cómo | Resultado |
|---|---|---|
| Estado | Tests, mirado | Bien. «Borrado» solo sale si hay alguna |
| Versión | Tests, mirado con una borrada | Bien. Nada se mueve; lo que no existía queda con contorno a trazos |
| Flechas | Tests | Bien |
| Altura | Mirado | Bien. Tres apagadas, con «más adelante» |
| Ocultar carpetas | Tests, recorrido | Bien. Se recuerdan al recargar; las de dentro salen marcadas y apagadas |
| Sin `localStorage` | Recorrido, fallando y con `null` | Bien. La carpeta se oculta igual, sin errores |
| Un filtro gana a la vista | Mirado, «Listado por páginas» sin «Nuevo» | Bien. Los pasos que quedan conservan su número |
| Todo oculto | Mirado | Funciona y vuelve, pero el mapa queda vacío sin decir por qué (ver Pendiente) |

## La barra de estado

| Punto | Cómo | Resultado |
|---|---|---|
| Números | Tests, mirado | Bien. Al abrir, 80 de 138 ficheros y 12.094 líneas |
| La frase del paso | Tests, mirado | Bien |
| «Ver todo» | Tests | Bien, también tras (◎) |

## Interfaces e implementaciones

| Punto | Cómo | Resultado |
|---|---|---|
| Juntas al abrir, separadas con el check | Tests | Bien. 138 piezas y 43 carpetas; separadas, 156 y 46 |
| Estado, líneas y relaciones | Tests | Bien. Con alguna borrada, lo que decidió la persona |
| Vistas y pasos | Tests, mirado | Bien. «3 · 4» en `MunicipioHttpApi` |
| El mapa fundido | Informe | Ninguna flecha pisa y nada cambia de lado |

## El visor

| Punto | Cómo | Resultado |
|---|---|---|
| Lo que hace cada clic | Tests; (◎) y el paso, además, mirados | Bien |
| Letras y `▣` | Mirado | Bien |
| Teclado en el mapa | Recorrido | Bien. Dos Intro abren el código; Supr en un fichero no hace nada |

## El diálogo y el diff

| Punto | Cómo | Resultado |
|---|---|---|
| Aspecto | Mirado, junto a `app-codigo.png` | Bien, con los colores de night-owl |
| Cerrar con la ✕, fuera y Escape | Tests, recorrido | **Arreglado** (abajo) |
| Pestañas, estado y ruta | Tests, mirado | Bien. Con un renombrado sale también la ruta de antes |
| Una pieza borrada, en «Antes» | Mirado | Bien. Sale su código |
| Diff | Mirado, `trabajador-detalle` junto a la captura del prototipo | Bien. Las líneas 41 a 62, iguales |
| Los 20 cambiados, con sus 37 pestañas | Informe | Sin errores ni desplazamiento horizontal |
| `V4__territorio.sql` | Test de que se abre; el tiempo, informe | Unos 0,7 s |
| Límites del coloreado | Tests | Bien |

## Teclado

Recorrido a los dos tamaños: se llega con el tabulador a todo lo que se pulsa y no está apagado, y se usan el menú, el mapa, los checks, los radios, el árbol, las pestañas y el código. El foco se ve en todos los que se han mirado: menú, radio, árbol, «Ver todo», ✕ y pestaña.

## El código

| Punto | Cómo | Resultado |
|---|---|---|
| Quién importa a quién | `grep` | Bien. Solo `visor/` importa el visualizador. Dos tests de `shared/ui` usan `provideIconos`, de `core` |
| Carga diferida | `grep`, y `compilar.mjs` | Ninguna |
| Material en `features/` | `grep` | En las plantillas, solo `mat-icon` |
| Valores a mano en los SCSS | Script | Ninguno fuera de `_variables.scss` |
| Sin uso | Script, y `tsc` con `noUnusedLocals` | Quitado (abajo) |

## Arreglado

1. **Al cerrar el diálogo con el ratón, salía el marco verde de foco alrededor del mapa.** El visualizador lo pone siempre que el mapa recibe el foco sin pulsarlo. Ahora la app lo quita si no se ha usado el teclado, en `visor.scss`. Con test, en `codigo.test.ts`.
2. **Estilos sin uso**: las variantes de `l-flex` que nadie ponía, los botones con borde de Material, las reglas de `h3`, `h4`, enlaces, listas, `pre`, `kbd` y `[hidden]`, y los tokens de sombras, opacidades, pesos, transición y final de las escalas.
3. **La dependencia `tslib`**, que la app no importa. Y `PESO_MAXIMO`, de `diff.ts`, ya no se exporta.

Tras quitar lo de 2 y 3, siete capturas a cada tamaño son idénticas a las de antes. Todos los iconos se usan. Se quedan `@angular/forms`, `@angular/cdk`, `@angular/compiler` y `rxjs`, que nadie importa pero piden Angular y Material; y los tonos y pasos intermedios sin usar, para que los números sean los de human-markdown.

## Pendiente: lo decide la persona

- **Al juntar las implementaciones salen tres ciclos entre carpetas** que separadas no están: `domain` y `persistence`, en `territorio` y en `trabajador`, y `back/shared` con `back/trabajador`. Parece que un módulo común depende de uno de negocio.
- **La barra dice «0 carpetas ocultas»** si lo oculto es una `impl` y las piezas están juntas, aunque el panel la enseñe marcada.
- **Las líneas de una clase con varias interfaces suman en todas.** En el ejemplo no se nota.
- **En el diff, los cambios solo de sangría se encienden enteros**, y en `tabla.html` hacen mucho ruido.
- **En el diff, a veces lo nuevo va encima de lo borrado** (`titulo.html`), como en el prototipo.
- **Con todo oculto o filtrado, el mapa queda vacío y nada lo explica**, salvo el «0 de 138» de la barra. El diseño no dice nada.
- **Los checks y los radios son más grandes que en la imagen** (18 y 20 px): Material no deja cambiarlos con sus `*-overrides`. Por eso, a 1600×900 el árbol no cabe entero y hay que desplazar los filtros.
- **El árbol de carpetas empieza por `back`**, y en la imagen, por `front`.

## Pendiente: del visualizador

- Algunos nombres de carpeta del suelo quedan tapados en parte («api», «shared/ui»), y en carpetas densas los rótulos tapan edificios.
- El marco de foco (arreglo 1) se quita desde la app: lo suyo sería que el visualizador mirase si se ha llegado con el teclado.

Los rótulos que acaban en «+» vienen así en el JSON de ejemplo.

## Sin comprobar

Firefox, Safari, pantalla táctil y lector de pantalla; un navegador con `localStorage` bloqueado en sus ajustes, que solo se ha simulado; y el diff con otra rama.

## Tests

`just build` y `just test-offline-fast`: pasan. Los de navegador de la app, 36 de 36. `compilar.mjs --comprobar`: la plantilla está al día. Todo, con lo arreglado ya dentro. No se ha pasado `just test-offline-slow`.
