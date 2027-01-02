# Crítica de la propuesta 1 del visualizador

**Veredicto:** la base es buena y sus cifras principales se sostienen. Falla en la promesa de que nada cambia de lado, en lo que la API no puede decir y en varios puntos sin definir que se ven en la rama 23. Todo se arregla sin cambiar la arquitectura.

**Cómo se ha medido.** He reescrito el orden siguiendo su sección 1 y he usado `colocar.mjs` con las figuras nuevas (1×1, cerrada de 2,2, sombra exacta a 3), los datos de `prototipo.html` y Node 24. No tenía su prototipo: los valores absolutos pueden variar algo, y lo que depende de un detalle no escrito se dice. Los cruces en pantalla son los del suelo, porque la proyección no los cambia.

## Graves

### 1. «0 parejas cambian de lado, por construcción» es falso, y su propio test fallaría

`colocar` conserva el orden dentro de una columna y entre columnas, pero acerca cada nodo a sus vecinos **por separado en cada columna**. Dos hermanos de columnas distintas pueden cambiar cuál está encima.

- **Prueba:** con la medida `mueve` de `medir.mjs` y 50 estados de apertura al azar con semilla, cambian de lado en **268 de las 1.225 parejas de estados**: 1.247 casos de 117.912, todos en `y`. Ejemplos: `back/application.properties` y `back/sesion`, `back/BancoApplication` y `back/db`, `auth` y `portada`.
- Entre los 7 casos fijos sale 0, y también al abrir una sola carpeta desde el principio. Por eso no se ve si solo se miden los casos.
- Afecta a la decisión 18, al punto 7 de la aceptación y al test de la sección 7 («50 estados al azar»).
- **Arreglo:**
  1. Colocar al final de cada carpeta lo que no tiene relaciones, sin moverlo por alineación. Quita las parejas que más salen.
  2. Separar la medida en dos: dentro de la misma columna y entre columnas en `x`, 0 exigido; entre columnas en `y`, un límite guardado en `medidas.json`.
  3. Si se quiere 0 de verdad, hay que fijar también el orden vertical entre columnas, y costará largo. Hay que medirlo antes de prometerlo.

### 2. Esconder `front` le da la vuelta a `back`

«Las raíces, en U: las impares se reflejan» no dice impares **de qué**. En `colocar.mjs`, del que parte, son las *visibles*: al esconder `front`, `back` pasa a ser la primera y deja de reflejarse.

- **Prueba:** con todo cerrado, (✕) en `front` cambia de lado, en `x`, **18 de las 21 parejas** de hermanos de `back`. El controlador pasa de la derecha a la izquierda.
- Es un clic normal, y justo lo que prohíbe la decisión 18.
- **Arreglo:** reflejar según la posición en `orden[""]`, no entre lo visible. Con un test de ese clic.

### 3. Al centrarse en `api` salen 27 flechas en vez de unas pocas, y la API no puede pedir otra cosa

El anexo 3 y el punto 19 de la aceptación piden que (◎) en `api` deje unas pocas flechas **entre carpetas** (7 en el prototipo). Eso se conseguía llevando la flecha a la carpeta `api`, aunque estuviera abierta. En la propuesta, el paso 4 de `flechas.ts` sube cada punta solo a una carpeta **cerrada**, y `EstadoMapa` no tiene cómo cambiarlo.

| `api` abierta, sin lo demás | Flechas | Cruces | Largo |
|---|---|---|---|
| A cada pieza (propuesta) | 27 | 61 | 288 |
| A la carpeta abierta | **9** | **1** | 69 |

- Explica también por qué *api* sale tan mal en sus medidas (49 cruces) y 0 en la tabla del diseño: no es el mismo caso. Es el problema de «demasiadas flechas», no del trazado.
- **Arreglo:** un campo `flechas.juntarEn: Id[]`: las puntas que caen dentro de esas carpetas llegan a su borde. El trazador de `colocar.mjs` ya sabe salir y llegar a una carpeta abierta. *api* se mide así.

