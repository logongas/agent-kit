# Crítica de la propuesta 6

**Veredicto:** la base es buena y sus cifras, las que he repetido, son ciertas. No hay que rehacerla. Hay que arreglar tres cosas antes de programar: la regla que esconde los rótulos, las flechas que se mueven al pasar el ratón y el orden que no se conserva entre dos generaciones de la misma rama.

**Cómo lo he medido.** Datos reales sacados de `prototipo.html`, `colocar.mjs` con las figuras nuevas (1, 1,8, alturas con logaritmo), la sombra en diagonal y los sueltos arriba. El orden propio lo he reescrito yo siguiendo su apartado 1. No es su código, que está borrado: donde depende de eso, lo digo. Node 24, sin navegador.

## Cifras suyas que he comprobado

| Dice | Me sale |
|---|---|
| elkjs: 1.496 KB, 452 con gzip | 1.496 y 451 KB |
| ELK con `afina` 2,4-2,7 s; sin él 0,4 s | 3,5 s y 0,34 s |
| Orden propio, 44-83 ms | 56 ms la primera vez, 26 de media después |
| 337 de 77.738 parejas cambian, ninguna en x | 338 de 74.615 (58 estados), ninguna en x; casi todas, `application.properties` con `db` |
| `api` abierta: 22 flechas y 37 cruces; juntas, 9 y 0 | Lo mismo |
| Ninguna tapa medio tapada con todo abierto | Ninguna; de media, 0,2 % |
| 5 vistas con pasos: 0 cruces | 0 |
| `back/territorio`: controller → usecase → domain → persistence | Lo mismo |

La única que no dice lo que parece es la de los proyectos grandes (fallo 4).

## Fallos graves

### 1. Por debajo de 14 de escala solo salen rótulos de carpeta: a 1280×800 deja mudas 4 de las 8 pantallas

- **Dónde:** apartado 5, «Por debajo de 14 de escala se ponen solo los de carpetas». Lo justifica con «todo abierto» (8,7), pero no miró las vistas en una ventana pequeña.
- **Prueba:** escala que sale al encuadrar cada pantalla. Mapa de 944×814 (ventana de 1600×900) y de 624×714 (ventana de 1280×800), descontando 236 de la izquierda y 420 de la derecha:

| Pantalla | Piezas | 1600×900 | 1280×800 |
|---|---|---|---|
| Comunidades | 21 | 20,4 | **13,2** |
| Una provincia | 25 | 19,5 | **12,6** |
| Provincias | 21 | 20,8 | **13,4** |
| Municipios | 27 | 18,9 | **12,2** |

- **Qué pasa:** al abrir «Municipios» a 1280×800 no sale ningún nombre de pieza **ni las letras A, B, C que la unen con la captura**, porque `marcas` va dentro del rótulo. Falla el punto 29 de la aceptación y deja sin sentido el `marcas` del diseño.
- **También** contradice su regla de que la prioridad 0 no se pierde: si la persona aleja el mapa, la regla, leída tal cual, borra los números de los pasos.
- **Arreglo:** que el límite de escala afecte solo a la prioridad 3. Las 0 y 1 (pasos, `marcas`, seleccionado, resaltado) salen siempre, porque su letra es de tamaño fijo y no depende de la escala. El número, a `ajustes.ts` (ahora no está). Un test: las 8 pantallas a 624×714 enseñan todas sus marcas.

### 2. Al pasar el ratón cambian de camino flechas que ya se veían

- **Dónde:** `trazar` pone primero los pasos y el resto, como en la referencia, de corta a larga. Las flechas de pasar entran en la misma lista que las del nodo seleccionado o centrado. El apartado 2 promete que pasar «no recoloca, no anima y no mueve la cámara», pero no habla de las rutas.
- **Prueba:** con la pieza más conectada seleccionada en 5 estados y pasando por cada una de las demás, en **37 de 72** casos alguna flecha de la seleccionada cambió de camino (98 de 812).
- **Qué pasa:** las flechas que se están mirando saltan al mover el ratón. Choca con el punto 9 de la aceptación, «sin que se mueva nada».
- **No se puede arreglar solo dentro:** con su API, `grupos` mezcla las fijas y las de pasar, y el visualizador no sabe cuáles son cuáles.
- **Arreglo:** que el visualizador trace primero las que ya tenían ruta con las mismas cajas, deje esas rutas quietas y trace después las nuevas. Así no cambia la API. Hace falta que `trazar` reciba las rutas fijas: `trazar(arbol, cajas, flechas, fijas?)`. Al cambiar las cajas se traza todo. De paso, pasar el ratón sale más barato (25-60 ms por trazado según sus cifras). Test: añadir un grupo no cambia las rutas que había.

