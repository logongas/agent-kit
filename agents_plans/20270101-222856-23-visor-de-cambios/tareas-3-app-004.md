---
description: Fase 4 de la app de human-code - la función fundir, que convierte una interfaz y sus implementaciones en un solo edificio, y el check que las separa.
---

# Fase 4 · Interfaces e implementaciones

Deja el mapa como se quiere al abrir: una interfaz de Java y las clases que la implementan son un solo edificio. El check «Implementaciones» las enseña por separado.

- [✅] Escribir fundir
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En `visor/`, `fundir(grafo): Grafo`, una función pura que no cambia el grafo que recibe, con las reglas de [Interfaces e implementaciones](diseno/3-app.md#interfaces-e-implementaciones). Una implementación es la pieza que está en `de` de una relación `"implementa"`, y no sale ninguna.

  - **Piezas**: la interfaz suma las líneas de todas. El estado es el suyo si coinciden y, si no, el primero de `nuevo`, `cambiado`, `receta`, `igual`. Con `borrado`, lo de [Dudas pendientes](tareas-3-app.md#dudas-pendientes). `en` es la unión: `"antes"` y `"ahora"` dan `"ambas"`. Una carpeta sin piezas se quita.
  - **Relaciones**: primero **se quitan las `implementa`** entre una implementación y su interfaz; heredarlas inventa relaciones entre dos interfaces de la misma clase. Después, cada punta que es una implementación pasa a ser su interfaz, y si tiene varias, sale una relación por cada una. Se quitan las que van de una pieza a ella misma y las repetidas: de las que coinciden en `de`, `a` y `clase` queda una, con sus `en` unidos, sus `detalle` juntos y sin repetir, y el `flujo` que más dice (`directo`, `inverso`, `no`).
  - **Vistas**: la implementación se sustituye por **una sola** interfaz: la que comparte más carpetas con ella y, si empatan, la primera por `id`. Vale para `visibles`, `flechas`, `pasos` y `comparar`. A `abiertas` se añaden las carpetas que hacen falta para ver la interfaz, y se quitan las que ya no existen. No se quita ningún paso, aunque sus dos puntas sean la misma pieza.
  - **Rótulos de las vistas**: el de una implementación se pierde. La interfaz lleva el suyo si lo tiene.
  - **Pantallas**: `raiz` y el `nodo` de las zonas, igual que las vistas, para que las letras sigan saliendo.
  - Una interfaz que a su vez implementa a otra sube hasta la última. Un ciclo no puede colgar la función: esas piezas se dejan como están.

  Tests, con el ejemplo: 138 piezas, 43 carpetas, 351 relaciones y los estados de [la tabla](tareas-3-app.md#números-del-ejemplo); el camino `MunicipioHttpApi → MunicipioUseCase → MunicipioService → MunicipioRepository → MunicipioDao`, con relaciones directas; «Listado por páginas», con 10 piezas y sus 9 pasos, dos de ellos en `MunicipioHttpApi`; y que el grafo de entrada no ha cambiado. Con grafos pequeños: dos interfaces y su empate, una cadena, un ciclo, borradas, y una relación repetida con distinto `en`. Hecha cuando pasan.

- [✅] Unir fundir y el check
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  El visor recibe siempre el grafo original. Sin marcar «Implementaciones» pinta el fundido, que se calcula una vez y se guarda. El check del panel «Java» se enciende y sale sin marcar al abrir.

  - Al cambiarlo se destruye el visualizador y se crea otro. **Se conservan las carpetas abiertas, lo seleccionado, el paso y el encuadre**: una implementación seleccionada pasa a su interfaz, y las carpetas que no existen en el grafo nuevo se olvidan sin error. Al separar, se abren las carpetas de la vista que al fundir no existían.
  - Los números del panel «Estado» y los de la barra son los del grafo que se enseña.
  - El árbol de «Ocultar carpetas» es siempre el del grafo original: si `impl` se oculta, tiene que poder volver a enseñarse. **Con `impl` oculta y las piezas fundidas, la interfaz se sigue viendo**, porque no está en esa carpeta.
  - `abrirCodigo` da el `id` del edificio pulsado, y la fase 5 busca sus implementaciones en el original.

  Tests: la selección y las carpetas al ir y volver, y la barra en los dos casos. Hecha cuando pasan.

- [✅] Medir y probar el mapa fundido
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  Escribir el grafo fundido del ejemplo en una carpeta temporal y pasarlo por `node visualizador/medir.ts <grafo.json>`, desde `human-code/lib`: ninguna flecha pisa, 0 parejas cambian de lado, y ningún rótulo, paso ni marca se pierde o pisa a otro. Si algo falla, se arregla en `fundir` si es suyo; si es del visualizador, no se toca y se dice en el informe, con el caso.

  En `app/tests/navegador/`: al abrir no sale ninguna implementación; marcar el check las saca y conserva lo abierto y lo seleccionado; desmarcarlo vuelve; las 13 vistas tienen todos sus números en los dos casos. Repasar los casos de las fases 2 y 3 que contaban con las 156 piezas.

  Hecha cuando pasan, mirando que no son 0.

- [✅] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`, y desde `human-code/lib`, `node --test '*/tests/navegador/*.test.ts'`: todo acaba bien.

  Construir el ejemplo en una carpeta temporal y **mirar** «Todo el código» con `back/territorio` abierto, «Listado por páginas» y «Guardar un municipio», con el check y sin él, a 1600×900: se sigue el camino del controlador al DAO. Borrar lo temporal.

- [✅] Actualizar la wiki con las interfaces
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 4 de [Documentación](tareas-3-app.md#documentación): `app.md`, `glosario.md`, el ADR-11 e `index.md` si cambia alguna `description`. La wiki no cita los planes. Hecha cuando lo que afirma se ve en el código.
