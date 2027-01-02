---
description: Fase 2 del visualizador - las figuras y las flechas en SVG, la API completa con abrir y cerrar, la página de prueba que se abre con file:// y el primer test de navegador.
---

# Fase 2 · Un mapa que se abre y se cierra

Deja un mapa que se ve en el navegador y en el que se abren y se cierran carpetas, con la API ya definitiva. Aún no tiene rótulos sobre las piezas, ni se arrastra, ni se anima.

- [✅] Dibujar las figuras y las flechas en SVG
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Crear `dibujar.ts`: `dibujar(e: Escena): string` da el interior del `<svg>`, sin tocar el DOM. `Escena` está al final de [Interfaces entre módulos](notas/arquitectura-visualizador.md#interfaces-entre-módulos). Aquí van las figuras, las flechas y el nombre de las carpetas abiertas en el suelo; los demás textos son de la fase 3 y los contornos de «Antes», de la 5. Se pinta en el orden de [Pintado y rótulos](notas/arquitectura-visualizador.md#8-pintado-y-rótulos).

  - **`edificio()` y `superficie()`**: las figuras del [anexo 2](diseno/2-visualizador.md#figuras). Tres caras: la frontal izquierda al 0,78 del color, la derecha al 0,55 y la tapa entera, con borde `#0e1a27` de 0,7. La carpeta tiene su cara de arriba en `z = 0` y su canto cuelga hacia abajo. El nombre en el suelo usa la matriz y el tamaño de [Proyección y figuras](notas/objetivo.md#proyección-y-figuras-p104-127).
  - **Flechas**: `redondo()` da el camino con esquinas de 9 px (está en [pintar.cjs](diseno/referencias/pintar.cjs)) y `estilo()` decide color, grosor y trazos. Van debajo de los edificios y otra vez encima, al 30 % y sin eventos, con una zona transparente de 12 px para pulsarlas.
  - Un apagado baja a 0,15, y una carpeta cerrada, a 0,4, sin cambiar de color. El seleccionado lleva contorno blanco.
  - Cada figura lleva `data-id`; cada flecha, `data-flecha`. **Todo texto del grafo se escapa**, también en los atributos. Los estilos van en el propio SVG: la app no tiene que poner ningún CSS para que se vea.

  Añadir `--svg <carpeta>` a `medir.ts`: deja un fichero SVG por caso, con fondo y tamaño de 1012×814.

  Tests, `tests/dibujar.test.ts`: la altura de una pieza de 0, 10 y 8.381 líneas es la que toca; al abrir no hay ninguna flecha; un nombre con `<`, `"` y `&` sale escapado; una carpeta cerrada no pinta lo de dentro; los edificios salen por `x + y`.

  Hecha cuando pasan los tests y, con los SVG en una carpeta temporal, se ha **mirado** el de «cerrado», el de «Listado por páginas» y el de `back/territorio/persistence` (pasándolos a PNG con el Chromium de Playwright y abriéndolos): edificios y superficies como en el anexo, sin caras al revés, y flechas que no pisan nada. Se borra la carpeta.

- [✅] Hacer el visualizador que pinta, se encaja y avisa
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Crear `visualizador.ts`, el único con DOM, con `crearVisualizador(contenedor, grafo, avisar)` y sus tres métodos, e `index.ts`, que exporta **solo** `crearVisualizador`, `alturaDe` y los tipos de la [API](diseno/2-visualizador.md#api). Es lo único que importará la app.

  - Crea un `<svg>` que llena el contenedor y lo borra en `destruir()`, con sus oyentes.
  - `mostrar` sigue el esquema de [De mostrar(estado) al SVG](notas/arquitectura-visualizador.md#de-mostrarestado-al-svg): recuerda lo calculado y solo repite lo que dependa de algo que haya cambiado, comparando **por contenido**. `version` no está en la clave de la colocación ni en la de la cámara. Un campo cuya parte aún no se pinta se acepta sin error.
  - Un `id` que no existe se quita del estado con un `console.warn`, y el mapa se pinta igual.
  - Encaja el `encuadre` al cambiar este o las cajas, y al cambiar el tamaño (`ResizeObserver`). Si el contenedor mide 0, espera a que tenga tamaño. Un `id` de `encuadre` que está dentro de una carpeta cerrada vale por esa carpeta.
  - Crear `rotulos.ts` solo con `botonesDe`, y pintar los botones (−) y (+), siempre, y (◎) y (✕) en la carpeta seleccionada, en la esquina más cercana; si uno queda a menos de 18 px de otro, se corre por el borde derecho. Llevan `data-accion`.
  - Avisa de `pulsar` (con `null` en el fondo), `abrir`, `cerrar`, `centrar`, `esconder` y `pulsar-flecha`. **Sin `click`**: se guarda qué hay debajo en `pointerdown` y se compara en `pointerup`, por el motivo de [Ratón](notas/arquitectura-visualizador.md#9-cámara-animación-ratón-y-teclado).
  - Nunca cambia el estado por su cuenta: al pulsar (−), avisa, y no cierra nada hasta el siguiente `mostrar`.

  Hecha cuando `pnpm exec tsc -p .` no da errores y `index.ts` no exporta nada más. Lo demás se prueba en las dos tareas siguientes.

- [✅] Hacer la página de prueba, con el mapa solo
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Una página suelta que se abre con `file://`, para ver y tocar el mapa sin la app:
  - `tests/prueba-pagina.ts`, lo que corre en el navegador: crea el visualizador con el grafo incrustado y hace de app mínima. Responde a cada aviso con un estado nuevo: `pulsar` selecciona, pide las flechas que lo tocan y, si es una carpeta cerrada, la abre; `abrir` y `cerrar` cambian `abiertas`; `centrar` pide las flechas de la carpeta y la encuadra; `esconder` quita sus piezas de `visibles`; `pasar` pone `resaltado`; `pulsar-paso`, `pasoActual`. Arriba, unos controles sencillos: la vista (con `estadoDeVista` de `casos.ts`), la versión, la lectura, `comparar`, `compacto` y un botón que llama a `encuadrar()`. Deja en `window.prueba` el visualizador, el estado, la lista de avisos recibidos y `poner(campos)`, que cambia parte del estado: lo usan los tests.
  - `tests/prueba.ts`, lo que la genera en Node: `hacerPrueba(grafo, fichero)` junta el código con `esbuild` (`iife`, `es2022`) y escribe un HTML con los datos dentro, cambiando en ellos todos los `<` por `\u003c`, y en el código los `</script`, para que no corten la página. Lanzado como programa, `node visualizador/tests/prueba.ts [grafo.json]` deja `visualizador/tests/salida/prueba.html` y dice su ruta. Lleva la misma política que tendrá la app, para que un fallo se vea ya: `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">`.

  Añadir a `human-code/lib/package.json` lo que falte (`esbuild` y `playwright`, con versión exacta) y, en `pnpm-workspace.yaml`, `allowBuilds: { esbuild: false }`: sin eso `pnpm install` falla. Actualizar `pnpm-lock.yaml`. Poner `salida/` en `human-code/lib/.gitignore`.

  Hecha cuando `node visualizador/tests/prueba.ts` deja la página y, abierta con Playwright y con `file://`, se ve el mapa con `front` y `back` abiertas, sin flechas y sin errores en la consola. Mirar una captura a 1012×814.

- [✅] Probar el mapa en un navegador de verdad
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Crear `tests/navegador/mapa.test.ts`, con `node --test` y la librería `playwright` (no `@playwright/test`): hace la página de prueba en una carpeta temporal, la abre con `file://` en Chromium y la borra al acabar. En un fichero aparte de esa carpeta, `apoyo.ts`, lo común: abrir, leer `window.prueba` y fallar si la consola da un error o si la página pide algo por la red.

  Qué comprueba:
  - Al abrir, hay figuras de `front` y `back`, ninguna flecha y la consola limpia.
  - (+) abre una carpeta y (−) la cierra; cada uno da un solo aviso. Sin responder al aviso, el mapa no cambia.
  - Con `mouse.down`, un `mostrar` en medio y `mouse.up`, el aviso de `pulsar` llega (`locator.click()` no vería ese fallo). Apretar en una pieza y soltar en otra no avisa.
  - Pulsar el fondo avisa con `null`. Un `id` inventado en el estado no rompe nada y deja un `console.warn`.
  - Cambiar el tamaño de la ventana vuelve a encajar. `destruir()` deja vacío el contenedor.

  Ampliar los scripts del kit: `scripts/test-offline-slow.sh`, con un bloque «navegador de human-code/lib» que lanza `tests/navegador/*.test.ts` de `human-code/lib` y falla si no encuentra ninguno; y `scripts/setup.sh`, con `pnpm exec playwright install chromium --only-shell` en `human-code/lib`. Actualizar sus comentarios y los de las recetas `setup` y `test-offline-slow` del `justfile`; los nombres y el contrato de las recetas no cambian.

  Hecha cuando los tests de navegador pasan tres veces seguidas y no dejan ningún proceso ni carpeta. El bloque nuevo se lanza suelto: la receta `test-offline-slow` entera tarda 12 minutos y no hace falta aquí.

- [✅] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`: los dos acaban bien y los tests del visualizador salen en la salida. Lanzar, desde `human-code/lib`, `node --test 'visualizador/tests/navegador/*.test.ts'`, mirando que no son 0.

  Lanzar `node visualizador/medir.ts`: la tabla es la misma que dice la wiki. Generar la página de prueba, abrir y cerrar `front/api`, `back/territorio` y `back/territorio/persistence`, hacer una captura de cada una y **mirarlas**: los botones no se montan unos sobre otros y nada se sale. Borrar las capturas.

- [✅] Actualizar la wiki con el dibujo y la página de prueba
  Cargar el skill `k-wiki` y seguirlo. En `agents_wiki/human-code/visualizador.md`, lo de la fase 2 de [Documentación](tareas-2-visualizador.md#documentación): cómo se pinta (funciones puras hasta el texto del SVG, orden de pintado, suelo plano, flechas debajo y repetidas encima), la API y su regla (avisa y no cambia nada solo), y cómo se genera y se usa la página de prueba. Quitar que el dibujo no está; decir que faltan los rótulos.

  En `agents_wiki/index.md`, en «Compilar y probar el kit», lo que hacen de más `just setup` (el Chromium de Playwright) y `just test-offline-slow` (los de navegador de human-code). Si ha cambiado la `description` de la página, también en el índice. La wiki no cita los planes.

  Hecha cuando lo que afirman las páginas se ve en el código.
