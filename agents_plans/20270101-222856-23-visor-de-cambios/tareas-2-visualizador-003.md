---
description: Fase 3 del visualizador - los rótulos con su número, las píldoras de las flechas y la ficha, sin que ninguno tape a otro ni se pierda un paso en las 13 vistas del ejemplo.
---

# Fase 3 · Rótulos, números y ficha

Deja las 13 vistas del ejemplo legibles: cada pieza con su nombre, los pasos numerados y la ficha con el estado y las líneas. Los rótulos son lo primero que se queda sin sitio, así que se prueban a los cuatro tamaños que tendrá el mapa en la app.

- [✅] Decidir qué rótulos salen, qué dicen y dónde van
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  En `rotulos.ts`, añadir `ponerRotulos(...)`, con la firma de [Interfaces entre módulos](notas/arquitectura-visualizador.md#interfaces-entre-módulos), y las funciones que se retocarán: `prioridad()`, `textoCarpeta()` y `detalle()`. Las reglas están en [Rótulos](notas/arquitectura-visualizador.md#rótulos), con su tabla de prioridades, y en el [anexo 2](diseno/2-visualizador.md#rótulos-y-números).

  - El texto es `rotulos[id]` o el nombre. Una carpeta cerrada lleva dos líneas: «territorio» y «45 de 45» (piezas que no están `igual`, del total, contando lo de dentro y solo las de la versión que se ve).
  - El número va **dentro** del rótulo y sale de `numerosDe`, no de las flechas; la marca, también dentro. El primer paso sin `de` numera su destino.
  - Una carpeta abierta cuyo nombre no llega a 9 px en el suelo lleva un rótulo normal, y entonces no se escribe en el suelo.
  - Ninguno pisa a otro, a un botón ni a la punta de una flecha de paso. Los de prioridad 0 y 1, si no caben a 170 px, van al sitio libre más cercano de todo el mapa: no se pierden nunca. El tope de 40 solo cuenta los de prioridad 3 a 5 que caen en la ventana.
  - **No depende de `flechas` ni de `resaltado`**: la función no los mira.
  - Lo que no cabe se devuelve en `perdidos`.

  Un `id` de `marcas` o `seleccionado` que está dentro de una carpeta cerrada vale por esa carpeta. Si dos marcas caen en la misma, salen las dos («A · B»).

  Tests, `tests/rotulos.test.ts`, con `medir` a 7,4 px por letra: las prioridades; «45 de 45» en `back/territorio` o la carpeta que los tenga en el ejemplo; `3–8` en `back` cerrado; que cambiar `flechas` o `resaltado` da los mismos rótulos; y el tope de 40 con todo abierto, sin quitar pasos ni carpetas cerradas.

  Hecha cuando pasan esos tests.

- [✅] Pintar los rótulos, las píldoras y la ficha
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  En `dibujar.ts`, según [Pintado y rótulos](notas/arquitectura-visualizador.md#8-pintado-y-rótulos):
  - **Rótulo**: 22 px de alto por línea, radio 5, fondo del color del estado y letra de 13 px y 600; el número, a la izquierda, en blanco sobre `COLOR.numero`. El borde dice el estado sin color: grueso (nuevo), fino (cambiado), de puntos (receta), de rayas (borrado) o ninguno (igual). La letra, clara u oscura según el fondo. Si se separa más de `ROTULO.guia`, una línea hasta su pieza. El de un paso lleva `data-paso`.
  - **Píldora** en las flechas que juntan más de una relación, con su número, y en las `http`, «HTTP 16», contando las peticiones de `detalle`. Se busca sitio a lo largo de la flecha cuando ya están los rótulos; si no cabe, no sale. Un paso no la lleva.
  - **Ficha** del nodo señalado: «municipio-listado» y «Nuevo · +87 −0», o «4 de 6 cambiadas» en una carpeta. El nombre del estado viene en `estados` del JSON. Va encima de todo, sin eventos, dentro de la ventana, y evita los rótulos con número.

  En `visualizador.ts`, llamar a `ponerRotulos` cuando cambie algo que no sea `resaltado`, o la cámara, y medir el texto con un `canvas` y **la misma letra** con la que se pinta (`600 13px Inter, "Noto Sans", system-ui, sans-serif`). De momento, la ficha sale con el primero de `resaltado.ids`. Avisar de `pulsar-paso` al pulsar un rótulo con número: con varios, el primero o, si el actual está dentro, el siguiente.

  Tests: en `tests/dibujar.test.ts`, «HTTP 16» con 16 peticiones, el borde de cada estado, el número dentro de su rótulo y el texto escapado; en `tests/navegador/mapa.test.ts`, que pulsar un rótulo «3–8» avisa del paso 2 (se cuenta desde 0) y, con el paso 3 como actual, del 4.

  Hecha cuando pasan esos tests.

- [✅] Medir los rótulos en las 13 vistas y a los cuatro tamaños
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Añadir `medirRotulos` a `medir.ts` ([firma](notas/arquitectura-visualizador.md#11-compilar-probar-y-medir)) y una segunda tabla: por cada tamaño, sumando las 13 vistas, cuántos se ponen, cuántas figuras se quedan sin rótulo, cuántos llevan línea guía, cuántos se pisan y cuántos pasos y marcas se pierden. Los tamaños son 1012×814, 624×714 y, con la banda del paso, 736×532 y 960×632. `--svg` ya saca los dibujos con sus rótulos.

  Tests, en `tests/rotulos.test.ts`: en las 13 vistas, sin paso elegido y con cada paso como actual, y a los cuatro tamaños, **ningún rótulo pisa a otro, a un botón ni a la punta de un paso, y no falta ningún paso ni ninguna marca**. En `tests/navegador/mapa.test.ts`, lo mismo con la letra real, en las 13 vistas a dos tamaños, leyendo las cajas de los rótulos de la página.

  Si algo de eso falla, se arregla en `rotulos.ts` o en `ROTULO`, no en el test. Mirar los dibujos de las 5 vistas con pasos a 736×532: se siguen los números y se lee cada nombre. La referencia, con otros números, es la tabla de [Rótulos](notas/arquitectura-visualizador.md#rótulos).

  Hecha cuando pasan esos tests y el informe lleva la tabla nueva.

- [✅] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`: los dos acaban bien y los tests del visualizador salen en la salida. Lanzar, desde `human-code/lib`, `node --test 'visualizador/tests/navegador/*.test.ts'`, mirando que no son 0, y `node visualizador/medir.ts`: la primera tabla no ha cambiado, y en la segunda no hay rótulos pisados ni pasos perdidos.

  Generar la página de prueba y **mirar** una captura a 736×532 y otra a 1012×814 de la entrada, «Listado por páginas», una pantalla y todo `back/territorio` abierto. Lo esperable en la última es que falten rótulos por sitio, no que se pisen. Borrar las capturas.

- [✅] Actualizar la wiki con los rótulos
  Cargar el skill `k-wiki` y seguirlo. En `agents_wiki/human-code/visualizador.md`, lo de la fase 3 de [Documentación](tareas-2-visualizador.md#documentación): qué rótulos salen y en qué orden mandan, por qué no dependen del ratón, el número dentro del rótulo, el tope, la píldora, la ficha y el borde como señal del estado. Las cifras, las de la segunda tabla de `medir.ts`. Quitar que faltan los rótulos; decir que aún no se puede arrastrar ni usar el teclado.

  Si cambia la `description`, también en `agents_wiki/index.md`. La wiki no cita los planes. Hecha cuando lo que afirma la página se ve en el código.
