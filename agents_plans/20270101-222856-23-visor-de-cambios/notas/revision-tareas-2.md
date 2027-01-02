---
description: Segunda revisión conjunta de los 4 planes de tareas de human-code, con la comprobación de que lo de la primera está corregido, los fallos nuevos, su gravedad y su arreglo, y lo que se ha ejecutado.
---

# Revisión de las tareas, 2

**Resultado: ningún fallo grave, 1 medio y 4 menores.** Los 9 de la [primera revisión](revision-tareas-1.md) están corregidos. Se puede empezar a implementar: los cinco de aquí se arreglan con una frase cada uno, y cuatro son del plan 4.

Grave: hay que corregirlo antes de implementar. Medio: se puede empezar, pero dará un fallo o un hueco. Menor: cuesta poco dejarlo bien.

## Graves

Ninguno.

## Medios

### M1. Una pantalla cuya página se ha borrado en la rama hace fallar `escanear`

**Sitio:** `tareas-4-escaner-004.md`, tarea 1 (`poner`); `diseno/4-escaner.md`, «`escanear`», lo que ya no vale de `pantallas.json`.

El anexo quita una pantalla «con una pieza de `raiz` que no existe». Pero una pieza borrada **sí está** en el grafo, con `en: "antes"`. Quien mire solo si el `id` existe dejará la pantalla, y entonces:

1. `alcance` mete siempre la `raiz` en lo visible, sin mirar su `en`.
2. `vistas_de_pantallas` hace una vista con una pieza que ya no existe.
3. `errores_de_vistas` la rechaza, y la tarea manda tratarlo como «un error del escáner»: no sale ningún grafo.

Comprobado con el borrador: `comprobar_grafo` no da errores, y `errores_de_vistas` dice «`f/x`, de «visibles», ya no existe». Es un caso normal (una rama que borra una pantalla, con las capturas de antes), y el anexo dice que una captura vieja no impide ver la rama.

**Arreglo:** decir en el anexo y en la tarea «que no existe **ahora**» (`existe_ahora`, de `Indice`), y añadir ese caso a los tests de `test_pantallas.py`.

## Menores

### 1. `validar` acepta una línea de más al final de cada fichero

**Sitio:** `tareas-1-grafo-json/borrador/escaner/validar.py`, `_codigo`; `tareas-1-grafo-json-001.md`, tarea 4.

Usa `texto.split("\n")`, y todos los textos acaban en salto de línea: sale una última línea vacía que no existe. Comprobado: en un fichero de 63 líneas, citar la 64 sin `marca` no da ningún error. La regla es «líneas que no hay», y la banda del paso saldría vacía.

**Arreglo:** no contar el trozo vacío de detrás del último salto, y pedir en la tarea el caso «la línea siguiente a la última» con un texto que acaba en salto de línea.

### 2. Dos pantallas con el mismo `id` no las ve quien dice la tarea

**Sitio:** `tareas-4-escaner-004.md`, tarea 1, segundo punto.

Dice que `esquema.errores` con `definicion("pantalla")` ve un `pantallas.json` «sin `id`, con dos iguales, sin tamaño». Mira las pantallas de una en una, así que las repetidas no las ve (comprobado: dos iguales, cero errores). Las vería después `comprobar_grafo`, y saldrían como «un error del escáner» cuando el fallo es del fichero que ha escrito la persona. Pasa lo mismo con las zonas: `id` repetido, desordenadas o `fuera` sin `rotulo`.

**Arreglo:** que `poner` mire además esas cuatro cosas y las dé como errores de `pantallas.json`; la función `repetidos` ya está en `grafo.py`.

### 3. El formato de `git diff --no-index` no es el que dice «comprobado»

**Sitio:** `tareas-4-escaner-002.md`, tarea 2, «Líneas y renombrados».

Dice que la forma corta, `mas\tmenos\truta\0`, es la de un fichero cambiado, y la larga, con las dos rutas, la de los nuevos, borrados y renombrados. Con git 2.43 y la orden de la tarea, **todos** salen con la larga, también los cambiados: `1\t1\t\0a/d/mod\0b/d/mod\0`. Quien tome la larga como señal de renombrado pondrá `ruta_antes` a todos los cambiados.

**Arreglo:** decir que salen todos con dos rutas, y que es un renombrado solo si, quitando `a/` y `b/`, son distintas y ninguna es `/dev/null`.

### 4. Con la configuración de capturas del ejemplo, «Provincias» perdería una zona

**Sitio:** `tareas-4-escaner-004.md`, «Rehacer el ejemplo con el escáner», la tabla de las ocho pantallas.

Una zona `"abre"` solo sale en la pantalla que es el `desde` de otra. En la tabla, ninguna sale de `provincias`, pero `example/pantallas.json` tiene ahí `abre-provincia-detalle`, puesta a mano. Las otras cuatro zonas `"abre"` sí salen. Como las capturas no se lanzan, no falla nada; pero quien las lance verá que se pierde una zona.

