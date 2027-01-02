---
description: Fase 3 de la app de human-code - los seis paneles de filtros, el árbol de carpetas ocultas que se recuerda en el navegador y la barra de estado con «Ver todo».
---

# Fase 3 · Los filtros y la barra de estado

Deja la pantalla completa menos las interfaces fundidas y el código: cada filtro cambia el mapa, y la barra dice en todo momento qué se está viendo.

- [✅] Hacer los controles de los filtros
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En `shared/ui/`, sobre los controles de Material y sin nada del grafo:

  - `check`: etiqueta, marcado (`model`), apagado, y sitio para una muestra de color y un número a la derecha.
  - `grupo-radios`: opciones `{ valor, nombre, apagada?, nota? }` y el elegido (`model`). En fila o en columna.
  - `arbol-checks`: un árbol de `{ id, nombre, hijas }` que se abre y se cierra, con un check en cada nodo. Recibe los marcados y avisa al marcar o desmarcar uno. **Lo que está dentro de uno marcado sale marcado, apagado y tachado**, y no está en la lista de marcados. Con el teclado, como `mat-tree`.

  Tamaños y separación, los de la imagen: son controles pequeños, para que quepan los seis paneles. Tests de cada uno; del árbol, sobre todo lo de dentro de uno marcado y desmarcarlo después. Hecha cuando pasan.

- [✅] Hacer los paneles de estado, versión, flechas, altura y Java
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En `features/mapa/componentes/`, un componente por panel, según la tabla de [Los filtros](diseno/3-app.md#los-filtros). Cada uno recibe su parte de `Filtros` y avisa del cambio; quien guarda es la página.

  - **Estado**: con el `nombre` y el `color` del JSON, en su orden. El número es el de todas las piezas de ese estado en el grafo que se enseña, y no baja al filtrar. «Borrado» solo sale si hay alguna. La muestra de color lleva el borde de ese estado en los rótulos (`BORDE`): como solo el visor puede importar el visualizador, lo da un fichero de `visor/`.
  - **Altura**: «Líneas cambiadas», y apagadas «Todas las líneas», «CC» y «CRAP», con «más adelante».
  - **Java**: el check «Implementaciones», **apagado y marcado, con «más adelante»**, hasta la fase 4. Así dice la verdad: hoy salen todas.

  Tests: lo que avisa cada panel y los números del ejemplo con «Implementaciones». Hecha cuando pasan y cada uno cambia el mapa.

- [✅] Ocultar carpetas y recordarlas
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  El panel «Ocultar carpetas», con «Lo marcado no sale nunca» y el árbol de las carpetas del grafo, con los nombres y el orden de `crearArbol`. Al abrir, desplegado hasta las hijas de las raíces. El (✕) de una carpeta del mapa la marca aquí y despliega el árbol hasta ella.

  Se guardan en `localStorage`, en **una sola clave para todas las páginas**, desde un servicio de `core/`:

  - Al leer, los `id` que esta página no tiene no cuentan ni salen en la barra, **pero se conservan al guardar**: son de otra rama o de otro proyecto.
  - Si se marca una carpeta que tiene dentro otras marcadas, estas siguen en la lista, y al desmarcar la de arriba siguen ocultas.
  - Lo guardado puede ser cualquier cosa, y leer o escribir puede fallar: entonces se empieza sin ninguna y la app sigue, sin errores en la consola.
  - Los demás filtros no se guardan.

  Tests: un `id` que no existe se conserva, un valor roto, un navegador que no deja guardar, y una marcada dentro de otra. Hecha cuando pasan.

- [✅] Hacer la barra de estado
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  Una función pura del visor saca el `ResumenMapa`, y `barra-estado` lo enseña como en [La barra de estado](diseno/3-app.md#la-barra-de-estado): «**11** de 156 ficheros · Altura total: **616** líneas · **18** de 46 carpetas expandidas · **2** carpetas ocultas» y, a la derecha, «Vista: **nombre**». Los números del texto son de la imagen, no del ejemplo.

  - **Ficheros que se ven**: los que no quita la vista ni un filtro, **aunque su carpeta esté cerrada**. El total y los que se ven cuentan solo piezas que existen en la versión que se mira.
  - **Líneas**: `mas` más `menos` de esos ficheros.
  - **Carpetas expandidas**: las abiertas que salen en el mapa, contando que una abierta dentro de una cerrada no sale. El total, todas las carpetas del grafo.
  - **Ocultas**: las marcadas por la persona que existen en esta página, no las de dentro.
  - Con un paso marcado, su número y su frase. Si no caben, se corta la frase, con el texto entero en el `title`.
  - Singular y plural bien escritos, y los miles con punto.
  - Un botón **«Ver todo»**, con su icono, junto al nombre de la vista: llama a `encuadrar()` del visor.

  Tests: los números de [la tabla](tareas-3-app.md#números-del-ejemplo) con «Implementaciones», que abrir una carpeta solo cambia las expandidas, «Antes» con borradas y nuevas, y los singulares. Hecha cuando pasan.

- [✅] Probar los filtros en el navegador
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En `app/tests/navegador/`: cada estado quita y pone sus piezas; «Antes» no mueve nada de sitio; «Quién lo usa» cambia las flechas de lo seleccionado; marcar una carpeta la quita del mapa en todas las vistas y, al recargar, sigue oculta; el (✕) del mapa la marca en el panel; los filtros se quedan al cambiar de vista; «Ver todo» vuelve tras arrastrar y tras (◎); pulsar un paso saca su frase, y el fondo la quita.

  Hecha cuando pasan, mirando que no son 0.

- [✅] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`, y desde `human-code/lib`, `node --test '*/tests/navegador/*.test.ts'`: todo acaba bien.

  Construir el ejemplo en una carpeta temporal y **compararlo** con [app-pantalla.png](diseno/referencias/app-pantalla.png) a 1600×900, en «Listado por páginas»: misma disposición, colores y tamaños. A 1280×800 los filtros se alcanzan todos. Usarlo solo con el teclado: se llega a cada control y se ve dónde está el foco. Borrar lo temporal.

- [✅] Actualizar la wiki con los filtros
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 3 de [Documentación](tareas-3-app.md#documentación), en `app.md`. Quitar que no se pueden cambiar los filtros, y decir que «Implementaciones» aún no funciona. La wiki no cita los planes. Hecha cuando lo que afirma se ve en el código.
