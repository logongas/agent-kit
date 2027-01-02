---
description: Fase 1 del escáner - el comando human-code.sh, las órdenes validar y construir sobre el comprobador de la pieza 1, y sus tests en test-offline-fast.
---

# Fase 1 · El comando, validar y construir

Deja el comando `human-code.sh` con sus dos últimas órdenes. Con el `grafo.json` de ejemplo y un `vistas.json` se obtiene el HTML sin Node. El comprobador ya lo dejó hecho la pieza 1: aquí se usa y se completa. Las reglas del código están en [Cómo queda](tareas-4-escaner.md#cómo-queda).

- [ ] Crear el comando human-code.sh y la base del escáner
  Ficheros: `human-code/human-code.sh`, `human-code/human-code.cmd`, `human-code/lib/human_code.py` y, en `human-code/lib/escaner/`, `cli.py` y `comun.py`. El paquete, su `tests/` y su bloque en `scripts/test-offline-fast.sh` ya existen.

  Los lanzadores siguen a `agent-progress/agent-progress.sh` y `.cmd`, pero sin venv: el primero de `python3`, `python` y `py` que sea 3.8 o posterior (`-c "import sys; sys.exit(sys.version_info < (3, 8))"`); si no hay, «human-code: falta Python 3.8 o posterior» y 1. El `.sh` resuelve su ruta con `readlink -f`, porque se lanza desde un enlace, y tiene permiso de ejecución. Lanzan `python -B lib/human_code.py "$@"`: el `-B` evita los `__pycache__`. `human_code.py` solo llama a `escaner.cli.main(sys.argv[1:])` y sale con su código.

  ```python
  # comun.py
  class ErrorHumanCode(Exception): ...
  def escribir(ruta: str, contenido: str | bytes) -> None   # temporal en la misma carpeta y os.replace; si falla, borra el temporal. El texto, en UTF-8 y con "\n"
  def leer_json(ruta: str) -> Any                           # si no existe o no es JSON, ErrorHumanCode con la ruta y la línea
  def texto_json(datos) -> str                              # ensure_ascii=False, indent=1 y salto final: el mismo formato siempre
  # cli.py
  def main(argv: list[str]) -> int                          # 0 bien, 1 falla. argparse con subórdenes y ayuda en español
  ```

  Cada orden es una función que recibe los argumentos y devuelve la lista de avisos; `main` los escribe en la salida de error con «Aviso: » delante y convierte `ErrorHumanCode` en su mensaje y un 1, sin traza. Un error de uso de argparse también sale con 1. Solo se ofrecen las órdenes que ya existen: se irán añadiendo.

  Tests: `escribir` deja el fichero entero y ningún temporal, también si falla; un JSON roto da un mensaje con su ruta; `main` sin orden o con una desconocida sale con 1; el `.sh` funciona a través de un enlace simbólico y desde otra carpeta. Además, `test_reglas.py`, que vale para todo lo que venga después y recorre los `.py` de `human-code/lib` (sin `node_modules`): se analizan con `ast.parse(..., feature_version=(3, 8))`, llevan `from __future__ import annotations` (menos los `__init__.py` vacíos), y ninguno fuera de `tests/` contiene `fpmislata`, `municipio`, `provincia`, `territorio`, `trabajador` ni `mlt-`, sin distinguir mayúsculas.

  Hecha cuando `human-code/human-code.sh --help` sale con 0 y `just test-offline-fast` pasa con los tests nuevos.
- [ ] Completar el Indice del grafo con lo que le falta al escáner
  `human-code/lib/escaner/grafo.py` es de la pieza 1 y ya comprueba el grafo entero menos las vistas y los avisos. `comprobar_grafo` y lo que ya tiene `Indice` no cambian de firma ni dejan de ver nada; los mensajes solo ganan una ayuda al final. `esquema.py` no se toca. Se añade:

  ```python
  class Indice:
      def piezas_de(self, id) -> list[str]             # las piezas de dentro, a cualquier profundidad, por id; ella misma, si es una pieza
      def saltos_hacia(self, y) -> list[str]           # lo contrario de saltos_desde: de dónde se llega a y con un salto válido
  def parecido(id: str, ids: Iterable[str]) -> str     # " ¿Querías decir «…»?" con el más parecido (difflib.get_close_matches), o ""
  ```

  `parecido` se usa en los errores de `grafo.py` que nombran un `id` que no existe: un `padre`, una punta de una relación, `receta.de`, la `raiz` o el `nodo` de una zona. El texto de antes se queda y la ayuda va detrás. Si no hay ninguno parecido, el mensaje no cambia.

  Tests, en el `test_grafo.py` que ya hay y sobre copias de `human-code/lib/grafo/tests/minimo.json`, sin hacer otro grafo: `piezas_de` una carpeta, una pieza y una raíz; `saltos_hacia` directo y a través de una interfaz, y que para todo par de piezas dice lo mismo que `saltos_desde`; un `id` con una errata propone el bueno, y uno que no se parece a nada no propone ninguno.

  Hecha cuando pasan los tests del escáner, también los que ya había.
- [ ] Añadir la orden validar, que comprueba vistas.json y lo une al grafo
  En `human-code/lib/escaner/validar.py` y la orden `validar <carpeta>`. De la pieza 1 ya está `errores_de_vistas(indice, vistas, avisos)`, que mira casi todo [lo que rechaza `validar`](diseno/4-escaner.md#lo-que-rechaza-validar), con un test por regla. Ni se reescribe ni cambia de firma. Se añade:

  ```python
  def validar(grafo: dict, vistas: dict) -> list[str]      # TODOS los errores. Llama a errores_de_vistas(Indice(grafo), vistas["vistas"], vistas["avisos"])
  def unir(grafo: dict, vistas: dict) -> dict              # un grafo nuevo: conserva las vistas de grupo "pantalla", pone las de vistas.json detrás y sustituye los avisos
  ```

  - `validar` mira además lo que solo es de `vistas.json`: que la raíz sea un objeto con las listas `vistas` y `avisos` y ningún otro campo, que ninguna vista sea del grupo `"pantalla"` y que ningún `id` empiece por `pantalla-`. Si falla la forma de la raíz, da solo eso.
  - La orden lee `grafo.json` y `vistas.json` de la carpeta, lanza `comprobar_grafo` y `validar` y, si no hay errores, escribe `grafo.json`; si los hay, no escribe nada, los da todos y sale con 1.
  - Ayudas nuevas en los mensajes de `errores_de_vistas`, que ahorran vueltas al agente que lo escribe. Que al revés sí vale ya lo dice:
    - Salto que no existe, tampoco al revés: lista los `saltos_desde` su `de`.
    - `marca` que no está en sus líneas: si está en otra línea del fichero, dice cuál.
    - Un `id` desconocido: el `parecido`.

  Tests, en el `test_validar.py` que ya hay, sobre el grafo mínimo y sus propias vistas: las reglas nuevas y cada ayuda, con y sin algo que proponer; un campo de más en la raíz. De la orden, en una carpeta temporal: con varios errores salen todos y los bytes de `grafo.json` no cambian; validar dos veces deja lo mismo; las vistas de las pantallas se conservan; y el `vistas.json` del ejemplo pasa. Los casos de la pieza 1 siguen pasando; si un test suyo compara un mensaje entero que ahora lleva una ayuda, se le añade la ayuda, sin quitarle nada.

  Hecha cuando pasan los tests y, con una copia del ejemplo en una carpeta temporal, `human-code.sh validar` sale con 0.
- [ ] Unir construir al comando
  `human-code/lib/escaner/construir.py` ya está hecho, con `incrustar(plantilla, grafo)` y `construir(carpeta, salida=None)`, y se lanza suelto. Aquí pasa a ser la orden `construir <carpeta> [salida]` de `human-code.sh`. Si no existiera, se escribe según [`construir`](diseno/4-escaner.md#construir) y [la wiki](/agents_wiki/human-code/plantilla.md).

  - Usa `ErrorHumanCode`, `leer_json` y `escribir` de `comun.py`, en vez de lo suyo.
  - Mira primero el `formato` del grafo contra el de la plantilla, con el mensaje que dice qué hacer, y después lanza `comprobar_grafo`, y falla con sus errores. Al revés, otro `formato` saldría como un error del esquema, que no dice qué hacer.
  - Una `imagen` que sale de la carpeta (`../` o una ruta absoluta) es un error; una que ya es `data:` se deja; valen png, jpg y webp.
  - Al acabar, la orden escribe la ruta absoluta del HTML.
  - Se quita el arranque suelto, y quien lo usaba pasa a `human-code/human-code.sh construir`: el apoyo de los tests de navegador de la app, los scripts y las páginas de la wiki (`grep -rn "construir.py"` fuera de `agents_plans/`).

  Tests: los que ya hay en `test_construir.py` siguen pasando sin aflojar ninguno (sus grafos salen del mínimo, así que cumplen el contrato; si alguno no lo cumple, se corrige el grafo y no el test), y se añaden uno por cada cosa nueva de arriba. Si falta alguno de estos, se escribe: los textos tramposos dentro de un aviso vuelven iguales, cero y dos huecos, otro `formato`, imagen que falta, `grafo.json` no cambia.

  Hecha cuando pasan los tests del escáner y los de navegador de la app, y el ejemplo, en una copia temporal, da un `human-code.html` que se abre con `file://` sin errores en la consola.
- [ ] Comprobar que todo funciona
  `just build` y `just test-offline-fast` pasan. Además, en una copia temporal de `human-code/example`: `human-code.sh validar` y `construir` salen con 0; con un salto inventado en `vistas.json`, `validar` sale con 1, lo explica y deja `grafo.json` igual (`sha256sum`); y los dos funcionan con un `PATH` sin Node. `git status --short` no enseña ningún `__pycache__` ni nada fuera de `human-code/` y `scripts/`. Las carpetas temporales se borran.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`. Crear `agents_wiki/human-code/escaner.md`: qué es el escáner, sus módulos y de qué se encarga cada uno, la carpeta de salida y quién escribe cada fichero, qué garantiza `validar` y qué no puede comprobar, y cómo mete `construir` los datos. Añadir su línea en `agents_wiki/index.md` y, en la tabla de recetas, `human-code/lib/escaner` en `just test-offline-fast`, si no está ya. Añadir a `agents_wiki/human-code/ADR.md` «Las vistas las escribe un agente y las comprueba el programa», con el texto de [Documentación](tareas-4-escaner.md#documentación), si no está ya. La wiki no enlaza los planes.
