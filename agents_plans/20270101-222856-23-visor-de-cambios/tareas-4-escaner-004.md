---
description: Fase 4 del escáner - pantallas.json y las vistas de las pantallas, la orden capturar con Playwright, sus pruebas con una página de mentira y el ejemplo rehecho con el escáner.
---

# Fase 4 · Pantallas y capturas

Deja las pantallas en el grafo, con una vista para cada una, y la orden `capturar`. Sin Playwright ni capturas, todo lo demás sigue funcionando. Al acabar, `human-code/example/` lo ha hecho el escáner de verdad. Reglas del código, en [Cómo queda](tareas-4-escaner.md#cómo-queda).

- [ ] Poner en el grafo las pantallas de pantallas.json y sus vistas
  En `human-code/lib/escaner/pantallas.py`, y su llamada en `escanear.py`. El módulo es de la pieza 1 y ya tiene, con sus tests, `alcance(raiz, relaciones)` y `vistas_de_pantallas(nodos, relaciones, pantallas)`, con lo de «abre», «http», `visibles` y `abiertas` resuelto. **Se usan como están.** Falta leer `pantallas.json` y quitar lo que ya no vale. Según [`pantallas`](diseno/1-grafo-json.md#pantallas), [Las vistas de las pantallas](diseno/4-escaner.md#las-vistas-de-las-pantallas) y, de las [comprobaciones de `escanear`](diseno/4-escaner.md#escanear), lo que ya no vale.

  ```python
  def poner(grafo: dict, leidas: list[dict]) -> tuple[list[dict], list[dict], list[str]]    # pantallas limpias, sus vistas y los avisos
  ```

  - `poner` limpia las pantallas, mirando lo que alcanza cada una con `alcance`, y saca las vistas de las que quedan con `vistas_de_pantallas`.
  - Lo que ya no vale se quita y se avisa, sin fallar. Una pieza de `raiz` tiene que existir **ahora** (`existe_ahora`, de `Indice`): una página que la rama ha borrado sigue en el grafo, con `en: "antes"`, y si se deja su pantalla, `errores_de_vistas` rechaza la vista y no sale ningún grafo.
  - Un `pantallas.json` mal formado sí es un error, y el mensaje nombra ese fichero. La forma (sin `id`, sin tamaño) la dice `esquema.errores` con `definicion("pantalla")`, que mira las pantallas de una en una. Lo demás lo mira `poner`, antes de quitar nada: dos pantallas con el mismo `id` y, en cada una, dos zonas con el mismo `id` (las dos cosas, con `repetidos`, de `grafo.py`), zonas que no van de mayor a menor superficie y una `fuera` sin `rotulo`.
  - `escanear` pasa también las vistas que salen por `errores_de_vistas`, porque `comprobar_grafo` no las mira. Si falla, es un error del escáner.
  - Si no hay `pantallas.json`, no hay pantallas ni avisos.

  Tests, añadidos a `test_pantallas.py`, que sigue pasando como está: los tres avisos del anexo, cada uno quitando solo lo suyo; una pantalla cuya `raiz` está en el grafo solo con `en: "antes"`, que se quita con su aviso y no hace fallar `escanear`; una pantalla con `imagen: null`; un `pantallas.json` mal formado, con un caso por cada error de arriba; sin él. Y en `test_foto.py`, las ocho pantallas de la rama 23 con las piezas visibles: 13, 23, 22, 28, 21, 23, 30 y 21, en el orden de `capturas-ejemplo`. Sus datos van en `human-code/example/pantallas.json`; si no existe, se saca de las `pantallas` de `example/grafo.json`.

  Hecha cuando pasan los tests del escáner.
- [ ] Leer y comprobar los pasos de las capturas
  En `human-code/lib/escaner/configuracion.py`, según los campos de [`capturar`](diseno/4-escaner.md#capturar).

  ```python
  def leer_captura(config: Config, url: str | None, entorno: Mapping[str, str]) -> Captura
  @dataclass(frozen=True)
  class Captura:
      url: str; ancho: int; alto: int; entrada: tuple[dict, ...]
      pantallas: tuple[dict, ...]          # en un orden en el que `desde` va antes
      secretos: dict[str, str]             # variable → valor, para no enseñarlos
      def tapar(self, texto: str) -> str   # cambia cada valor de un secreto por ${VARIABLE}
  ```

  Errores, todos juntos: sin `url`; sin `pantallas`; `id` repetido o que no cumple la regla del grafo, minúsculas, números y guiones (se toma del esquema, `definicion("pantalla")`, para no tener dos: si no, `Mi_Pantalla` se capturaría y después la rechazaría `escanear`); `url` y `desde` a la vez, o ninguna; `desde` que no existe o en círculo; una `accion` desconocida o con campos que no son suyos; un elemento sin `rol` ni `selector`, o con los dos; `cual` que no vale; una variable de entorno sin definir, diciendo cuál. Solo se miran las variables de `texto` y `url`.

  Tests: el ejemplo del anexo se lee; un caso por error, también `Mi_Pantalla`; `tapar` con un secreto contenido en otro.

  Hecha cuando pasan los tests del escáner.
- [ ] Capturar las pantallas y medir dónde está cada componente
  `human-code/lib/escaner/capturar.py` y la orden `capturar`, según [`capturar`](diseno/4-escaner.md#capturar) y [Las zonas](diseno/4-escaner.md#las-zonas). Es el único módulo que importa `playwright`, dentro de la función, y nadie lo importa al arrancar.

  - **Playwright** está en un entorno propio, `${XDG_DATA_HOME:-~/.local/share}/human-code/venv`. Si el Python actual no lo tiene y ese entorno existe, la orden se vuelve a lanzar con su `python` (`bin/` o `Scripts/`), una sola vez: una variable de entorno evita el bucle. Si no hay ninguno, el error da las tres órdenes, con las rutas ya puestas: crear el entorno, `pip install playwright` y `playwright install chromium`. Si falta solo el navegador («Executable doesn't exist»), da la última.
  - **Las piezas** se sacan con `repartir` sobre una versión de antes vacía, sin necesitar la rama principal: `versiones.solo_ahora(repo) -> Comparacion`. Una `raiz` que no es una pieza es un error antes de abrir el navegador, con el `id` más parecido.
  - **El recorrido**: un contexto con la ventana pedida, `locale` `es-ES` y `reduced_motion="reduce"`; `entrada` una vez; y cada pantalla desde el principio de su cadena de `desde`. Tras cada paso se espera a `networkidle`, 5 segundos como mucho y sin fallar: una aplicación con conexiones abiertas no se queda quieta nunca. La foto es de la ventana, con `animations="disabled"`.
  - **Elementos**: `get_by_role(rol, name=nombre, exact=exacto)` o `locator(selector)`, dentro de `dentro`. Varios sin `cual` es un error que dice cuántos hay.
  - **Zonas `"contiene"`**: las etiquetas del adaptador que salen como `<etiqueta` en los textos de la última pieza de `raiz`. De cada una, el primer elemento visible, buscando primero dentro del último `[role=dialog]` visible, para no medir la página que hay detrás. El rectángulo es `bounding_box()` y, si es `None` (`display: contents`), el de un `Range` sobre su contenido. Se quitan las que contienen a otra, las de tamaño cero y las que no están, estas con un aviso.
  - **Zonas `"abre"`**: antes del primer `"pulsar"` de los pasos propios de una pantalla con `desde`, se mide ese elemento y se apunta en la pantalla de `desde`.
  - Coordenadas enteras; `fuera` si menos de la mitad del área está en la ventana. Orden y nombres, los del anexo; con dos `id` iguales en una pantalla, `-2`.
  - **Errores**: dicen la pantalla, el número del paso y qué se buscaba. Si la aplicación no responde (`net::ERR_…`), lo dicen con la URL. **Todo mensaje pasa por `tapar`**: Playwright escribe en los suyos el texto que iba a teclear.
  - Nada se escribe hasta que todas han salido bien: primero los PNG y al final `pantallas.json`. La salida no puede estar dentro del repositorio mirado, como en `escanear`.

  Tests sin navegador: el mensaje cuando no hay Playwright, con un entorno falso y otro que no existe; que no entra en bucle; las cuentas de las zonas (`fuera`, orden, las que contienen a otra, nombres repetidos), en funciones puras.

  Hecha cuando pasan los tests del escáner y `human-code.sh capturar` explica qué falta en esta máquina, donde Playwright para Python no está instalado.
- [ ] Probar capturar con una página de mentira
  `human-code/lib/escaner/tests/navegador/`: una página HTML con su JavaScript, servida por `http.server` en un puerto libre, y `test_capturar_navegador.py`. La página tiene una entrada con usuario y contraseña, un listado, un diálogo que se abre al pulsar una fila, otro que se abre desde él, un componente con `display: contents`, uno más abajo de la ventana y otro repetido detrás del diálogo. El repositorio es de mentira, con componentes de Angular que usan esas etiquetas.

  Va en `scripts/test-offline-slow.sh`, en un bloque propio, `"capturar de human-code"`: crea un entorno temporal con `python3 -m venv`, instala `playwright`, lanza `playwright install chromium`, pasa los tests con ese Python y lo borra al acabar, también si falla. Necesita red, como `just setup`. Comprobado el 2 de enero de 2027: `playwright` 1.66.1 se instala así en esta máquina. El descubrimiento de `test-offline-fast` no puede encontrar estos tests: la carpeta `navegador/` va sin `__init__.py`.

  Se comprueba: los PNG miden lo que la ventana; las zonas, con un píxel de margen; las `"abre"` y las `fuera`; la cadena de tres pantallas; un selector que da dos elementos; un elemento que no está; la aplicación parada; que la contraseña no sale en ningún mensaje, tampoco al fallar el paso que la escribe; que tras un fallo no queda nada escrito; que el `pantallas.json` lo acepta `escanear`; y que `foto_de` del repositorio no cambia.

  Hecha cuando el bloque pasa, lanzado suelto.
- [ ] Rehacer el ejemplo con el escáner
  `human-code/lib/escaner/tests/foto.py --rehacer` monta la foto, la escanea con la configuración y el `pantallas.json` del ejemplo, le une `vistas.json` y escribe `human-code/example/grafo.json`. **Conserva del anterior `comparacion` y `fuera`**, que la foto no puede saber: la base es un commit de otro repositorio y los 284 ficheros de fuera no están en ella.

  Antes, añadir a `human-code/example/human-code.config.json` lo de [`capturar`](diseno/4-escaner.md#capturar), que la pieza 1 dejó sin poner: `url` `http://localhost:4200`, la `entrada` del ejemplo del anexo y las ocho pantallas, con el `id`, el `nombre`, la `raiz` y la `nota` de `example/pantallas.json` y en su orden. Se llega a cada una así (en las que salen de otra, `pulsar` una celda; en las dos que salen de un diálogo, con `dentro` el último `dialog`):

  | `id` | De dónde sale | Pasos |
  |---|---|---|
  | `menu` | `/panel` | pulsar el botón «Territorios» |
  | `comunidades`, `provincias`, `municipios` | `/panel/territorios/comunidades-autonomas`, `…/provincias` y `…/municipios` | |
  | `comunidad` | `desde` `comunidades` | «Comunitat Valenciana» |
  | `provincia` | `desde` `comunidad` | «Valencia/Val», en el diálogo |
  | `municipio` | `desde` `provincia` | «Ademuz», `exacto`, en el diálogo |
  | `municipio-suelto` | `desde` `municipios` | «Ababuj», `exacto` |

  No se ejecuta: haría falta arrancar el proyecto de prueba. Un test comprueba que `leer_captura` la acepta, con un entorno de mentira, y que sus pantallas son las de `pantallas.json`. En la wiki se dice que no se ha lanzado, y que al lanzarla «Provincias» perdería su zona `abre-provincia-detalle`: está puesta a mano, y `capturar` solo saca una `"abre"` en la pantalla que es el `desde` de otra. No se añade una novena pantalla para conservarla.

  Después se quita de `test_foto.py` la lista de diferencias pendientes: el ejemplo y lo que da el escáner son iguales, menos esos dos campos. Un test comprueba que `--rehacer` no cambiaría nada. Con el ejemplo nuevo se lanzan los tests del grafo, del visualizador y de la app: si alguno falla, se mira quién incumple el anexo y se arregla ese; si hay que cambiar código de otra pieza, se apunta en `notas/registro.md` de la carpeta del plan. Nunca se toca un número de un test solo para que pase.

  Hecha cuando pasan `just test-offline-fast` y los tests de navegador de human-code de `test-offline-slow`.
- [ ] Comprobar que todo funciona
  `just build` y `just test-offline-fast` pasan, y también los bloques de human-code de `just test-offline-slow`, lanzados sueltos. Además, con una copia temporal del ejemplo, `construir` da un HTML en el que se ven las ocho pantallas con sus capturas, pulsar una zona selecciona su pieza, y con `capturas/` borrada se construye igual, con ocho avisos. `git status --short` no enseña nada fuera de `human-code/`, `scripts/` y, si ha hecho falta, el registro. No queda ningún proceso ni carpeta temporal.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`. En `agents_wiki/human-code/escaner.md` (o en una página propia, `capturas.md`, si no cabe): cómo se capturan las pantallas, de dónde salen las zonas y las vistas, el entorno de Playwright, que los secretos van por variables de entorno y nunca salen en un mensaje, qué prueba la página de mentira, cómo se rehace el ejemplo y que la parte de capturar de su configuración está escrita pero no se ha lanzado, con la zona de «Provincias» que se perdería al hacerlo. En `agents_wiki/index.md`, la fila de `just test-offline-slow`, con el bloque nuevo y lo que tarda, medido, y la línea de la página si es nueva.
