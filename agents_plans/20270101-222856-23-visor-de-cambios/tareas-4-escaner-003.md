---
description: Fase 3 del escáner - las relaciones de Angular y de Spring, front con back por la URL, la receta repetida y la comprobación contra la foto de la rama 23.
---

# Fase 3 · Relaciones y recetas

Deja el grafo completo menos las pantallas: quién usa a quién en las dos versiones, el front unido al back y las piezas que son una receta repetida, con los números de la rama 23 comprobados por un test. Las expresiones regulares y las reglas que ya dan esos números están en [prueba-escaner.py](tareas-4-escaner/prueba-escaner.py): se consultan para no volver a tropezar, y se escribe código legible. Reglas del código, en [Cómo queda](tareas-4-escaner.md#cómo-queda).

- [ ] Sacar las relaciones, las llamadas HTTP y las etiquetas de Angular
  En `human-code/lib/escaner/adaptadores/angular.py`, los métodos `relaciones`, `extremos` y `etiquetas` de [su apartado](diseno/4-escaner.md#angular), con las interfaces de la tarea de los adaptadores de la [fase 2](tareas-4-escaner-002.md). Las relaciones son entre rutas, solo de ficheros que no son tests; el núcleo las junta por piezas.

  - **Importaciones**: `import … from`, `import type`, `import '…'`, `export … from` e `import('…')`, con comillas simples o dobles y en varias líneas, solo de rutas que empiezan por `.`. El destino es la ruta con `.ts` o, si no está, con `/index.ts`; uno que no existe no es una relación.
  - `"abre"` si la pieza del destino es un diálogo; si no, `"usa"`. `flujo: "no"` en los tres casos del anexo. Con `import { A as B }` cuenta `A`; en `{ type A, B }` cada nombre se mira por separado.
  - **Llamadas**: `http.get|post|put|patch|delete` y `httpResource`, **solo si les sigue `(` o `<`** (si no, son un `import`), con sus tipos genéricos por medio y sin contar comentarios. La URL está dentro de los paréntesis de esa llamada, contándolos: una función de `urls` de la raíz (`apiUrl('Cliente', id)` con `/api` es `/api/Cliente/{}`; los textos van tal cual y lo demás es `{}`; si el primero ya empieza por `/`, no se pone otra), un texto, una plantilla (`` `/api/cliente/${id}` ``, con `{}` en cada `${…}`) o una suma de trozos (`'/clientes/' + id` es `/clientes/{}`). `httpResource` sin método es `GET`. Una llamada cuya URL no se sabe da un extremo con `url: None`, para avisar.
  - **Etiquetas**: los `selector` de `@Component` que son solo una etiqueta (`app-tabla`; no `[appTabla]` ni `button[app]`).

  Tests con textos cortos: uno por cada forma de arriba, un `import` dentro de un comentario, una URL con paréntesis anidados, dos llamadas seguidas en un servicio, un import de tipo y otro directo al mismo destino.

  Hecha cuando pasan los tests del escáner.
- [ ] Sacar las relaciones y los endpoints de Spring
  En `human-code/lib/escaner/adaptadores/spring.py`, `relaciones` y `extremos` de [su apartado](diseno/4-escaner.md#spring). `etiquetas` sigue vacío.

  - **Qué clases nombra**: se quitan los comentarios. Un `import` (también `static` o de una clase interior) vale si su nombre completo, o lo que queda al quitarle trozos por la derecha, es el `package` y el nombre de un fichero del proyecto. De su propio paquete, las palabras con mayúscula inicial que coinciden con un fichero. Un `import` con `*` cuenta para las clases de ese paquete que se nombran. El paquete sale de la línea `package`, no de la ruta.
  - **`implements`** de una clase, un `record` o un `enum`, también en varias líneas y con genéricos: `clase: "implementa"`, `flujo: "inverso"`, de la clase a la interfaz, y **en lugar** de `"usa"`.
  - `flujo: "no"` si el tipo del destino es `dto`, `model` o `entity`.
  - **Tablas**: en las piezas de tipo `dao`, lo que sigue a `FROM`, `INTO`, `UPDATE` y `JOIN`, sin distinguir mayúsculas en el nombre, con el `.sql` que tiene su `CREATE TABLE` (con o sin `IF NOT EXISTS`, comillas o acentos graves). `clase: "datos"`, con la tabla en `detalle`.
  - **Endpoints**: `@RequestMapping` del tipo más `@GetMapping`, `@PostMapping`, `@PutMapping`, `@PatchMapping` y `@DeleteMapping` de cada método, con o sin ruta, y con `value =` o `path =`. Si el tipo no lleva `@RequestMapping`, vale la ruta del método sola.

  Tests con textos cortos: uno por cada forma, un comentario que nombra otra clase, dos clases con el mismo nombre en paquetes distintos, una interfaz con los endpoints y su controlador, y un controlador que los lleva él.

  Hecha cuando pasan los tests del escáner.
- [ ] Juntar las relaciones de las dos versiones y unir el front con el back
  `human-code/lib/escaner/relaciones.py`, y su llamada en `escanear.py`. Según [`relaciones`](diseno/1-grafo-json.md#relaciones) y [Front con back](diseno/4-escaner.md#front-con-back).

  ```python
  def normalizar(url: str) -> str                      # {id} y ${…} → {}; sin lo que va tras "?" ni "/" final
  def relaciones(reparto: Reparto, antes: dict[str, str], ahora: dict[str, str]) -> tuple[list[dict], list[str]]
  ```

  `antes` lleva los textos con sus rutas de antes, para que sus `import` encajen; `reparto.de_ruta` pasa después las dos a la misma pieza. En cada versión: se lanza el adaptador de cada raíz con sus ficheros, se pasa a piezas, se quitan las que van de una pieza a sí misma y se juntan las de igual `de`, `a` y `clase` (de los `flujo`, gana `"directo"` sobre `"no"`; los `detalle`, sin repetir y ordenados). Las `"http"` unen los extremos `"llama"` y `"atiende"` de todas las raíces con el mismo método y URL, con `detalle` `"GET /api/Cliente/{}"`.

  Después se juntan las versiones: la misma, con el mismo `flujo` y `detalle`, es `"ambas"`; si cambia alguno, van dos, una `"antes"` y otra `"ahora"`. Salen ordenadas por `de`, `a`, `clase` y `en`. Se avisa, solo de la versión de ahora, de las llamadas sin nadie que las atienda y de las de URL desconocida, con su fichero y su línea. Un endpoint que nadie llama no es un aviso.

  Tests: los tres valores de `en`; una relación cuyo `detalle` cambia; un renombrado que no pierde las suyas; una llamada suelta; dos endpoints en la misma pareja; el grafo entero pasa `comprobar_grafo`.

  Hecha cuando pasan los tests del escáner.
- [ ] Encontrar la receta repetida
  En `human-code/lib/escaner/receta.py`, y su llamada en `escanear.py`. El módulo es de la pieza 1 y ya tiene, con sus tests, `plural`, `formas` (una lista, de la más larga a la más corta), `sin_acentos` (que no mueve las posiciones y deja la `ñ`), `usadas`, `entidad_propia` y `nombres`. **Se usan como están, sin cambiar sus firmas ni lo que devuelven.** Faltan deducir las entidades y medir el parecido. Según [Receta repetida](diseno/4-escaner.md#receta-repetida) y [`receta`](diseno/1-grafo-json.md#receta).

  ```python
  def entidades(reparto: Reparto, config: Config) -> dict[str, str]                        # singular → plural: vale tal cual como `irregulares` de las funciones que ya hay
  def poner_recetas(reparto: Reparto, config: Config, ahora: dict[str, str]) -> None       # cambia estado y receta de las piezas nuevas
  ```

  - **Entidades**: carpetas hermanas de verdad, sin los tests. En las rutas de cada una, sin extensión, se cambian por `*` las `formas` de su nombre, en singular y en `plural`, todas juntas de la más larga a la más corta; son entidades si un conjunto contiene al otro y el menor tiene al menos dos. **Se descarta una carpeta que se llama como un `id` de `tipos` de su adaptador**: si no, `repository` y `service`, que tienen los mismos ficheros dentro, también lo serían. Se añaden las de `config.entidades`, que mandan.
  - **Acentos**: se busca en `sin_acentos(texto)` y se corta en el texto original, como hace `usadas`.
  - **Parecido**: se agrupan las piezas cuyo `id` queda igual al cambiar cualquier nombre de entidad por una marca. Cada pieza `nuevo` se compara con las demás de su grupo que existen ahora, con `difflib.SequenceMatcher(None, a, b, autojunk=False).ratio()` sobre las líneas ya marcadas, sin espacios en los extremos ni líneas vacías, redondeado a dos decimales; gana la mayor y, a igualdad, el `id` menor. Las líneas marcadas de cada pieza se guardan para no repetir el trabajo.
  - `receta` se escribe también si no llega al límite; el estado solo cambia si llega.
  - **Nombres**: los da `nombres(mia, suya, entidades, irregulares)`, con las rutas y los textos de ahora de cada pieza. Si `entidad_propia` da `None` en alguna de las dos, no se escribe `nombres`.

  Tests, añadidos a `test_receta.py`, que sigue pasando como está: `boton` y `tabla` no son entidades; `service` y `repository` tampoco; un plural irregular por configuración; una entidad con `ñ`; una receta que llega y otra que no; un empate; una pieza sin nombre propio, que no lleva `nombres`; los `nombres` del ejemplo del anexo.

  Hecha cuando pasan los tests del escáner.
- [ ] Comprobar el escáner contra la foto de la rama 23
  `human-code/lib/escaner/tests/foto.py` y `test_foto.py`. La foto sale de `ficheros` de `human-code/example/grafo.json`, no de la carpeta del plan.

  ```python
  def montar(carpeta: str) -> str      # crea el repositorio: lo de antes en un commit de `master`, la `ramaPrincipal` de la configuración, y lo de ahora sin commitear. Todos los textos acaban en salto de línea
  ```

  Los textos del ejemplo ya acaban en salto de línea (se les puso al sacarlos del prototipo): se escriben tal cual. Se escanea con `human-code/example/human-code.config.json` (si no existe, se crea con [la del anexo 4](diseno/4-escaner.md#raices)).

  Tiene que salir, y es lo que comprueba el test:
  - 156 piezas, 46 carpetas y ningún test suelto; 84 piezas existían antes.
  - 25 nuevas, 20 cambiadas, 47 recetas y 64 iguales. Los parecidos de [los valores del anexo](diseno/4-escaner.md#receta-repetida).
  - 399 parejas distintas de `de`, `a` y `clase` ahora, y 184 antes: 361 `usa`, 19 `implementa`, 10 `abre`, 5 `http` y 4 `datos`.
  - 24 peticiones en los `detalle` de las `"http"`, y ningún aviso de llamada suelta.
  - `TrabajadorModuleImpl` `implementa` `ComprobadorUsuario` con `flujo: "inverso"`, y ninguna relación de `back/shared` a `back/trabajador`.
  - El mismo grafo con la foto commiteada en una rama, salvo `comparacion`.
  - **Comparado con `example/grafo.json`**: los mismos `id`, `padre`, `tipo`, `estado`, `lineas`, `ficheros`, `tests` y relaciones. Si algo no cuadra, manda el anexo: se corrige el que esté mal, sin tocar todavía el ejemplo, que se rehace en la fase 4; el test lleva entonces la lista de lo que aún es distinto, con su motivo.

  Hecha cuando pasa `test_foto.py` en menos de 5 segundos.
- [ ] Comprobar que todo funciona
  `just build` y `just test-offline-fast` pasan. Además, se repite, **solo leyendo**, el escaneo del proyecto de prueba de la tarea de comprobar de la [fase 2](tareas-4-escaner-002.md), con sus mismas comprobaciones de que no se escribe nada en él. Se miran sus avisos: cada llamada suelta tiene que ser de verdad (ya no tiene las interfaces `HttpApi`, así que aquí se prueban los endpoints escritos en los controladores) y, si es un fallo del adaptador, se arregla con su test. El HTML se abre: al pasar por una pieza salen sus flechas, y una receta se puede comparar con su hermana. Las carpetas temporales se borran.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`. En `agents_wiki/human-code/escaner.md`: cómo se sacan las relaciones y qué significa su `flujo`, cómo se une el front con el back, cómo se decide que algo es una receta, qué es la foto de la rama 23 y qué comprueba, y **cómo se añade un adaptador** (el `Protocol`, dónde se registra y qué tests lleva). En `agents_wiki/human-code/ADR.md`, «Expresiones regulares y no un analizador de cada lenguaje», con el texto de [Documentación](tareas-4-escaner.md#documentación). Si la página pasa de unas 250 líneas, se parte como dice `k-wiki`.
