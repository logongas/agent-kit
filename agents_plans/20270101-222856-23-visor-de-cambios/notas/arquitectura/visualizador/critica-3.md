# Crítica de la propuesta 3 del visualizador

**Veredicto:** la base es buena y la conclusión principal (quitar ELK, orden propio en la página) se sostiene al volver a medir. Tiene dos fallos que hay que arreglar antes de programar: **las posiciones dependen de las flechas pedidas** (1) y **pasar el ratón por una carpeta abierta congela la página** (2). Los dos se arreglan sin cambiar los módulos.

**Cómo se ha medido.** Rama 23 sacada de `prototipo.html` (202 nodos, 399 relaciones), Node 24. El prototipo de la propuesta no se conserva, así que he reescrito su algoritmo a partir del texto: orden, `colocar` con edificios de 1 y cerradas de 2, sombra en diagonal y A\*. Mis cruces y tiempos no son idénticos a los suyos; valen para comparar entre sí. «Situación» es una carpeta o pieza con su ruta abierta y solo sus flechas, como en la propuesta. No he probado nada en un navegador.

## Fallos

### 1. Grave: el sitio de cada cosa depende de las flechas que se piden

`colocar(ind, orden, abiertas, ocupa, flechas)` recibe las flechas de la petición: acercan los nodos entre sí y deciden cómo se alinea `back` bajo `front`. A la vez, el apartado 3 dice que si solo cambian las flechas no se recoloca. Las dos cosas juntas dan esto:

- **El mismo `EstadoMapa` tiene dos dibujos.** Abrir una carpeta (sin flechas, Decisión 27) y luego seleccionar conserva la colocación sin flechas. Entrar por un enlace con ese mismo estado, o volver con Atrás, coloca con ellas. Entre ambas, algo se mueve más de 0,5 en **196 de las 202 situaciones**; el mayor desplazamiento de cada una tiene una mediana de 4,5 edificios y un máximo de **25,5**.
- **Con algo seleccionado, abrir otra carpeta** recoloca con las flechas de la selección, y el mapa entero da el salto en ese momento, no al seleccionar.
- **Antes / Después mueve las cosas** (Decisión 14, «en el mismo sitio»). `version` obliga a recolocar y las flechas se filtran por versión. Reservar el hueco de lo que no existía no basta. Con una pieza seleccionada que ya existía, algo se mueve más de 0,5 en **18 de 84** casos, hasta 9,2 (`front/shared/ui/recurso`). Con todo cerrado y todas las flechas, 10,9.
- **Las medidas no son lo que verá la persona**: el apartado 1 dice que son las flechas que «de verdad se pintan al centrar o seleccionar», pero al seleccionar no se recoloca.

Ni `parejasQueCambian` ni los tests lo detectan: miran el lado, no el desplazamiento.

**Arreglo:** `colocar` no recibe las flechas del estado. Recibe siempre todas las relaciones del grafo, de las dos versiones y en la lectura de ejecución, llevadas a lo que se ve. Medido:

| Colocar con… | Cruces, 46 carpetas | Cruces, 156 piezas | Largo, piezas |
|---|---|---|---|
| las flechas de cada situación (propuesta) | 399 | 37 | 3.660 |
| ninguna (lo que pasa al seleccionar) | 463 | 29 | 3.249 |
| **todas, siempre** | 399 | 26 | 4.114 |

No cruza más; las flechas de una pieza salen un 12 % más largas. Cuesta 3 ms como mucho. En las tres vistas de arquitectura sigue habiendo 0 cruces. Añadir un test: mismas `abiertas` y `visibles`, distintas `flechas` o `version` → posiciones idénticas.

### 2. Grave: pasar el ratón por una carpeta abierta cuesta segundos

`resaltar` traza de forma síncrona las flechas del nodo bajo el ratón. El «peor caso» de 177 ms sale de abrir **una** carpeta. Al navegar hay varias abiertas, y para llegar a cualquier pieza el ratón **cruza** los suelos de `front` y de sus carpetas. Con A\*:

