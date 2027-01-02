---
description: Fase 2 de la app de human-code - el visor que envuelve el visualizador, el paso de una vista y unos filtros a un EstadoMapa, el menú de vistas y lo que hace cada clic.
---

# Fase 2 · El mapa y las vistas

Deja el mapa funcionando dentro de la app: se elige una vista a la izquierda, se abren y cierran carpetas, se ven las flechas de lo seleccionado y los pasos numerados. Los filtros ya se aplican, con sus valores de partida, pero todavía no se pueden cambiar.

- [✅] Sacar el EstadoMapa de una vista y unos filtros
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En `features/mapa/componentes/visor/`, una función pura que recibe el grafo con su árbol, la `Vista` o `null`, los `Filtros` y lo propio del visor (carpetas abiertas, selección, paso, lo que está bajo el ratón, encuadre), y da el `EstadoMapa` completo. `Filtros` y `ResumenMapa`, como en [El visor](diseno/3-app.md#el-visor), y los valores de partida de los filtros, los de [Los filtros](diseno/3-app.md#los-filtros).

  - `visibles`: las piezas de la vista, o todas, menos las de un estado sin marcar y las que están dentro de una carpeta oculta. **De las dos versiones**: si se quitaran las borradas en «Después», el mapa se movería.
  - `abiertas` al empezar: las de la vista; en «Todo el código», solo las raíces.
  - `flechas`: con una selección, `{de: [id], a: null}` si está marcado «Lo que usa» y `{de: null, a: [id]}` si lo está «Quién lo usa». `resaltado`: lo mismo, con lo que está bajo el ratón.
  - `pasos`, los de la vista **menos aquellos cuyo destino quita un filtro**. Los demás conservan el número que tienen en el JSON: se pasa el paso de forma que no corra la numeración (un destino desconocido «conserva su sitio», según la wiki del visualizador) y sin que salga un `console.warn`. Si no se pueden cumplir las dos cosas sin tocar el visualizador, se quita el paso, se renumeran los siguientes y se dice en el informe.
  - `extra`: las `flechas` de la vista, con papel `"acompaña"`, menos las que tengan una punta filtrada. `comparar` no se usa.
  - `rotulos`, los de la vista. `marcas`: una letra por cada zona de `vista.pantalla.zonas`, en el orden de la pantalla, y `▣` en la página si la vista es de una pantalla, igual que `marcasDe` de `visualizador/casos.ts`.
  - `lectura: 'dependencia'`, `apagados: []` y `compacto: false`, siempre.

  Tests, con el ejemplo y con un grafo pequeño que tenga borradas: cada filtro por separado, un filtro que gana a la vista, un paso cuyo destino se quita, las letras de «Listado por páginas», y los números de ficheros de [la tabla](tareas-3-app.md#números-del-ejemplo) con «Implementaciones» marcado. Hecha cuando pasan.

- [✅] Hacer el visor
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  El componente `hc-visor`, con la API de [El visor](diseno/3-app.md#el-visor). Crea el visualizador en su contenedor, le manda el estado cada vez que cambia y lo destruye al irse. El `grafo` nuevo crea otro visualizador.

  - Lo suyo va en signals. Vuelve al principio al cambiar `vista` (`linkedSignal`) y no al cambiar `filtros`.
  - Al cambiar de vista se vuelve a encuadrar aunque la persona haya movido la cámara. El encuadre `"todo"` no cambia de una vista a otra, así que hay que llamar a `encuadrar()`, seguido de `mostrar`, que es una sola animación.
  - Lo que hace cada aviso, en [Qué hace cada clic](diseno/3-app.md#qué-hace-cada-clic), en otra función pura que da lo propio del visor siguiente. **Pulsar el fondo quita también el paso marcado.** Pulsar una carpeta cerrada la selecciona y la abre; una abierta, solo la selecciona. `centrar` cambia el `encuadre` y además llama a `encuadrar()`: pedir el mismo no mueve la cámara.
  - `encuadrar()` del visor vuelve al encuadre `"todo"`, así que deshace también el (◎).
  - Pulsar el fichero ya seleccionado avisa con `abrirCodigo`, y `esconder` una carpeta, con `ocultarCarpeta`. `esconder` una pieza, nada.

  Tests de las funciones con cada fila de la tabla, también el segundo clic y el fondo. Hecha cuando pasan.

- [✅] Unir el menú, la página y el visor
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En la página, en signals, la vista elegida y los filtros: no hay un servicio de estado. Elegir en el menú cambia la vista y deja los filtros como estén. `ocultarCarpeta` añade la carpeta a `filtros.carpetasOcultas`. `abrirCodigo` no hace nada hasta la fase 5.

  Hasta la fase 4, `implementaciones` se trata como si estuviera marcado, porque todavía no hay `fundir`: el mapa enseña las 156 piezas.

  Hecha cuando en la página se recorren las 13 vistas y «Todo el código», y se ve cada una como en la página de prueba del visualizador, salvo por lo que quitan los filtros de partida.

- [✅] Probar el mapa en el navegador
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  `app/tests/navegador/`, con un `apoyo.ts` que construye el ejemplo una vez en una carpeta temporal con `construir.py`, lo abre con `file://` y **falla si hay un error en la consola o una petición por la red**. Se reutiliza lo que sirva de `visualizador/tests/navegador/apoyo.ts` importándolo, sin copiarlo ni cambiarlo: esperar a que se quite `data-animando`, no usar `locator.click()` en el mapa y buscar las figuras por `data-id`.

  Casos: abre y salen `front` y `back`; cada vista del menú cambia el mapa y su opción queda marcada; (+) y (−) abren y cierran; pulsar una pieza saca sus flechas y pulsar el fondo las quita; un paso se marca y el fondo lo desmarca; con la cámara movida, cambiar de vista la encaja.

  En `scripts/test-offline-slow.sh`, añadir `app` al `for parte in visualizador` del bloque «navegador de human-code/lib». Añadir `app/tests` al `include` de `human-code/lib/tsconfig.json`.

  Hecha cuando pasan, mirando que no son 0.

- [✅] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`, y desde `human-code/lib`, `node --test '*/tests/navegador/*.test.ts'`: todo acaba bien, también lo del visualizador.

  Construir el ejemplo en una carpeta temporal y **mirar** a 1600×900 y 1280×800 «Todo el código», «Listado por páginas», «Guardar un municipio» y «Municipios»: se siguen los números, se leen los nombres y las letras están. Borrar lo temporal.

- [✅] Actualizar la wiki con el mapa y las vistas
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 2 de [Documentación](tareas-3-app.md#documentación): `app.md`, el ADR-10 e `index.md`. Decir que aún no se pueden cambiar los filtros ni ver el código. La wiki no cita los planes. Hecha cuando lo que afirma se ve en el código.