### 4. Los números de los pasos se pierden al cerrar `back`, y el paso 1 no tiene sitio

Los números van en `Flecha.numeros`. Pero:

- Un paso con las dos puntas en la misma carpeta cerrada «se descarta» (paso 4 de `flechas.ts`). Con `back` cerrado, en «Listado por páginas» desaparecen los pasos **4 a 8, 5 de 9**; en «Filtrar municipios» y «Guardar un municipio», del **4 al 9, 6 de 9** (medido con las vistas reales). Cerrar `back` dentro de una vista es la decisión 11.
- El primer paso tiene `de: null`, y `Flecha.de` es `Id`: no se puede representar, así que el 1 no saldría.
- Tampoco dice qué pasa con un paso cuya pieza se ha escondido con (✕) o con la leyenda.

El prototipo lo resolvía: los números salen de los pasos, no de las flechas, y en `back` cerrado se lee `3–8`.

- **Arreglo:** una función pura `numerosDe(pasos, pos)` aparte, que apunta cada paso en lo que se ve de su destino y agrupa los seguidos. `Flecha.numeros` desaparece. Un paso con una punta escondida no lleva flecha, y su número sale solo si se ve su destino. Test con `back` cerrado.

## Medios

### 5. Antes / Ahora puede mover todo el mapa

La `claveGeometria` incluye `version`, y «alinean **todas** las relaciones entre lo visible» no dice de qué versión. En la 23, «Antes» tiene 184 relaciones y «Ahora», 399.

- **Prueba:** si se alinea con las de cada versión, al cambiar se mueven **15 de 19** elementos en la entrada, hasta 6,6 unidades; con `back/territorio` y `api` abiertas, 29 de 29. Incumple la decisión 14 y el punto 23.
- **Arreglo:** escribir que alinean las relaciones de **las dos** versiones y quitar `version` de `claveGeometria`. Test: cambiar `version` deja las posiciones idénticas.

### 6. `afina` cuesta casi todo y apenas mejora lo que la persona ve

Trae los 0,45 s, la caché por niveles, el «Calculando…» y el riesgo de tamaño. Su tabla lo justifica con el trazado antiguo (51 cruces a 41), no con el elegido, y sumando casos con todas las flechas a la vez, que la app no enseña nunca (decisión 27).

| Con sombra exacta a 3 | Sin `afina` | Con `afina` |
|---|---|---|
| Las 5 vistas con pasos | 1 cruce, 1,2 tapado | **igual** |
| Pasar por cada nodo, en 3 estados: cruces sumados | 10 | 9 |
| Lo mismo: tapado | **6,1** | 12,4 |
| `api`, 9 flechas a la carpeta | 1 cruce | 1 cruce |
| *Cerrado*, todas las flechas (no se ve) | 28 | 23 |
| Tiempo | **5 ms** | 0,45 s (2,5 s sin caché) |

Además crece deprisa. Con la rama copiada 2 y 3 veces, sin su caché: 3,0 s, 14,9 s y **39,9 s** (468 piezas). Si la caché ahorra lo mismo que en su medida, unas 5 veces, serían unos 8 s (estimado). Su riesgo lo deja en «varios segundos (supuesto)».

- **Arreglo:** empezar **sin** `afina`. Desaparecen la caché de medidas y el «Calculando…», y el orden son unas 40 líneas. Si otra rama lo pide, se añade dentro de `calcularOrden` sin tocar la API. Si se conserva, con un tope fijo de evaluaciones.

### 7. El sentido de `implementa` no está escrito, y al pie de la letra sale mal

El paso 1 del algoritmo habla de pesos, pero no dice que use la lectura de **ejecución**. En el JSON nuevo, `implementa` va de la clase a la interfaz con `flujo: "inverso"`; en los datos del prototipo, con los que se probó, ya estaba al revés.