| Abierto | Figuras | Peor nodo | Otros |
|---|---|---|---|
| Entrada (`front` y `back`) | 19 | 26 ms | |
| + todo `front/features/territorio` | 39 | `front`: 78 flechas, **674 ms** | `territorio` 320 |
| + `front/api` y `shared/ui` | 60 | `front`: 155 flechas, **2,7 s** | `shared/ui` 1,4 s |
| + todo `back/territorio` | 120 | `front`: **4,0 s** | 12 nodos pasan de 100 ms |

Su A\* puede ser más rápido que el mío, pero no cambia la conclusión. Además, 155 flechas son la maraña que el diseño manda evitar.

**Arreglo**, en este orden:
1. Si el nodo es una carpeta abierta, su extremo es **la propia carpeta**, sin las flechas internas ni las que van a una carpeta que la contiene: una por cada cosa de fuera. Medido en el último caso: de 4,0 s a **242 ms** en el peor nodo (24 flechas como mucho en los cinco más lentos), mediana 13 ms. Hace falta decirlo en `PeticionFlechas` o fijarlo como regla de `juntarFlechas`.
2. Esperar unos 80 ms con el ratón quieto antes de trazar, y guardar los caminos por pareja mientras no cambie la colocación.
3. Medir `medir.ts` también con varias carpetas abiertas; las 215 situaciones no incluyen ninguna así, salvo las vistas.

### 3. Medio: «nunca hay más de 40 rótulos» solo vale en situaciones cómodas

La propuesta dice que pasar de 40 «solo pasa al abrir casi todo». Figuras visibles con `front` y `back` abiertas más **una** zona entera:

| Zona abierta entera | Figuras con rótulo |
|---|---|
| `back/territorio` | **79** |
| `back/trabajador` | 46 |
| `front/features` | 44 |
| `back/shared` | 42 |
| `front/features/territorio` | 39 |

Mirar `back/territorio` es lo normal en esta rama. Al pasar de 40 desaparecen de golpe los nombres de todas las piezas, y **acercarse no los devuelve**, porque el límite cuenta el mapa entero.

**Arreglo:** contar solo lo que cae dentro de la ventana con la cámara actual. `rotular` ya recibe la cámara y el tamaño; es una línea. Entre los «resto», que queden antes los que no son receta ni `igual`. Añadir `back/territorio` entero a las situaciones medidas.

### 4. Medio: `resaltar` no dice qué pasa con los rótulos

Los rótulos evitan flechas y puntas, y las flechas cambian al pasar. Si se recalculan, los nombres saltan con cada movimiento del ratón; si no, la flecha nueva puede tapar un número. La propuesta solo dice que `resaltar` no recoloca, anima ni mueve la cámara. La aceptación 9 pide «sin que se mueva nada». Tampoco se dice cómo sale el rótulo perdido o apagado al pasar, ni dónde está el aviso con las líneas exactas y el estado en palabras que pide el diseño.

**Arreglo:** los rótulos ya puestos quedan **fijos** durante un `resaltar`; las flechas de `resaltar` van debajo de ellos (el orden de pintado ya lo permite). Solo se añade el del nodo señalado, si faltaba, y su aviso. Escribirlo en la API y probarlo en Playwright.

### 5. Medio: `Flecha.tipo` mezcla cosas que se dan a la vez

`'normal' | 'http' | 'ciclo' | 'paso' | 'vuelta' | …` obliga a elegir una. El paso de front a back de «Listado por páginas» es un paso **y** es `http`: pierde el color o el texto que el diseño exige para las `http`. Tampoco hay campo para ese texto (`detalle`), y `cuantas` no lo suple: con `back` cerrado hay 5 relaciones `http`, pero 24 peticiones.

**Arreglo:** `papel: 'relacion' | 'paso' | 'vuelta' | 'acompaña' | 'comparar'`, más `http: string[] | null` (las peticiones juntadas) y `ciclo: boolean`. Quién manda en el color se decide en un solo sitio de `pintar.ts`.

### 6. Medio: los 18 cruces dependen de cómo se llamen las cosas, y `rama.json` cambia los nombres