**Arreglo:** decirlo en la tarea y en la wiki, donde ya se dirá que no se ha lanzado. No hace falta una novena pantalla.

## Lo de la primera revisión

| Fallo | Estado | Dónde se ve |
|---|---|---|
| G1 | Corregido | «Descartado» y «Discrepancias» del plan 4, el anexo 4 y las tareas 2 y 3 de su fase 1, que solo piden lo que falta |
| M1 | Corregido | Fases 3 y 4 del plan 4: las firmas son las del borrador |
| M2 | Corregido | agent-progress cuenta 35 tareas en el plan 4, que son las suyas |
| M3 | Corregido | Tarea propia en la fase 5. Los cuatro commits existen y los dos tramos son como los describe la tabla |
| Menor 1 | Corregido | `tareas-3-app-002.md`, tarea 3, y `tareas-4-escaner-001.md`, tarea 1 |
| Menor 2 | Corregido | `tareas-3-app-002.md` y `-006.md` parten de `minimo.json`; `construir` mira antes el `formato` |
| Menor 3 | Corregido | `tareas-4-escaner-004.md`, con las 8 pantallas; el recorrido cuadra con el guion que las hizo. Ver el menor 4 |
| Menor 4 | Corregido | `leer_captura` toma la regla del esquema, y el anexo 1 la dice |
| Menor 5 | Corregido | Versiones exactas y los dos comentarios. `tsc` pasa |

## Lo que se ha comprobado

**Ejecutado**, en una carpeta temporal ya borrada:
- `planes.py hojas` da los 4 planes, y `cadena`, cada uno con sus fases en orden. Con una copia de los planes 2 y 4, `sesion-fin --aplicado` no los da por aplicados mientras falten tareas, y sí al marcarlas.
- agent-progress cuenta 11, 30, 39 y 35 tareas, las mismas que checks hay en sus fases.
- Los 289 enlaces de los planes, `diseno.md` y los anexos llevan a un fichero y a un apartado que existen.
- El borrador de la pieza 1 genera el ejemplo y cumple el contrato, con 156 piezas, 46 carpetas, 399 relaciones y 13 vistas. Cuadran también otros números que piden los tests: 84 piezas de antes, 45 de 45 en `back/territorio`, 24 peticiones (16 de territorio) y 13, 23, 22, 28, 21, 23, 30 y 21 piezas visibles en las pantallas.
- Ninguna zona de las 8 pantallas del ejemplo sería de las que `poner` quita.
- El borrador compila con TypeScript 7.1.2.

**Leído:**
- Los 37 puntos de la lista de aceptación tienen su tarea: 1 a 3, plan 1, fase 2; 4 a 12, plan 2, fase 5; 13 a 30, plan 3, fase 6; 31 a 37, plan 4, fase 5.
- Las 32 decisiones están cubiertas y ninguna tarea choca con ellas.
- La API del visualizador, `EstadoMapa` y los avisos son iguales en el anexo 2, el plan 2 y lo que usa la app.
- Existen los scripts, las funciones del instalador, las partes de `capturas.py` y las páginas de la wiki que nombran las tareas.

**No comprobado:** no se ha compilado el código de las dos arquitecturas ni se ha abierto ninguna página en el navegador. Los otros dos tramos del M3 no se han escaneado, porque el escáner no existe.

## Lo que se ha corregido

Los cinco eran ciertos y están corregidos:

| Fallo | Qué se ha cambiado |
|---|---|
| M1 | `diseno/4-escaner.md`, «`escanear`», y `tareas-4-escaner-004.md`, tarea 1: la `raiz` tiene que existir ahora (`existe_ahora`), con su caso en los tests. También se dice que la relación de una zona `"abre"` es de ahora |
| Menor 1 | `validar.py` del borrador no cuenta el trozo vacío de detrás del último salto. El caso está en `tareas-1-grafo-json-001.md`, tarea 4, y la regla, en `diseno/1-grafo-json.md` |
| Menor 2 | `tareas-4-escaner-004.md`, tarea 1: `poner` mira los `id` repetidos de pantallas y zonas, el orden de las zonas y las `fuera` sin `rotulo`. En el anexo 4, `pantallas.json` mal formado está entre lo que hace fallar `escanear` |
| Menor 3 | `tareas-4-escaner-002.md`, tarea 2, y el anexo 4: salen siempre las dos rutas, y cuándo es un renombrado |
| Menor 4 | `tareas-4-escaner-004.md`, en la tarea de rehacer el ejemplo y en la de la wiki |

**Comprobado:** con git 2.43, un fichero cambiado, uno nuevo, uno borrado, uno binario y uno renombrado salen todos con dos rutas. Con el borrador corregido se genera el ejemplo y cumple el contrato, y en sus 299 ficheros se puede citar la última línea pero no la siguiente. `planes.py` da los 4 planes, con sus fases en orden.

**No comprobado:** `poner` aún no existe, así que M1 y el menor 2 solo están escritos en el plan.