- **Prueba:** sin darle la vuelta, `back/territorio` sale `controller → persistence, usecase → domain`. Dándosela, `controller → usecase → domain → persistence`.
- **Arreglo:** decirlo en el paso 1 y probarlo con el JSON nuevo, no con los datos viejos.

### 8. Más cosas que `EstadoMapa` no puede decir

| Lo pide | Qué falta | Arreglo |
|---|---|---|
| Punto 17: pasar por una zona de la captura enciende la pieza en el mapa | No hay campo. Usar `seleccionado` borraría la selección | `resaltado: Id \| null`, que no cuenta para la geometría |
| Anexo 3: en «Antes», dentro de una vista, los pasos que no existían se atenúan | Nada lo dice | Que lo deduzca el visualizador de `en` y `version`, y escribirlo |
| Anexo 2: las líneas exactas salen al pasar; un apagado enseña su rótulo al pasar | Solo hay `aria-label`, que no se ve | Decidir que lo pinta el visualizador con `resaltado` |

### 9. Al pasar el ratón se pueden mover los rótulos

Las posiciones no cambian, pero los rótulos evitan las píldoras de las flechas (grupo 2), y esas salen al pasar. Un rótulo puede saltar, incluso el que está bajo el ratón. El punto 9 dice «sin que se mueva nada». No lo he medido: sale de sus reglas.

- **Arreglo:** colocar los rótulos sin contar las flechas del ratón y guardarlos con la geometría. Las píldoras buscan sitio después. El test de «pasar no mueve nada» tiene que incluir los rótulos.

## Leves

- **Los rótulos son lo menos probado y lo que antes falla**, según el diseño. Su prueba no lleva números, píldoras ni botones, y los tests usan un ancho de texto aproximado. Hace falta contar `rotulosTapados` también en Chromium, con el ancho real, en las 5 vistas.
- **Filtrar antes de seguir lo escondido** (pasos 2 y 3 de `flechas.ts`): con `{de: [A], a: [B]}` y una pieza escondida en medio, ninguno de los dos tramos cumple el grupo y la flecha a trazos no sale. Hay que seguir primero y filtrar después.
- **Abrir una carpeta quita el zoom** que había puesto la persona, porque cambia la geometría. Mejor dejar quieto en pantalla el nodo pulsado y volver a encajar solo si cambia `encuadre`.
- **`innerHTML` con el ratón quieto** repite `pointerover` y no da `pointerout` del nodo borrado (comprobado en Chromium; no entra en bucle). Hay que comparar el id con el anterior y usar `pointerleave` en el `<svg>`.
- **No compara caso a caso con la tabla del diseño**, que es lo que pide el punto 4 de la aceptación. Yo obtengo *cerrado* 23 cruces y 227 de largo (era 22 y 193) y la vista del paginado 0 y 45 (0 y 39): algo más largo, sin pisar nada. Hay que apuntarlo.

## Lo que conviene conservar

- **Descartar ELK.** Peso confirmado: 1.495.517 bytes minificado, 450.858 en gzip. El orden propio lo iguala: con la sombra a 3, 85 cruces y 8,7 de tapado frente a 81 y 16,6. Y es síncrono.
- **Todo puro salvo un fichero**, `dibujar` devolviendo texto y `ajustes.ts` con todos los números. La tabla de «dónde se toca» es justo lo que hace falta.
- **Separar las flechas que alinean de las que se pintan**: es lo que permite pasar el ratón sin mover el mapa.
- **La sombra exacta.** La fórmula es correcta con esta proyección, y con coste 3 el tapado baja de 15,9 a 8,7.
- **Ninguna flecha pisa un edificio ajeno** (0 en todas mis pruebas) y **ninguna tapa queda oculta a más de la mitad**: 0 en los 50 estados al azar, en los 7 casos y con todo abierto.
- **Un solo suelo en `z = 0`**, el orden de pintado con la segunda pasada tenue, `flechas.grupos`, `Aviso` como unión y no guardar el orden en el JSON.
- Es honesta con lo que no ha probado.
