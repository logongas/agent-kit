---
description: Fase 2 del escáner - la configuración, las dos versiones sacadas de git sin escribir en el repositorio, las piezas de Angular y de Spring, las carpetas, los estados y la orden escanear.
---

# Fase 2 · Ficheros, piezas y carpetas

Deja la orden `escanear`, que saca de cualquier repositorio un `grafo.json` válido con sus nodos, estados, líneas, ficheros y lo que queda fuera. `relaciones`, `pantallas`, `vistas` y `avisos` van vacías, y ninguna pieza es todavía `receta`: la página se abre, pero sin flechas. Reglas del código, en [Cómo queda](tareas-4-escaner.md#cómo-queda).

- [ ] Leer la configuración del proyecto
  `human-code/lib/escaner/configuracion.py`, según [La configuración](diseno/4-escaner.md#la-configuración) y [`raices`](diseno/4-escaner.md#raices).

  ```python
  @dataclass(frozen=True)
  class Raiz:
      nodo: str; ruta: str; adaptador: str
      tests: str | None; omitir: tuple[str, ...]; agrupar: tuple[str, ...]
      nombres: dict[str, str]; urls: dict[str, str]
  @dataclass(frozen=True)
  class Config:
      raices: tuple[Raiz, ...]; rama_principal: str | None; receta_minima: float
      entidades: dict[str, str]; captura: dict            # captura: url, ventana, entrada y pantallas, sin mirar todavía
  def leer_config(repo: str, fichero: str | None, adaptadores: Collection[str]) -> Config
  ```

  Sin `fichero`, `human-code.config.json` de la raíz del repositorio; si no está, el error dice las dos formas de darla y enseña un ejemplo mínimo de dos raíces. Se recogen todos los errores y se dan juntos: campo desconocido a cualquier nivel (con el parecido, si lo hay), falta `raices`, adaptador que no existe (con la lista), una `ruta` o `tests` absoluta, que sale del repositorio o que está dentro de otra, `recetaMinima` fuera de 0 a 1. Las rutas se normalizan: con `/` y sin `/` final. Aquí no se mira si las carpetas existen: lo hace `repartir`, que tiene las dos versiones, y una `ruta` sin ningún fichero en ninguna de las dos es un error que la nombra.

  Tests: la configuración del anexo se lee entera; un caso por cada error; los valores por defecto.

  Hecha cuando pasan los tests del escáner.
- [ ] Sacar de git las dos versiones y lo que ha cambiado, sin escribir en el repositorio
  `human-code/lib/escaner/versiones.py`, el único módulo que llama a git, y `tests/repositorio.py`, el repositorio de mentira de los tests. Según [Contra qué se compara](diseno/4-escaner.md#contra-qué-se-compara) y los pasos 1 y 2 de [Pasos](diseno/4-escaner.md#pasos).

  ```python
  class Cambio(NamedTuple):
      mas: int; menos: int; ruta_antes: str | None         # ruta_antes, solo si se ha renombrado
  @dataclass
  class Comparacion:
      repo: str; base: str; actual: str                    # actual: un commit o "trabajo"
      rama: str                                            # para el título
      rutas_antes: frozenset[str]; rutas_ahora: frozenset[str]
      cambios: dict[str, Cambio]                           # por la ruta de ahora; un borrado, por la de antes
      def textos(self, rutas: Iterable[str], version: str) -> dict[str, str]    # version: "antes" o "ahora"
  def comparar(repo: str, rama_principal: str | None, base: str | None, actual: str) -> Comparacion
  ```

  - **Cada llamada a git** lleva `GIT_OPTIONAL_LOCKS=0` y `-c core.fsmonitor=false -c core.untrackedCache=false`, y va sin las variables `GIT_DIR`, `GIT_INDEX_FILE` y `GIT_WORK_TREE` que pueda haber. Nunca `status`, `add`, `stash` ni `checkout`. `--repo` puede ser una subcarpeta: se usa `rev-parse --show-toplevel`.
  - **La base**: el orden del anexo, probando `origin/<nombre>` antes que `<nombre>`, y `git merge-base`. Sin rama principal, o sin antepasado común, error que pide `--base`.
  - **Antes**: `git ls-tree -r -z <base>`, que da el hash de cada fichero; se saltan los submódulos (modo 160000). **Ahora**, en `"trabajo"`: `git ls-files -z --cached --others --exclude-standard`, sin los que ya no existen en el disco ni los que acaban en `/` (un repositorio dentro de otro); en un commit, `ls-tree`. Un enlace simbólico es el texto de su destino.
  - **Qué ha cambiado** se sabe sin leer nada de git: se calcula en Python el hash de cada fichero del disco (`sha1(b"blob <tamaño>\0" + bytes)`, o `sha256` si los hash miden 64) y se compara con el de `ls-tree`. Si no coincide, se prueba con `\r\n` cambiado por `\n`: un fichero que solo cambia en eso es igual.
  - **Líneas y renombrados**: los distintos se escriben en `<temporal>/a/` y `<temporal>/b/` y se lanza allí `git diff --no-index -M -l0 --numstat -z -- a b`, con `GIT_CONFIG_GLOBAL=os.devnull` y `GIT_CONFIG_NOSYSTEM=1`. Sale con 1 cuando hay diferencias: no es un error. Formato comprobado con git 2.43: **todos** salen con las dos rutas, también los cambiados, `mas\tmenos\t\0a/antes\0b/ahora\0`, con `/dev/null` en el lado que falta y `-` en los números de los binarios. Es un renombrado solo si, quitando `a/` y `b/`, las dos rutas son distintas y ninguna es `/dev/null`; los demás no llevan `ruta_antes`.
  - **Textos**: los de git, todos juntos con `git cat-file --batch`. UTF-8 con `errors="replace"` y `\r\n` pasado a `\n`.

  `tests/repositorio.py` da una clase para crear un repositorio en una carpeta temporal (`escribir`, `borrar`, `renombrar`, `commit`, `rama`), con un autor fijo y sin la configuración de git de la persona, y `foto_de(carpeta)`: un diccionario con cada fichero, **también los de `.git`**, su tamaño, su `mtime_ns` y su hash.

  Tests: un fichero cambiado, nuevo sin seguir, ignorado, borrado, renombrado con `git mv` y sin commitear, renombrado y retocado, con espacios y con `ñ`, binario y vacío; la rama sin commits, con commits propios y a medias **dan los mismos `cambios`**; la principal ha avanzado después de salir la rama; `--actual <commit>`; cada regla de `ramaPrincipal`; `HEAD` suelto; un worktree; y que `foto_de` es igual antes y después, también con el repositorio sin permiso de escritura (`chmod -R a-w`, que se devuelve al acabar; se salta si se es root).

  Hecha cuando pasan los tests del escáner.
- [ ] Saber de qué pieza es cada fichero de Angular y de Spring
  `human-code/lib/escaner/adaptadores/`: `base.py`, `angular.py`, `spring.py` y `__init__.py`, con `ADAPTADORES: dict[str, type]`. En esta fase, `reconoce` y `piezas`; `relaciones`, `extremos` y `etiquetas` devuelven vacío y se hacen en la fase 3. Según [Los adaptadores](diseno/4-escaner.md#los-adaptadores).

  ```python
  class Tipo(NamedTuple): id: str; nombre: str
  class Reconocido(NamedTuple): lenguaje: str; es_test: bool
  class Pieza(NamedTuple):
      carpetas: tuple[str, ...]     # las de verdad, desde la ruta de la raíz
      nombre: str                   # el del id
      visible: str                  # el que se lee; casi siempre, el mismo
      tipo: str
      orden: int                    # el de este fichero dentro de su pieza
  class Relacion(NamedTuple): de: str; a: str; clase: str; flujo: str; detalle: str | None     # de y a, RUTAS
  class Extremo(NamedTuple): ruta: str; lado: str; metodo: str; url: str | None; linea: int    # url None: hay una llamada y no se sabe a dónde
  class Adaptador(Protocol):
      nombre: str; tipos: list[Tipo]
      def __init__(self, raiz: Raiz) -> None
      def reconoce(self, ruta: str) -> Reconocido | None
      def piezas(self, rutas: list[str]) -> dict[str, Pieza]
      def relaciones(self, ficheros: dict[str, str]) -> list[Relacion]
      def extremos(self, ficheros: dict[str, str]) -> list[Extremo]
      def etiquetas(self, ficheros: dict[str, str]) -> dict[str, str]                          # etiqueta → RUTA
  ```

  Las rutas son siempre desde la raíz del repositorio. `piezas` recibe las de su raíz en las dos versiones, tests incluidos. Los de la carpeta `tests` de la raíz no llegan aquí: los empareja el núcleo.

  - **angular**: la regla de [su apartado](diseno/4-escaner.md#angular). Para saber si una carpeta no tiene subcarpetas y si algún fichero empieza por su nombre se miran solo los ficheros reconocidos. El nombre de un fichero suelto es el suyo sin `.spec.ts`, `.ts`, `.html` ni `.scss`. El tipo sale de la carpeta más cercana que sea `paginas`, `dialogos`, `componentes` o `api`. Una pieza que es una carpeta directamente dentro de `api/` se ve como `<nombre>-api`.
  - **spring**: la de [su apartado](diseno/4-escaner.md#spring). El tipo, por la carpeta más cercana que sea uno de los ids; los `.sql`, `sql`.

  Tests, con rutas inventadas de nombres neutros: cada ejemplo del anexo, `core/auth`, `app.ts` con `app.html`, un diálogo con su servicio, una carpeta con subcarpetas, un `.spec.ts` que acaba en la pieza de su componente, `package-info.java`, `application.properties`.

  Hecha cuando pasan los tests del escáner.
- [ ] Repartir los ficheros en piezas con su estado y montar las carpetas
  `human-code/lib/escaner/piezas.py` y `arbol.py`. Según los pasos 3, 4, 5 y 9 de [Pasos](diseno/4-escaner.md#pasos), [Estado](diseno/4-escaner.md#estado) y [Lo que queda fuera del mapa](diseno/4-escaner.md#lo-que-queda-fuera-del-mapa).

  ```python
  @dataclass
  class PiezaGrafo:
      id: str; nombre: str; tipo: str; raiz: Raiz
      carpetas: tuple[str, ...]            # las del id, con las omitidas ya quitadas
      ficheros: list[str]; tests: list[str]; ruta_antes: dict[str, str]
      en: str; estado: str; mas: int; menos: int
      padre: str | None = None; receta: dict | None = None
  @dataclass
  class Reparto:
      piezas: dict[str, PiezaGrafo]
      de_ruta: dict[str, str]              # ruta de ahora o de antes → id de su pieza
      lenguajes: dict[str, str]; fuera: list[dict]; avisos: list[str]
      adaptadores: list[tuple[Raiz, Adaptador]]
  def repartir(config: Config, comparacion: Comparacion) -> Reparto
  def montar(reparto: Reparto) -> list[dict]       # arbol.py: las carpetas del JSON; pone padre y nombre en las piezas
  ```

  - El `id` es `nodo`, las carpetas que no están en `omitir` y el nombre. La clave `"."` de `nombres` solo vale para los ficheros sueltos de la raíz.
  - **Un renombrado** es de la pieza de su ruta de ahora: la de antes no crea otra, y `de_ruta` lleva las dos.
  - El orden de los ficheros es el que da el adaptador y, a igualdad, el alfabético.
  - Los tests de la carpeta `tests` van a la única pieza de esa raíz que se llama como él sin `Test`, `Tests` o `IT`.
  - Dos piezas de sitios distintos con el mismo `id`: error que dice los dos sitios y qué carpeta quitar de `omitir`. Una pieza que se llama como una carpeta (`util/fecha.ts` junto a `util/fecha/`) añade a su `id` la extensión de su primer fichero.
  - Un renombrado sin líneas cambiadas es `igual`, con su `rutaAntes`. Una pieza que pierde un fichero es `cambiado`.
  - **El árbol** se monta de dentro hacia fuera. Una carpeta de `agrupar` no es un nodo: su nombre se une al de la siguiente (`features/territorio`, en el ejemplo del anexo). Las claves de `nombres` cambian el nombre visible. Una carpeta con una sola pieza se sustituye por ella, y su nombre lleva delante solo el de la carpeta donde estaba, salvo que ya lo contenga sin distinguir mayúsculas: `core/auth`, pero `SesionMapper` y no `mapper/SesionMapper`. Una carpeta con una sola carpeta dentro desaparece y le deja su nombre (`a/b`). Los nodos sin padre no se quitan.
  - `en` de una carpeta sale de sus piezas: `"ambas"` si alguna existe en cada versión.

  Tests: los cinco estados menos `receta`; los tres motivos de `fuera`, con un borrado y un renombrado; un test suelto y uno ambiguo; los dos choques de `id`; `omitir`, `agrupar` y `"."`; una cadena `a/b/c` que se pliega, una carpeta con una sola pieza, y las dos cosas a la vez; las piezas borradas siguen en el árbol.

  Hecha cuando pasan los tests del escáner.
- [ ] Añadir la orden escanear
  `human-code/lib/escaner/escanear.py` y la orden, con los argumentos de [Órdenes](diseno/4-escaner.md#órdenes).

  ```python
  def escanear(config: Config, comparacion: Comparacion, titulo: str | None) -> tuple[dict, list[str]]     # grafo y avisos
  ```

  Une lo anterior, pone los cinco `estados` con sus nombres y colores de [la raíz del ejemplo del anexo 1](diseno/1-grafo-json.md#ejemplo), los `tipos` que se usan, `ficheros` (los de las piezas y los de sus tests, hayan cambiado o no), y lista los nodos con las carpetas antes que lo que llevan dentro y por `id`. El título, sin `--titulo`, es la rama. Antes de escribir pasa `comprobar_grafo`: si falla, es un error del escáner, y lo dice así. Avisa de los tests sin pieza y de cuántos ficheros quedan fuera, y si en la carpeta hay un `vistas.json` recuerda lanzar `validar`.

  **`--salida` no puede estar dentro del repositorio mirado**, ni con enlaces simbólicos por medio (`os.path.realpath`): es un error que lo explica. Se comprueba lo primero. Si la carpeta no existe, se crea.

  Tests, con un repositorio de mentira que tiene un front de Angular y un back de Spring pequeños: el grafo cumple `comprobar_grafo`; sin commitear y commiteado da lo mismo, salvo `comparacion`; dos ejecuciones dan los mismos bytes; una salida dentro del repositorio falla y no crea nada; `foto_de` no cambia; y el recorrido entero por `human-code.sh`, de `escanear` a `construir`.

  Hecha cuando pasan los tests del escáner.
- [ ] Comprobar que todo funciona
  `just build` y `just test-offline-fast` pasan. Además, se escanea el proyecto de prueba de [encargo.md](notas/encargo.md), **solo leyendo**, con la configuración del anexo 4 en un fichero temporal y `--config`, y la salida en otra carpeta temporal. Tiene que salir con 0. Los números solo se apuntan, porque el proyecto sigue cambiando (el 2 de enero eran 152 piezas). Se comprueba que no se ha escrito nada en él comparando, antes y después, `find <proyecto> -newer <marca>` y el `sha256sum` del índice que da `git rev-parse --git-path index`. El HTML que da `construir` se abre y se ve el mapa. Las carpetas temporales se borran.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`. En `agents_wiki/human-code/escaner.md`: la configuración, cómo se sacan las dos versiones, cómo se reparten los ficheros en piezas y se monta el árbol, qué va a `fuera`, y que nada escribe en el repositorio mirado, cómo se consigue y qué test lo comprueba. En `agents_wiki/human-code/ADR.md`, «El escáner nunca escribe en el repositorio que mira» y «La rama se compara con el `merge-base`, no con `HEAD`», con el texto de [Documentación](tareas-4-escaner.md#documentación), si no están ya. Si cambia una `description`, también en `agents_wiki/index.md`.
