---
description: Fase 1 del árbol de human-code - el árbol de carpetas y ficheros en el centro de la app, los colores para fondo claro y el borrado del visualizador y de los paneles de versión y altura.
---

# Fase 1 · El árbol sustituye al mapa

Deja un árbol de carpetas y ficheros donde estaba el mapa, con el menú, los filtros y las carpetas ocultas funcionando. El código sigue en su diálogo, con el segundo clic. Los recorridos se eligen y reducen el árbol, pero sus pasos no se ven hasta la fase 4, y las flechas no vuelven hasta la 2.

- [ ] Escribir las funciones que deciden qué filas tiene el árbol
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  En `VISOR`, funciones puras en ficheros nuevos, sin tocar aún el visor ni el mapa, que siguen funcionando:

  - **Qué piezas se ven**: las de la vista (`visibles`), o todas, menos las de un estado sin marcar y las de una carpeta oculta. Las `borrado` se ven siempre que su estado esté marcado. Una carpeta sale si le queda alguna pieza visible dentro.
  - **Las filas**, a partir del grafo que se enseña (fundido o no), lo visible y las carpetas abiertas: `id`, padre, nivel, nombre, clase de icono, estado, líneas y si está abierta. Entre hermanos, primero las carpetas y después los ficheros, cada grupo por orden alfabético con `localeCompare` en español.
  - **Clase de icono**: carpeta; componente, si su `tipo` es `pagina`, `dialogo` o `componente`; interfaz, si alguna relación `implementa` apunta a ella en el **grafo original**; y si no, fichero.
  - **Estado de una carpeta**, con todas las piezas que lleva dentro, se vean o no: `nuevo` si todas son `nuevo` o `receta`; `igual` si todas lo son; `borrado` si todas lo son; si no, `cambiado`.
  - **Líneas**: «+59 −32», solo la cifra que no sea cero, y nada si las dos lo son. Solo en los ficheros.

  Tests, con el ejemplo (80 piezas visibles al abrir, 92 con «Implementaciones»; `front/features/territorio/municipio` sale como nueva y `front/shared/ui` como cambiada) y con `grafo/tests/minimo.json` para lo borrado. Hecha cuando pasan.

- [ ] Crear el componente árbol en shared/ui
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  `APP/shared/ui/componentes/arbol/`, selector `hc-arbol`, con `mat-tree`. No sabe nada de human-code: recibe las filas (`id`, hijas, nivel, texto para buscar al teclear y nombre accesible), las desplegadas (`model`) y la seleccionada, avisa de la pulsada, y pinta cada fila con una plantilla que le da quien lo usa. El modelo es `arbol-checks`, que **no se toca**: de él salen la sincronización de lo desplegado y el teclado.

  - El triángulo abre y cierra **sin seleccionar**. Pulsar en cualquier otro sitio de la fila, Intro y Espacio avisan de la pulsada.
  - Una sola parada del tabulador, `aria-selected` en la seleccionada, y flechas, Inicio, Fin y teclear para buscar.
  - Un método `mostrar(id)` desplaza lo justo para que se vea esa fila.
  - Un botón dentro de una fila no dispara la pulsación de la fila, ni con el ratón ni con el teclado. Hace falta para la chincheta.

  Tests con Vitest de todo lo anterior. Hecha cuando pasan.

