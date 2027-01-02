---
description: Fase 4 del árbol de human-code - «Qué mirar», las vistas con pasos y las pantallas como una misma lista encima del árbol, con sus números, sus líneas en ocre y la ventana «Todo seguido».
---

# Fase 4 · Recorridos

Deja «Qué mirar», los recorridos y las pantallas con la misma forma: una lista encima del árbol que lleva al código, y una ventana con todos los trozos seguidos.

En esta fase, «recorrido» es cualquiera de los tres.

- [ ] Dar líneas a los avisos del ejemplo
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  Añadir `codigo` a los avisos en `human-code/example/vistas.json` **y** en `grafo.json`, iguales en los dos:

  | Aviso | `fichero` | Líneas |
  |---|---|---|
  | 1, «Las tres carpetas se necesitan…» | `banco/front/src/app/features/territorio/provincia/dialogos/provincia-detalle/provincia-detalle.ts` | `desde` y `hasta` 118, la de `this.municipioDetalle.open(` |
  | 2, «municipio-listado no sigue la receta» | `banco/front/src/app/features/territorio/municipio/paginas/municipio-listado/municipio-listado.ts` | De 37 a 38, `pagina` y `recurso` |
  | 3, «shared/ui cambia para todos» | Ninguno | Se queda sin `codigo` |

  Sin `marca`. Antes, copiar los dos ficheros a una carpeta temporal; se escriben con Python, como dice el [contexto](tareas-arbol.md#lo-que-se-ha-visto-en-el-código), y se comprueba contra la copia que solo han cambiado esos dos avisos. Hecha cuando pasan los tests del escáner (`test_ejemplo.py` valida las líneas y que los dos coincidan).

- [ ] Escribir la función que da los elementos de un recorrido
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  En su propia carpeta, `APP/features/mapa/componentes/recorrido/`, una función pura que convierte lo elegido en el menú en `{nombre, elementos, piezas}`. Cada elemento lleva su número, desde 1; su título; su texto, si lo tiene; el nodo al que lleva, y sus líneas, si las trae.

  | Elegido | Elementos | Nodo |
  |---|---|---|
  | «Qué mirar» | Los `avisos`, en su orden: `titulo` y `texto` | La pieza que tiene el fichero de sus líneas; sin líneas, el primero de `nodos` |
  | Una vista con pasos | Sus `pasos`, con su `frase` | La pieza que tiene el fichero de sus líneas; sin líneas, `a` |
  | Una pantalla | Sus `visibles`: primero la `raiz` de su pantalla, después los nodos de sus zonas, en su orden y sin repetir, y después el resto, por nombre. El título es el nombre de la pieza | La pieza |

  - **Las líneas de un elemento que van en ocre**: las del rango que contienen la `marca` o, si no hay marca, todas.
  - `piezas` es a lo que se reduce el árbol: los `visibles` de la vista y las piezas de sus elementos. En «Qué mirar», las piezas de los `nodos`, con todo lo que llevan dentro las carpetas, y las de sus líneas.
  - Sale del grafo que se enseña: fundido, el nodo es la interfaz, que lleva los ficheros de sus implementaciones.
  - Ningún elemento se pierde por un filtro.
  - Los números que lleva cada fila del árbol: los de los elementos de esa pieza o carpeta y, en la carpeta cerrada más alta, los de todo lo que esconde. Con varios, «3 · 4», y «3–5» si son tres o más seguidos.

  Tests con las 13 vistas y los avisos del ejemplo, con las implementaciones juntas y separadas: todos los números salen siempre en alguna fila si no hay filtros. Y «Padre e hijos», cuyo paso 1 va en `provincia-detalle`. Hecha cuando pasan.

- [ ] Agrupar el menú y añadir «Qué mirar»
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  En `opciones-menu.ts`: «Todo el código» y «Qué mirar» (solo si hay avisos) y, debajo, los grupos «Arquitectura», «Recorridos» y «Pantallas», por el `grupo` de cada vista y en el orden del JSON. Un grupo sin vistas no sale. «Todo el código» sigue siendo lo que se ve al abrir.

  `menu-lateral` pinta hoy cada opción con hijas como un botón: hay que poder poner un **título que no se pulsa**, que da nombre a su grupo. «Qué mirar» lleva un `id` que no puede coincidir con el de una vista. Hecha cuando pasan los tests del menú y de la página.

- [ ] Poner la lista encima del árbol, con sus números
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  Un componente en `componentes/recorrido/`, como la parte 1 de [todo-seguido.png](diseno-arbol/todo-seguido.png) y, para «Qué mirar», la 1A de [recorridos.png](diseno-arbol/recorridos.png). En «Todo el código» no sale.

  - Arriba, el nombre, un botón para plegarla y el control **«Paso a paso» / «Todo seguido»**, que hace algo desde la tarea siguiente: hasta entonces no se pone. Plegada, queda solo la línea de arriba. Al elegir otro recorrido sale desplegada.
  - Cada elemento es un botón con su número en un círculo, su título y, en «Qué mirar», su texto debajo. El elegido va en ocre y con el círculo lleno, con `aria-current="step"`.
  - **Alto máximo**, un 40 % de la columna; lo demás se desplaza por dentro, y el elegido siempre queda a la vista.
  - Fondos ocre, con tokens nuevos: de partida, lista `#fff8d6`, elegido `#ffe08a` y línea de código `#fff3b8`.

  **Elegir un recorrido** reduce el árbol a sus `piezas`, menos lo que quiten los filtros, sin abrir ni cerrar carpetas ni elegir ningún elemento. Los números salen en el hueco reservado de cada fila, a la vez que las flechas.

  **Pulsar un elemento**: abre las carpetas que llevan a su nodo, lo selecciona y desplaza el árbol hasta él. Si un filtro o una carpeta oculta lo quita, **su fila sale igualmente mientras esté elegido**, sin cambiar el filtro. A la derecha:

  | El elemento | Qué sale |
  |---|---|
  | Con líneas | La pestaña de su fichero, en «Fichero entero», desplazada hasta las líneas en ocre, que quedan hacia el centro. En «Solo lo que cambia», el ocre se ve si la línea no está plegada |
  | Sin líneas, de una pieza | Lo mismo que al seleccionarla en el árbol; si no ha cambiado, su código directamente, sin el enlace |
  | Sin líneas, de una carpeta | El texto de siempre para una carpeta |

  Seleccionar después otra fila del árbol quita el elemento elegido y el ocre. Pulsar otra vez el mismo elemento vuelve a llevar a su línea. `hc-codigo` y el diff reciben qué líneas van en ocre, y el lector de pantalla también lo sabe. La barra de estado dice el número y el título del elegido.

  Tests de cada caso. Hecha cuando pasan.

- [ ] Crear la ventana «Todo seguido»
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  Se añade el control a la lista. «Todo seguido» abre un diálogo con el marco de `shared/ui/componentes/dialogo`, como la parte 2 de [todo-seguido.png](diseno-arbol/todo-seguido.png). Arriba, el nombre y «9 pasos · 9 ficheros» («3 avisos», «30 ficheros» en una pantalla). Al cerrarlo, con la ✕, Escape o pulsando fuera, el control vuelve a «Paso a paso», el foco vuelve a él y lo demás está como estaba.

  Todos los elementos van uno debajo de otro, cada uno con su número, su título, su texto si lo tiene y el nombre de su fichero, con la ruta en el `title`:

  - **Con líneas**: su rango con 3 líneas más a cada lado, hasta donde llegue el fichero, con sus números y las líneas en ocre. Se colorea el fichero entero y después se recorta: un trozo suelto se colorea mal.
  - **Sin líneas, de una pieza**: todos sus ficheros enteros, cada uno con su nombre. De uno borrado, el de antes.
  - **Sin líneas, de una carpeta**: solo el título y el texto.

  Desde la ventana no se salta a ningún fichero. **Una pantalla puede llevar 30 piezas enteras**: la ventana se abre sin esperar a colorearlas todas, y cada fichero se colorea al acercarse a la vista. «Municipios» abre en menos de un segundo.

  Tests con «Filtrar municipios», «Qué mirar» (dos con líneas y uno solo con texto) y «Municipios». Hecha cuando pasan.

- [ ] Probar los recorridos en el navegador
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  En `human-code/lib/app/tests/navegador/`: el menú con sus grupos; elegir un recorrido reduce el árbol y no abre nada; pulsar cada paso de «Filtrar municipios» deja a la vista su fila y su línea en ocre; en «Menú», pulsar uno sin cambios enseña su código y su fila con «Sin cambios» sin marcar, y al seleccionar otra, esa fila se va; cada vista tiene todos sus números con las implementaciones juntas y separadas; plegar la lista; «Todo seguido» en los tres casos y sus tres formas de cerrar. Todo el recorrido se puede hacer con el teclado. Hecha cuando pasan, mirando que no son 0.

- [ ] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`, y desde `human-code/lib`, `node --test 'app/tests/navegador/*.test.ts'`: todo acaba bien.

  Construir el ejemplo en una carpeta temporal y **mirar**, a 1600×900 y a 1280×800, comparando con los dibujos: «Qué mirar», «Filtrar municipios» en el paso 6 y «Municipios», cada uno con su «Todo seguido». Con la lista de 30, al árbol le queda sitio. El ocre de una línea no se confunde con lo cambiado del diff. Borrar lo temporal.

- [ ] Actualizar la wiki con los recorridos
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 4 de [Documentación](tareas-arbol.md#documentación). Hecha cuando lo que afirma se ve en el código.
