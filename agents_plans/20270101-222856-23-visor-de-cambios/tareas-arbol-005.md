---
description: Fase 5 del árbol de human-code - marcar como revisado lo ya visto, recordarlo en el navegador hasta que el fichero cambie, contar lo que queda y el repaso final de la app.
---

# Fase 5 · Revisado

Deja a la persona saber qué ha visto ya y qué le queda, también si cierra la página y vuelve otro día.

- [ ] Recordar lo revisado en el navegador
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  `APP/core/revisado/`, un servicio como `carpetas-ocultas-service.ts`: la misma tolerancia a fallos, y vuelve a leer lo guardado antes de escribir. Clave `human-code.revisado`, con la forma `{ [comparacion.titulo]: { [ruta del fichero]: huella } }`.

  - **La huella** sale del texto de antes y del de ahora, con una función propia, pura y síncrona, de 53 bits o más. No `crypto.subtle`: es asíncrona y no es seguro tenerla con `file://`. `null` y el texto vacío dan huellas distintas.
  - **Se guarda fichero a fichero**, aunque se marque la fila entera: marcar una fila guarda los ficheros de la pieza que han cambiado, sin sus tests. Si ninguno ha cambiado, porque solo se ha renombrado, todos.
  - **Una fila está revisada** si todos esos ficheros tienen guardada su huella de ahora. Si uno cambia, la fila vuelve a salir pendiente.
  - No se borra lo de otras ramas ni lo de ficheros que esta página no tiene.

  Las cuentas son una función pura: revisadas y total de la rama, y cuántas quedan en cada carpeta. **Cuentan todas las piezas del grafo que se enseña cuyo estado no es `igual`**, también las borradas, las que quita un filtro o una carpeta oculta y las que no son del recorrido elegido.

  Tests: 80 al abrir y 92 con «Implementaciones»; lo marcado se conserva al cambiar ese check en los dos sentidos; un fichero que cambia; dos ramas; dos páginas abiertas a la vez; y el navegador que no deja guardar. Hecha cuando pasan.

- [ ] Enseñar lo revisado en el árbol y en el panel del código
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  Como el dibujo 2 de [revisado.png](diseno-arbol/revisado.png), con el ✓ en verde.

  - **Casilla «Revisado»** arriba del panel del código, con `hc-check`, a la altura de las pestañas. Marca la fila entera, sea cual sea la pestaña. No sale en una fila sin cambios, en una carpeta ni sin nada seleccionado. Al marcarla, la selección no cambia.
  - **Una fila revisada** se apaga, nombre e icono, y lleva un ✓ verde en lugar de las líneas. Su flecha y su número no se apagan.
  - **Una carpeta** dice al final «quedan 3». Cuando no queda nada, se apaga y lleva el ✓. Una que no tiene nada cambiado no dice nada.
  - **Encima del árbol**, y debajo de la lista si la hay, «12 de 80 revisados». No se desplaza con el árbol. Es un `role="status"`.
  - El verde del ✓ no puede confundirse con la flecha de «lo que usa»: los separan el sitio y la forma. Lo apagado se sigue leyendo, con 4,5 de contraste en el nombre.

  Tests de cada punto. Hecha cuando pasan.

- [ ] Probar lo revisado en el navegador
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  En `human-code/lib/app/tests/navegador/`: marcar apaga la fila y baja lo que queda en todas las carpetas de encima; al recargar sigue marcada; con el mismo grafo y un fichero cambiado, vuelve a salir pendiente (con `datos`, en el mismo contexto del navegador); los filtros y los recorridos no cambian el total; y desmarcarla la devuelve. Hecha cuando pasan, mirando que no son 0.

- [ ] Comprobar que la fase funciona y repasar la app entera
  Lanzar desde la raíz `just build` y `just test-offline-fast`, y desde `human-code/lib`, `node --test 'app/tests/navegador/*.test.ts'`: todo acaba bien.

  Construir el ejemplo en una carpeta temporal y **usarlo** a 1600×900 y a 1280×800, como lo haría quien revisa: «Qué mirar», un recorrido, una pantalla, seguir unas flechas con la chincheta puesta, filtrar, ocultar una carpeta, marcar varias filas y recargar. Repasar uno a uno los puntos de [diseno-arbol.md](diseno-arbol.md) y las [decisiones](tareas-arbol.md#decisiones) de este plan, y arreglar lo que no se cumpla.

  Además: nada de la app, sus estilos o sus tests nombra el visualizador, un edificio, la altura, «Antes / Después» ni el diálogo de código; no quedan componentes, tokens ni iconos sin uso; y la consola no da ningún error. Borrar lo temporal y decir en el informe lo que no se haya podido comprobar.

- [ ] Actualizar la wiki con lo revisado y repasarla entera
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 5 de [Documentación](tareas-arbol.md#documentación). Después, leer entera la parte de human-code de la wiki contra el código: `app.md`, `grafo.md`, `plantilla.md`, `glosario.md`, `ADR.md` y sus líneas de `index.md`. Hecha cuando lo que afirma se ve en el código y todos sus enlaces llevan a algo.