### 3. «Una sola vez por rama» se queda en «una vez por cada HTML»

- **Dónde:** apartado 1, «¿Es único por rama? Sí: el resultado depende solo del grafo». La decisión 18 pide que se calcule **una sola vez por rama, para que nada cambie de sitio**. Lo normal es revisar, pedir un arreglo al agente y volver a generar: el grafo es otro y el orden se recalcula entero. Pasa lo mismo al actualizar el kit y regenerar.
- **Prueba (con mi versión del algoritmo):** quito piezas al azar, recalculo y comparo con todo abierto. 12 intentos por fila.

| Piezas distintas | Veces que algo cambia de lado | Parejas | De ellas, de izquierda a derecha |
|---|---|---|---|
| 1 | 7 de 12 | 16 | 6 |
| 3 | 9 de 12 | 57 | 14 |
| 8 | 12 de 12 | 84 | 22 |

- No es propio de este algoritmo: le pasará a cualquiera que recalcule sin mirar el orden anterior. El fallo es darlo por cumplido y quitar de la API y del JSON el único sitio donde guardarlo.
- **Su motivo contra Python es más flojo de lo que dice.** «El repaso necesita `colocar`, serían dos»: cierto, pero en mi versión quitar el repaso deja 23 cruces en «todo cerrado» (igual que con él), 294 en las 44 centradas sin juntar (295 con él) y 0 en las vistas. En la suya ahorra 2 cruces (22 a 20), en una pantalla que la decisión 27 impide ver. Sin repaso, el orden no necesita `colocar`.
- **Arreglo, a elegir y apuntar en el registro:**
  1. Calcularlo en Python sin repaso, guardarlo junto al grafo y, al regenerar, conservar el orden de lo que ya estaba y meter solo lo nuevo. Es lo que cumple la decisión a la letra.
  2. Dejarlo en la página y decir claro que «por rama» es «por grafo». Más simple, pero es cambiar una decisión de la persona.
- En los dos casos conviene `cargar(grafo, orden?)`: cuesta una línea y deja abierta la primera.

## Fallos medios

### 4. Los tiempos de «proyectos grandes» no miden un proyecto grande

- Su propia nota lo reconoce: al copiar la rama entera, el repaso ya no llega a las copias. Por eso 810 nodos «tardan» 39 ms, menos que 202. No sirve como prueba de que aguanta.
- **Prueba:** repitiendo lo que cuelga de `front` y `back` **dentro** de ellas, con mi versión: 402 nodos, 364 ms; 602, 197 ms; 802, **1.064 ms**. Salta porque depende de cuántas vueltas dé el repaso (36 a 154 evaluaciones del mapa), no del tamaño. Sin repaso, la rama 23 tarda 2,8 ms en lugar de 26.
- **Arreglo:** quitar el paso 7. Se van también `ORDEN.hondo`, `vueltas`, `largo`, `pasadas` y el parámetro `vueltas` de `colocar`. Si al programarlo de verdad se ve que aporta, se deja con un máximo de evaluaciones.

### 5. «0 flechas que pisan un edificio» no mide lo que se ve

- `medir` cuenta «pisan» solo si la ruta entra en la **base** de un edificio ajeno. Como las flechas se pintan encima de todo, una que pasa por detrás de un edificio alto se dibuja sobre su fachada, y cuenta 0.
- **Prueba:** contando la sombra con su función `tapa`, en las 44 carpetas centradas **97 de 443 flechas** pasan más de 0,3 por delante de un edificio que no es suyo; en las 5 vistas con pasos, 4 de 33. Está hecho sin su coste `porDetras` y con las flechas sin juntar: el número exacto será otro.
- La propuesta define `trasEdificio`, pero no publica su valor ni le pone límite en los tests. Es justo lo que el diseño pide volver a medir por los edificios de 2,86.
- Además, en «todo cerrado» 14 de las 19 cajas son carpetas cerradas, que su definición no cuenta: ese 0 dice muy poco.
- **Arreglo:** dar `trasEdificio` en la tabla, con límite en el test, y contar las carpetas cerradas ajenas en `pisan`.
- `tapa` tampoco usa `Caja.z`, aunque cada nivel sube 0,3. Restar la altura del suelo por el que va la flecha.