El orden parte de los `id` ordenados, así que los empates los decide el nombre. Cambiando solo los nombres por otros del mismo largo, y con un repaso de las raíces como el suyo, «todo cerrado» da **de 17 a 24 cruces** en 12 intentos (17 con los nombres reales; 3 de los 12 pasan de 20). Consecuencias:

- «18 frente a 22 de ELK» está dentro de ese margen: lo que se puede decir es «parecido a ELK», no mejor.
- El fichero anónimo de los tests **no tiene el mismo orden que la rama real**: un ajuste puede mejorar uno y empeorar el otro.

**Arreglo:** al anonimizar, conservar el orden alfabético entre hermanos (`a01-…`, `a02-…`) y comprobar que `calcularOrden` da el mismo resultado traducido. Publicar las cifras como margen, con varios juegos de nombres.

### 7. Menor: los topes de medida estorban a los cambios que se esperan

`medir.ts` hace fallar `test-offline-fast` si cruces o largo pasan un 10 % de lo medido. La persona va a cambiar huecos, costes y figuras: agrandar `huecos` sube el largo y rompe el test aunque sea lo que quería. **Arreglo:** que solo fallen las reglas de verdad (nada pisa un edificio, ningún número tapado, ninguna pareja cambia, misma posición con distintas flechas). Cruces y largo se imprimen junto a los anteriores, con un tope muy holgado.

### 8. Menor: detalles de la API sin cerrar

- `pulsar-paso` da un número, pero un rótulo puede ser «1 · 4» o «3–8». Hay que decir cuál se manda y si empieza en 0 o en 1, igual que `pasoActual`. Propuesta: la posición en `pasos`, desde 0; con varios, el siguiente al actual dentro del grupo.
- `oculta` no define cómo se combina con `grupos`: con `a: ["X"]`, ¿el filtro mira la relación o el camino entero por lo escondido? Propuesta: se calculan primero los caminos entre piezas visibles y luego se filtra por sus extremos visibles.
- `cargar(grafo, orden?)` mete en la API pública un parámetro que es «para los tests», y los tests pueden llamar a `colocar` con el orden que quieran. Sobra.

## Cifras comprobadas

| Afirmación | Resultado |
|---|---|
| elkjs, 1.496 KB y 451 KB con gzip | **Cierto**: 1.496.469 y 451.185 bytes (0.12.2, esbuild) |
| ELK más repaso, 2,1 s | Parecido: 2,5 s. Sin repaso, 0,35 s: lo caro es el repaso, como dice |
| Orden propio, unos 15 ms | **Cierto**: 16 ms en Node, en frío y sin el repaso de las raíces |
| Cruces parecidos a ELK | **Cierto**: cerrado, 17 frente a 20 con `orden.json`; carpetas, 399 frente a 356; piezas, 37 frente a 25 |
| `controller → usecase → domain → persistence` | **Cierto**, también con mi versión |
| Peor trazado, 177 ms | **Solo con una carpeta abierta** (fallo 2) |
| Más de 40 rótulos, solo con casi todo abierto | **Falso** (fallo 3) |

No he comprobado los rótulos perdidos, los tejados tapados, el tiempo de pintado, los 808 nodos ni las 66 parejas que cambian en vertical.

## Lo que conviene conservar

- **Quitar ELK** y calcular el orden en la página, síncrono, dentro de `cargar`. Ahorra 1,5 MB, el «Calculando…» y que `Orden` entre en el contrato.
- `capas(ids, aristas)` como único punto que se cambia si se quiere otro algoritmo.
- Funciones puras por fichero, `Escena` como datos sueltos y un solo `ajustes.ts`. La tabla «la persona pide… se toca».
- La **sombra exacta en diagonal**: es correcta con esta proyección y elimina el recorte a 1,6.
- Todo el suelo en `z = 0` con el grosor hacia abajo.
- `flechas.grupos`, `encuadrar()`, `Aviso` por variantes y la idea de `resaltar` separado del estado.
- Rehacer el SVG entero en cada pintado, y comparar el `id` al pulsar y al soltar.
- `medir.ts` con las mismas funciones que la página, y decir claro lo que no se ha comprobado.
