---
description: Fase 2 del árbol de human-code - las flechas de color que dicen quién usa a quién y la chincheta que las fija.
---

# Fase 2 · Flechas y chincheta

Deja a la vista, al seleccionar un fichero o una carpeta, lo que usa y quién lo usa, y permite fijarlo mientras se mira otra cosa.

- [ ] Escribir la función que dice qué flecha lleva cada fila
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  En `VISOR`, una función pura que recibe el árbol del grafo que se enseña, las piezas visibles, las carpetas abiertas, de quién son las flechas (`id` de una pieza o carpeta) y los dos filtros, y da un mapa de fila a `usa`, `usado` o `ambas`.

  - Las relaciones de una carpeta son las de todas sus piezas con lo de fuera. Las de dentro entre sí no cuentan.
  - Solo relaciones con `en` distinto de `antes`. Se lee como dependencia: `de` usa a `a`. El `flujo` no se mira.
  - La flecha va en la pieza relacionada, si se ve su fila, o en **la carpeta cerrada más alta** que la contiene. Una carpeta abierta no lleva flecha: la llevan sus hijos. Si dentro de una cerrada hay de las dos clases, `ambas`.
  - Una pieza que no se ve no da flecha a nadie, tampoco a su carpeta cerrada.
  - La fila de lo seleccionado o fijado no lleva flecha. Si está dentro de una carpeta cerrada, esa carpeta tampoco: enseña la 📌 o nada.

  Tests con grafos pequeños para cada regla y, con el ejemplo, `municipio` seleccionada: `front/api` y `front/shared/ui` cerradas llevan `usa`; `front/app`, `usado`; y `provincia`, `ambas`. `front/util` no lleva nada al abrir, aunque en [flechas.png](diseno-arbol/flechas.png) sí, porque lo que se usa de ella no ha cambiado: lleva `usa` al marcar «Sin cambios». Hecha cuando pasan.

- [ ] Pintar las flechas y devolver su panel
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  - La flecha va en el hueco que ya está reservado, pegada a la izquierda del icono: `→` verde, `←` morada y `↔` mitad verde y mitad morada. Tokens nuevos en `_variables.scss`, de partida `#15924f` y `#8b2fd6`. El trazo es grueso, para que el color se vea de lejos. Al seleccionar no se mueve nada.
  - El nombre accesible de la fila lo dice: «lo usa municipio», «usa a municipio» o «se usan los dos».
  - `panel-flechas` vuelve a la página. «Lo que usa» y «Quién lo usa» llevan delante la muestra de su flecha, como leyenda. **Al abrir, los dos están marcados**: cambia `FILTROS_AL_ABRIR`.

  Tests del panel, de la fila y de los dos filtros. Hecha cuando pasan.

- [ ] Poner la chincheta
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  El visor guarda además lo fijado, como mucho uno. Las flechas son las de lo fijado o, si no hay, las de lo seleccionado. El código y la selección no dependen de la chincheta.

  - **En el hueco de la flecha de la fila seleccionada** sale una chincheta apagada (icono `keep`). Al pulsarla se fija esa fila, y pasa a verse encendida (`keep-fill`). Pulsar la encendida la suelta, esté o no seleccionada su fila. Entonces las flechas son las de lo seleccionado en ese momento.
  - Con algo fijado, la fila seleccionada, si es otra, enseña su flecha si la tiene y, si no, la chincheta apagada, que al pulsarla cambia lo fijado. Para fijar una que tiene flecha hay que soltar antes la otra.
  - Es un botón con nombre («Fijar las flechas de municipio», «Soltar…»). Se llega a él con el tabulador desde el árbol y se pulsa con Intro o Espacio, sin que cambie la selección.
  - **Si la fila fijada sale del árbol**, por un filtro, una carpeta oculta o el menú, se suelta. Si solo está dentro de una carpeta cerrada, sigue fijada y la más alta de las cerradas enseña la 📌, que también la suelta.
  - Al cambiar «Implementaciones», una implementación fijada pasa a su interfaz, igual que la seleccionada.

  Tests de cada caso. Hecha cuando pasan.

- [ ] Probar las flechas en el navegador
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  En `human-code/lib/app/tests/navegador/`: seleccionar saca las flechas y los dos filtros las quitan; al abrir una carpeta con flecha, pasa a sus hijos; ninguna fila cambia de sitio al seleccionar (comparar las posiciones); con la chincheta puesta, seleccionar otra cosa no cambia las flechas, y al quitarla sí; elegir un recorrido que no tiene lo fijado la suelta; y poner y quitar la chincheta solo con el teclado. Hecha cuando pasan, mirando que no son 0.

- [ ] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`, y desde `human-code/lib`, `node --test 'app/tests/navegador/*.test.ts'`: todo acaba bien.

  Construir el ejemplo en una carpeta temporal y **mirar**, a 1600×900, `municipio` seleccionada con `provincia` y `util` cerradas y abiertas, y lo mismo con la chincheta puesta en ella y otra fila seleccionada. Entre muchas flechas verdes, la morada se encuentra de un vistazo, y ninguna se confunde con un estado. Borrar lo temporal.

- [ ] Actualizar la wiki con las flechas
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 2 de [Documentación](tareas-arbol.md#documentación). Hecha cuando lo que afirma se ve en el código.