### 6. El teclado no llega a todo y no se sabe quién guarda el foco

- No hay tecla para (◎), (✕), pulsar una flecha ni pulsar un paso. Solo Intro, `+` y `−`.
- No dice desde qué pieza se mueven las flechas del teclado, ni qué se ve enfocado: el foco del navegador está en el `svg` y `EstadoMapa` no tiene un campo para ello.
- El diseño pide Tab para recorrer el mapa. Cambiarlo es razonable, pero no está en su lista de cambios.
- **Arreglo:** el foco es `resaltado`: la flecha avisa `pasar`, la app lo devuelve en `resaltado` y el mapa se mueve desde ahí (o desde `seleccionado` si no hay). Dos teclas más para centrar y esconder. Apuntar lo de Tab como cambio.

### 7. Falta el contrato de la pieza central

- Todo «acaba en una `Escena`», pero ni `Escena` ni `DatosEscena` están escritos, ni la firma de `pintar`. Tampoco `Union` (lo que recibe `colocar`) ni qué módulo junta las relaciones de lo visible para crearla.
- Son las dos piezas que tocará casi todo cambio de figuras y rótulos. `escena.ts` lleva cámara, proyección, figuras, orden de pintado, prioridades, estilo de flechas y botones: será el fichero grande.
- **Arreglo:** escribir esos tipos antes de repartir tareas, decir que las uniones salen de `flechas.ts` y separar la cámara y la proyección en `camara.ts`.

### 8. No dice qué pasa si un paso no cabe

- «Ninguno de prioridad 0 se quedó sin sitio» en siete casos, pero `rotular` puede devolverlo en `sinSitio`, y su test exige que salgan todos. Con el mapa a 580×330 al ver código no se ha probado.
- **Arreglo:** si no hay sitio libre, un paso se pone en el que menos pise, sin tapar nunca otro número. Probarlo a 580×330.

## Fallos menores

- **Orden de pintado:** «queda detrás» no es transitivo. Con `Array.sort` sale mal alguna pareja en 1 de 48 estados. Hay que escribir que es un orden topológico.
- **`pulsar-paso`** lleva un solo `paso`, pero un rótulo puede decir «1 · 4» o «3–8». Falta fijar cuál se avisa; por ejemplo, el primero que no sea ya el actual.
- **`log10`:** dice que no se usa en `colocar.ts`, pero `Caja.alto` sale de `altura()`, que lo usa. No afecta al orden; basta con corregir la frase.
- **0,4 % de parejas que cambian arriba o abajo:** «nada cambia de lado» no se cumple del todo, y él lo dice. También pasa al filtrar o esconder: en 33 de 992 pasos. Casi todo es una pareja, `application.properties` con `db`. Aceptable, pero va al registro, y el test debe poner un límite a `enY`, no solo mirar x.

## Qué conviene conservar

- **Nada de ELK:** 1,5 MB y unos 3 s menos con el mismo resultado. Comprobado.
- **Funciones puras hasta la `Escena` y dos ficheros con DOM.** Las pruebas puras corren con `node --test`, sin instalar nada.
- **`ajustes.ts` único** y la tabla de «dónde se toca cada cosa».
- **Colocar con todas las relaciones entre lo visible**, no con las flechas pintadas: sin esto, pasar el ratón movería el mapa.
- **La sombra en diagonal** (`tapa`): es la geometría correcta y quita los topes de 1,6 y 1.
- **`grupos`, `juntar` y `resaltado`:** resuelven huecos reales de la API. Lo de `juntar` está comprobado.
- **Los sueltos pegados arriba**, la regla de la columna de más de 4 y repintar entero siempre.
- **La lista de lo que no está comprobado**, que es honesta.
