---
description: Fase 4 del visualizador - arrastrar y acercar, pasar el ratón sin que nada se mueva, la animación corta y el teclado, con sus tests de navegador.
---

# Fase 4 · Ratón, cámara, animación y teclado

Deja el mapa manejable: se arrastra, se acerca, enciende lo que hay bajo el ratón sin mover nada, anima al abrir y se recorre entero con el teclado. Casi todo se toca en `visualizador.ts`, así que las tareas van en orden.

- [✅] Mover la cámara arrastrando y con la rueda
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  En `visualizador.ts`, la cámara de [Cámara, animación, ratón y teclado](notas/arquitectura-visualizador.md#9-cámara-animación-ratón-y-teclado) y del [anexo 2](diseno/2-visualizador.md#cámara), menos lo de `compacto`, que es de la fase 5:
  - Arrastrar desplaza, desde 5 px; por debajo es una pulsación. Un arrastre no avisa de `pulsar` al soltar. La rueda acerca hacia el cursor, entre 8 y 110, y no desplaza la página.
  - Recordar si la persona la ha movido. Sin moverla, encaja al cambiar las cajas o el tamaño. Movida, al abrir o cerrar conserva la escala y deja en el mismo píxel la esquina cercana de lo último que se pulsó; si ya no existe, la cámara no se toca.
  - Cambiar `encuadre` o llamar a `encuadrar()` encaja siempre y olvida lo que movió la persona.
  - Al arrastrar, los rótulos van con su ancla; se recolocan al soltar.
  - No avisa a la app de nada de esto.

  Las cuentas (acercar hacia un punto, sujetar una esquina) van en `iso.ts`, puras, con sus tests en `tests/iso.test.ts`.

  Tests en `tests/navegador/camara.test.ts`: arrastrar 100 px mueve una pieza 100 px y no avisa; la rueda deja quieto el punto bajo el cursor; con la cámara movida, abrir y cerrar una carpeta deja su esquina en el mismo sitio, con menos de 1 px de desvío; `encuadrar()` vuelve al principio aunque el estado no haya cambiado; cambiar de `version` no mueve nada, ni con la cámara movida.

  Hecha cuando pasan esos tests y los de antes.

- [✅] Encender lo que está bajo el ratón sin mover nada
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  En `visualizador.ts`:
  - Avisar de `pasar` con el `id` del nodo bajo el ratón, y con `null` al salir, a los 60 ms (`MOVIMIENTO.espera`) y solo si ha cambiado. El nodo se busca con `elementsFromPoint` **saltándose las flechas**: si no, la que sale bajo el ratón lo saca de la carpeta y el mapa parpadea. Mientras se arrastra, no se avisa.
  - La ficha y los botones (◎) y (✕) de ese nodo salen al momento, sin esperar a la app.
  - Pintar `resaltado`: sus nodos, encendidos, y las flechas de sus grupos, con `flechasDeGrupos` y `trazar(…, caminos fijos)`. No cambia cajas, cámara, rótulos ni las otras flechas, y no anima. Si esos grupos pintan alguna flecha, los pasos se atenúan (`OPACIDAD.pasos`); si no pintan ninguna, no. Lo mismo con `flechas`. Un `id` dentro de una carpeta cerrada vale por esa carpeta.
  - Pasar por encima de una flecha no es pasar por un nodo; pulsarla sigue avisando de `pulsar-flecha`.

  Tests en `tests/navegador/raton.test.ts`, moviendo el ratón de verdad: al pasar por una pieza salen sus flechas y al salir desaparecen, y ni las figuras ni los rótulos se han movido (se comparan sus atributos); con el ratón quieto 1,5 s sobre una carpeta con muchas flechas, un solo aviso; la ficha sale antes que el aviso; cruzar deprisa varias piezas da uno o dos avisos, no uno por pieza; en una vista, los pasos se atenúan al pasar por una pieza con relaciones y vuelven al salir.

  Hecha cuando pasan esos tests y los de antes.

- [✅] Animar el paso de un estado a otro
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Cuando cambian las cajas o el encuadre, 250 ms con `k²(3 − 2k)`, cajas y cámara a la vez; lo nuevo crece desde el centro de su carpeta y lo que se va deja de pintarse. Mientras dura, solo figuras (`quieta: false` en la `Escena`): flechas y rótulos salen al acabar. Un `mostrar` a mitad parte de lo que se ve, sin salto. `mostrar` y `encuadrar()` seguidos son una sola animación. La primera pintada, lo del ratón y los cambios que no mueven nada no se animan. Con `prefers-reduced-motion`, nada se anima. El cálculo de un fotograma va en una función pura, con su test.

  `mostrar` sigue siendo síncrono: al volver ya se ha calculado el estado final, y una pulsación durante la animación vale para lo que hay debajo. `destruir()` a mitad no deja nada en marcha.

  En la página de prueba y en los tests hay que poder saber cuándo ha acabado sin esperas fijas: un atributo en el `<svg>` (`data-animando`) mientras dura.

  Tests en `tests/navegador/animacion.test.ts`: al abrir una carpeta hay fotogramas intermedios y el final es idéntico al de una página que se abre ya en ese estado; un `mostrar` a mitad no salta (la posición de una pieza en el fotograma siguiente cambia poco); con `reducedMotion: 'reduce'` no hay ninguno intermedio; pulsar durante la animación avisa.

  Hecha cuando pasan esos tests y los de antes, tres veces seguidas.

- [✅] Recorrer el mapa con el teclado
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Lo del [Teclado](notas/arquitectura-visualizador.md#9-cámara-animación-ratón-y-teclado) y de [Accesibilidad](diseno/2-visualizador.md#accesibilidad-y-tamaño):
  - El `<svg>` es una sola parada de Tab, con `role="application"`, un `aria-label` y `aria-activedescendant`. Cada figura lleva `role="button"`, un `aria-label` con nombre, estado y líneas (o «carpeta cerrada, 45 de 45 cambiadas») y un `id` por número, porque los del grafo llevan `/`.
  - Las flechas van al nodo más cercano dentro de 45° en esa dirección de la pantalla; sin foco previo, al seleccionado o a la primera raíz. Avisan de `pasar`. Intro avisa de `pulsar`; `+`, `-`, `c` y Supr, de `abrir`, `cerrar`, `centrar` y `esconder`, solo en carpetas (esconder, también en una pieza).
  - El nodo con foco lleva un contorno que se ve, su ficha y sus botones. Si queda fuera de la ventana, la cámara se mueve lo justo. Si desaparece al cerrar su carpeta, el foco pasa a esa carpeta.
  - Las teclas que usa no suben a la página; Escape, Tab y las demás, sí. Con Ctrl, Alt o Meta no hace nada.

  Elegir el nodo siguiente es una función pura, en `iso.ts`, con su test: desde cada figura de la entrada, con las cuatro flechas se puede llegar a todas las demás.

  Tests en `tests/navegador/teclado.test.ts`: un Tab entra y otro sale; flechas, Intro y cada tecla dan su aviso; Escape llega a `document` y las flechas no; cerrar con `-` estando dentro deja el foco en la carpeta; el foco sobrevive a un `mostrar`.

  Hecha cuando pasan esos tests y los de antes.

- [✅] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`: los dos acaban bien y los tests del visualizador salen en la salida. Lanzar, desde `human-code/lib`, `node --test 'visualizador/tests/navegador/*.test.ts'` tres veces, mirando que no son 0 y que pasan las tres: un test de ratón que falla a veces es un fallo. `node visualizador/medir.ts` da las mismas tablas.

  En la página de prueba, con Playwright y el ratón de verdad: abrir, arrastrar, acercar, pasar por varias piezas y volver con `encuadrar()`, en la entrada y en «Listado por páginas», sin errores en la consola. Mirar una captura con el ratón sobre una pieza: salen sus flechas y su ficha, y la ficha no tapa ningún número. Borrar las capturas.

- [✅] Actualizar la wiki con la cámara, el ratón y el teclado
  Cargar el skill `k-wiki` y seguirlo. En `agents_wiki/human-code/visualizador.md`, lo de la fase 4 de [Documentación](tareas-2-visualizador.md#documentación): cuándo se mueve la cámara y cuándo no, la animación, el teclado, y las dos trampas del ratón con su motivo (nada de `click`; buscar el nodo saltándose las flechas). Añadir a `agents_wiki/human-code/ADR.md` el tercer ADR de esa sección, con el número siguiente.

  Si la página se hace demasiado larga, partirla en un tema como dice `k-wiki`. Si cambia una `description`, también en `agents_wiki/index.md`. La wiki no cita los planes. Hecha cuando lo que afirman las páginas se ve en el código.
