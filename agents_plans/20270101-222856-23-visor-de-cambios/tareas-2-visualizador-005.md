---
description: Fase 5 y última del visualizador - Antes y Después con los borrados, comparar y apagar, el mapa compacto de al lado del código, y el repaso de todo el contrato del anexo 2.
---

# Fase 5 · Antes, comparar, compacto y borrados

Deja el visualizador completo, listo para que lo use la app. La rama 23 no tiene borrados ni piezas que solo existieran antes: eso se prueba con un grafo pequeño escrito a mano.

- [✅] Enseñar Antes y Después en el mismo sitio, con los borrados
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Lo de «Antes / Después» del [anexo 2](diseno/2-visualizador.md#colocación) y del [apartado 6](notas/arquitectura-visualizador.md#6-la-colocación-colocarts). Las cajas ya cuentan lo visible de las dos versiones; falta pintarlo:
  - En `"antes"`, lo que aún no existía deja en el suelo un contorno a trazos, **solo el de más afuera**: una carpeta nueva es un contorno, no uno por pieza. Sin rótulo, sin eventos y fuera del teclado. `OPACIDAD.contorno` a 0 los quita.
  - En `"antes"`, las figuras, los contadores y las flechas son los de esa versión. Un paso cuyo destino no existe conserva su rótulo y su número, atenuados, junto al contorno.
  - En `"ahora"`, lo borrado deja el hueco vacío y suma en su carpeta cerrada: «4 de 6 · 2 borradas». Una carpeta que solo tiene piezas borradas no es una figura en «Ahora».
  - Cambiar de versión no mueve cajas ni cámara, ni se anima.

  Tests: en `tests/apoyo.ts`, un grafo pequeño con una pieza de cada estado, una carpeta nueva, otra que solo existía antes y una relación de cada `en`. Con él, en `tests/dibujar.test.ts` y `tests/rotulos.test.ts`, cada punto de arriba. Con el ejemplo: en «Antes» hay 84 edificios con todo abierto; «Listado por páginas» conserva sus 9 números; cajas y cámara son idénticas en las dos versiones. En `tests/navegador/mapa.test.ts`, que pulsar un contorno es pulsar lo que hay detrás.

  Hecha cuando pasan esos tests y los de antes.

- [✅] Comparar, apagar y pintar los pasos de vuelta
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Los campos de [EstadoMapa](diseno/2-visualizador.md#estadomapa) que aún no se ven del todo:
  - **`extra`**: `"acompaña"`, como una flecha normal; `"comparar"`, en gris (`COLOR.comparar`), y en gris también las piezas que son su punta **y no la de un paso**, con su rótulo en prioridad 1.
  - **`apagados`**: bajan de opacidad, conservan el color y van los últimos en los rótulos. Una carpeta cerrada se apaga si lo están todas sus piezas visibles.
  - **`pasos`**: los de `vuelta`, a trazo fino, que se distinga del de trazos por algo escondido; `pasoActual`, en `COLOR.actual` y más grueso; `null`, todos iguales.
  - **Ciclo**: una flecha con dos puntas y su color. El orden de qué color manda está en [Pintado y rótulos](notas/arquitectura-visualizador.md#8-pintado-y-rótulos).

  En la página de prueba, el control `comparar` añade las `visibles` y las `flechas` de `comparar` de la vista, y abre sus carpetas.

  Tests, en `tests/dibujar.test.ts`: en «Listado por páginas», con comparar, el camino de provincia sale en gris, una pieza que está en los dos caminos conserva su color y los 9 pasos siguen igual; una pieza apagada conserva su color; en «Padre e hijos», el paso 4 es de vuelta; los colores de cada clase de flecha. Y en `tests/rotulos.test.ts`, que con comparar tampoco se pisa ni se pierde ninguno a los cuatro tamaños.

  Hecha cuando pasan esos tests y se ha **mirado** una captura de «Listado por páginas» con comparar: el gris se distingue de la receta. Si se confunden, se cambia `COLOR.comparar`.

- [✅] Hacer el mapa compacto de al lado del código
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Con `compacto: true`, solo los rótulos del seleccionado y del paso actual, y sin botones; la ficha, sí. Se sigue pudiendo pulsar.

  La cámara, según el [anexo 2](diseno/2-visualizador.md#cámara): **al entrar se guarda la de la persona y al salir se le devuelve**, si el `encuadre` y las cajas son los de antes; si no, encaja. Mientras está en compacto, encaja como siempre. Cambiar a la vez de tamaño, `compacto` y `encuadre` es **un solo encaje**, aunque el aviso de tamaño del `ResizeObserver` llegue después del `mostrar`: la cámara guardada no se puede perder por ese aviso.

  Tests en `tests/navegador/camara.test.ts`, cambiando el tamaño del contenedor como hará la app (de 736×532 a 435×301 y de vuelta): arrastrar y acercar, entrar y salir deja cada pieza en el mismo píxel; cambiar el `encuadre` dentro y volver al de antes, también; si se abre una carpeta mientras tanto, al salir encaja; sin haber movido la cámara, al salir encaja; en compacto hay como mucho dos rótulos y ningún botón; la cámara no da dos saltos (se mira `data-animando`: una sola animación).

  Hecha cuando pasan esos tests tres veces seguidas, y los de antes.

- [✅] Repasar el contrato entero y el tamaño
  Sigue las [reglas de todas las tareas](tareas-2-visualizador.md#reglas-de-todas-las-tareas).

  Leer el [anexo 2](diseno/2-visualizador.md) frase a frase contra el código y arreglar lo que falte o no coincida. Comprobar los puntos 4 a 12 de la [lista de aceptación](notas/objetivo.md#7-lista-de-aceptación), con la página de prueba donde haga falta; el 4, con `medir.ts`. Cada frase del anexo que se pueda probar sin mirar tiene que tener un test.

  Un test más, `tests/azar.test.ts`: 300 `EstadoMapa` al azar con semilla, con todos los campos, `id` que no existen y listas vacías. En todos, del estado al texto del SVG no hay excepciones, `NaN` ni `undefined`, y se cumplen las reglas: nada pisa un edificio y ningún rótulo se pisa. Si tarda más de 10 segundos, menos estados.

  Medir y dar en el informe: el peso del visualizador junto y minificado con `esbuild` (la arquitectura medía 31 KB; si pasa de 60, buscar qué sobra) y el `mostrar` más lento de las 13 vistas y con todo abierto.

  Quitar lo que no se use, también de `ajustes.ts`. Comprobar que retocar `FIGURA`, `HUECO`, `COLOR` y `ROTULO` basta para lo que dice [Si quieres cambiar X, toca Y](notas/arquitectura-visualizador.md#13-si-quieres-cambiar-x-toca-y), con tres retoques de prueba que después se deshacen.

  Hecha cuando pasan todos los tests y el informe dice, punto por punto, cómo se ha comprobado cada uno del 4 al 12.

- [✅] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`: los dos acaban bien y los tests del visualizador salen en la salida. Lanzar, desde `human-code/lib`, `node --test 'visualizador/tests/navegador/*.test.ts'`, mirando que no son 0, y `node visualizador/medir.ts`: 0 pisadas, 0 cambios de lado, 0 rótulos pisados y 0 pasos perdidos.

  En la página de prueba, mirar una captura de: la entrada; «Listado por páginas» en «Ahora», en «Antes» y con comparar; `front/api` centrada; una pantalla; y el compacto a 435×301. Todas a un tamaño que tendrá en la app. Borrar las capturas. Mirar que no quedan procesos, carpetas temporales ni `salida/` en `git status`, y que `index.ts` solo exporta la API.

- [✅] Completar la wiki del visualizador
  Cargar el skill `k-wiki` y seguirlo. En la documentación del visualizador de `agents_wiki/human-code/`, lo de la fase 5 de [Documentación](tareas-2-visualizador.md#documentación): Antes y Después, borrados, comparar, `compacto` y la cámara guardada; una tabla de «si quieres cambiar esto, toca aquello»; lo que la app tiene que saber para usarlo; las medidas y el peso finales; y lo que no está probado (Firefox, Safari, lectores de pantalla, más de dos raíces y otra rama). Añadir a `ADR.md` el cuarto ADR de esa sección.

  Releer todo lo del visualizador y corregir lo que las fases hayan dejado viejo, con las `description` iguales a las de `agents_wiki/index.md`. La wiki no cita los planes. Hecha cuando lo que afirman las páginas se ve en el código.