- [ ] Poner los colores de los estados para fondo claro
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  En `human-code/example/grafo.json`, `estados`, cambiar solo los valores de `color`: nuevo `#f99b1c`, cambiado `#2f9be6`, receta `#7d92aa`, igual `#c3cbd8` y borrado `#d9485f`. Los mismos en `human-code/lib/grafo/tests/minimo.json`. Antes, copiar los ficheros a una carpeta temporal; se escriben con Python, como dice el [contexto](tareas-arbol.md#lo-que-se-ha-visto-en-el-código), y se comprueba contra la copia que no ha cambiado nada más.

  Buscar quién más lleva los colores de antes escritos (`codigo-service.spec.ts`, `texto-sobre.spec.ts` y `_variables.scss`) y cambiar lo que dependa de los datos; los tokens del diff se cambian en la fase 3. Es normal que el mapa, que se quita en la tarea siguiente, se vea peor. Hecha cuando pasan `just build` y los tests de la app, de `human-code/lib` y del escáner.

- [ ] Cambiar el mapa por el árbol en la página
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  `hc-visor` pasa a pintar `hc-arbol` con las filas de la primera tarea. Conserva sus entradas y su salida `abrirCodigo`, y el `resumen`; desaparecen `ocultarCarpeta` y `encuadrar`.

  - **Una fila**, de izquierda a derecha: triángulo, hueco del número (vacío hasta la fase 4), hueco de la flecha (vacío hasta la fase 2), icono, nombre y, a la derecha y en gris, las líneas. **Los huecos están reservados desde ahora**: nada se mueve cuando se llenan. El icono lleva el color del estado. Lo borrado, con el nombre en rojo y tachado. Como el dibujo 6 de [flechas.png](diseno-arbol/flechas.png).
  - **Iconos**, en `core/iconos/iconos.ts`: `folder-fill` y `draft-fill` de Material Symbols; para el componente, uno con `<>`; para la interfaz, un SVG propio con una «I» dentro de un círculo. Los dos últimos, como en [revisado.png](diseno-arbol/revisado.png).
  - **Clics**: pulsar un fichero lo selecciona; pulsar el ya seleccionado abre su código en el diálogo de ahora, también con Intro. Pulsar una carpeta la selecciona y, si está cerrada, la abre; pulsarla otra vez no la cierra.
  - **Al abrir la página** están abiertas solo las raíces. **Al cambiar de opción en el menú no se abre ni se cierra nada**, y se quita lo seleccionado. Un filtro conserva las dos cosas; si lo seleccionado deja de verse, se deselecciona.
  - **Al cambiar «Implementaciones»**, `pasar-a-otro-grafo.ts` sigue conservando lo abierto y lo seleccionado. Ya no abre las carpetas de la vista.
  - **Estado que guarda el visor**: carpetas abiertas y seleccionado. Fuera `bajoElRaton`, `encuadre` y `pasoActual`. `estado-mapa.ts` y `responder.ts` se borran o se quedan en lo que siga haciendo falta.
  - **Filtros**: fuera `version` de `Filtros` y los paneles `panel-version` y `panel-altura`, con `grupo-radios`, que se queda sin uso. `panel-flechas` se quita de la página hasta la fase 2, sin borrarlo. `panel-estado` deja de usar `BORDE`: la muestra es un cuadro con el color, y se borra `borde-estado.ts`. El diálogo de código pasa a mirar siempre la versión de ahora.
  - **Barra de estado**: fuera «Ver todo», con su icono, y la altura total. Cuenta también lo borrado. El hueco de la frase del paso se queda, vacío hasta la fase 4.
  - **Anchos**: la columna del árbol mide 340 px. En esta fase el resto del centro queda vacío, con el fondo de la página.

  Repasar los `.spec.ts` de `VISOR`, los paneles, la barra y `mapa.spec.ts`: lo de cámara, versión y dibujo se quita; lo demás se conserva, comprobándolo en el árbol. `fundir.ts` no cambia, pero su test usa funciones que sí. Hecha cuando pasan `just build` y los tests de la app, y ningún fichero de `app/src` importa el visualizador.

- [ ] Borrar el visualizador
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  Borrar `human-code/lib/visualizador/` entera, `mapa-en-jsdom.apoyo.ts` y lo que nadie use ya. Como no está en git, copiarla antes a una carpeta temporal y decir la ruta en el informe. Además:

  - `human-code/lib/tsconfig.json`: quitar `visualizador` de `include`. `human-code/lib/app/tsconfig.json`: sus comentarios lo nombran; las opciones siguen haciendo falta para `grafo/`.
  - `human-code/lib/package.json`, `pnpm-lock.yaml` y `pnpm-workspace.yaml`: quitar `esbuild`, que solo lo usaba un test suyo. El fichero `pnpm-workspace.yaml` no se borra. `human-code/lib/.gitignore`: `salida/` se queda sin uso.
  - `scripts/test-offline-slow.sh`: mirar solo los tests de navegador de la app, y seguir fallando si no hay ninguno.
  - `_variables.scss`: el comentario que pide que el fondo sea el del mapa.

  Buscar `visualizador`, `esbuild`, `isométric`, `edificio` y `altura` en `human-code/`, `scripts/` y `justfile`, sin `node_modules`, `plantilla.html` ni `example/`, y corregir lo que quede mal. Los tests de navegador que dependían de él se arreglan en la tarea siguiente. Hecha cuando `just build` pasa.

- [ ] Rehacer los tests de navegador con el árbol
  Sigue las [reglas de todas las tareas](tareas-arbol.md#reglas-de-todas-las-tareas).

  En `human-code/lib/app/tests/navegador/`. `apoyo.ts` deja de buscar en el SVG: se busca una fila por su `id`, y las funciones de pulsar, abrir carpetas y saber qué filas se ven van sobre el árbol. Fuera `puntoLibre`, `arrastrar`, `apartar` y `data-animando`. Siguen `probar`, `elegir`, `accionar`, `dialogo` y `textoCompleto`.

  - **Se quitan** los de cámara, «Ver todo», «Antes», el (✕), el número de un paso y las flechas. Los dos últimos vuelven en las fases 4 y 2.
  - **Se adaptan** los de arranque, carpetas ocultas, estados, implementaciones, menú, pestañas y diff.
  - **Nuevos**: al abrir se ven solo las raíces y sus hijas, sin nada sin cambios; marcar «Sin cambios» las saca; el triángulo no selecciona; elegir un recorrido reduce el árbol y no abre ni cierra carpetas; lo borrado sale tachado (con `minimo.json`); y el árbol se recorre entero con el teclado.

  Hecha cuando pasan, mirando que no son 0.

- [ ] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`, y desde `human-code/lib`, `node --test 'app/tests/navegador/*.test.ts'`: todo acaba bien.

  Construir el ejemplo en una carpeta temporal con `human-code/lib/escaner/construir.py` y **mirarlo** a 1600×900 y a 1280×800: «Todo el código» con `front/features/territorio/municipio` abierta, «Filtrar municipios» y «Municipios», comparando las filas con [flechas.png](diseno-arbol/flechas.png). Los cinco colores se distinguen sobre blanco. Borrar lo temporal, menos la copia del visualizador.

- [ ] Actualizar la wiki con el árbol
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 1 de [Documentación](tareas-arbol.md#documentación), también los ADR y `index.md`. La wiki no cita los planes ni cuenta lo que aún no está hecho. Hecha cuando lo que afirma se ve en el código y ningún enlace lleva a `visualizador.md`.
