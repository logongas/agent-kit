---
description: Fase 5 del escáner - las órdenes carpeta y resumen, el skill do-human-code que elige las vistas, la instalación con el instalador del kit, el README de usuario, la prueba con otras ramas y la prueba de principio a fin.
---

# Fase 5 · Usarlo

Deja human-code listo para cualquiera: se instala con el kit, `/do-human-code` lleva de una rama al HTML, y el README lo cuenta. Reglas del código, en [Cómo queda](tareas-4-escaner.md#cómo-queda).

- [ ] Añadir las órdenes que necesita el skill, carpeta y resumen
  En `human-code/lib/escaner/`: `versiones.py`, `resumen.py` y `cli.py`.

  **`human-code.sh carpeta --repo <carpeta>`** escribe, sin crear nada, dos líneas: la carpeta del proyecto, `${XDG_DATA_HOME:-~/.local/share}/human-code/<proyecto>`, y la de la rama, `<la del proyecto>/<rama>`. `<proyecto>` es el nombre de la URL de `origin` sin `.git` o, sin `origin`, el de la carpeta principal del repositorio (la misma en todos sus worktrees: sale de `git rev-parse --git-common-dir`). `<rama>` es la actual con `/` cambiado por `-` o, con `HEAD` suelto, el commit corto. Cualquier carácter que no valga en un nombre de Windows pasa a `-`.

  **`human-code.sh resumen <carpeta> [--pieza <id>]`** cuenta `grafo.json` en texto, para que un agente elija sin leerlo. Solo lee.

  ```python
  def resumen(grafo: dict) -> str
  def resumen_pieza(grafo: dict, id: str) -> str
  ```

  - El general: qué se compara; cuántas piezas hay de cada estado; por carpeta, las nuevas, cambiadas y borradas con su tipo y sus líneas; **las recetas, en familias** (las piezas unidas por `receta.de`), una línea cada una; **las nuevas que se parecen pero no llegan**, con su parecido y su hermana, que es donde suele estar lo que hay que mirar; las carpetas con relaciones en los dos sentidos; las peticiones de front a back; las pantallas; las vistas que ya hay; y cuántos ficheros hay fuera, por motivo y carpeta. El de la rama 23 no pasa de 300 líneas.
  - El de una pieza: sus ficheros y su estado; a dónde se puede saltar desde ella y desde dónde se llega, con las peticiones, es decir, los [saltos válidos](diseno/1-grafo-json.md#salto-válido) que aceptará `validar`; a qué pantallas llega; y, si tiene `receta`, las líneas que la distinguen de su hermana una vez cambiados los `nombres`, con su número: son la prueba de un «igual, salvo esto».

  Los saltos salen de `saltos_desde` y `saltos_hacia` de `Indice`.

  Tests: las dos órdenes sobre el grafo mínimo (`lib/grafo/tests/minimo.json`); `carpeta` en un worktree, con `origin`, sin él y con una rama con `/`; `resumen --pieza` con un `id` que no existe propone el parecido; en el ejemplo, `municipio-listado` sale entre las que no llegan a receta.

  Hecha cuando pasan los tests del escáner.
- [ ] Escribir el skill do-human-code
  `skills/global/do-human-code/SKILL.md` y `references/`. Es la segunda parte de crear el JSON: lanza el programa y decide lo que exige criterio. Se escribe como los demás skills del kit (mirar `k-human-markdown` y `do-agent-progress`): cabecera con `name`, `description` y `argument-hint`, la frase de que sus órdenes son de bash y en Windows van con la herramienta Bash, e instrucciones cortas. La `description` dice qué hace y cuándo usarlo: cuando se pida ver, entender o revisar en un mapa qué ha cambiado una rama o cómo está construida, o abrir human-code. No nombra el proyecto de prueba, salvo por el ejemplo enlazado.

  Lo que tiene que hacer el agente que lo sigue, en orden:
  1. **Empezar**: si falta la orden `human-code.sh`, decir que se lance `agent-kit-install.sh --human-code` y parar. Saber las carpetas con `human-code.sh carpeta --repo .`. Argumentos opcionales: la rama o el commit base, y «sin capturas».
  2. **La configuración**: `human-code.config.json` de la raíz del repositorio; si no está, el de la carpeta del proyecto en `~/.local/share/human-code/`. Si no hay ninguna, la escribe **ahí, nunca en el repositorio**, mirando el proyecto y su wiki, y dice a la persona dónde está y que puede llevarla al proyecto si quiere compartirla. Cómo se escribe, en `references/configuracion.md`.
  3. **Las pantallas**: elegir las páginas y los diálogos que la rama crea o cambia y los que llevan a ellos, entre 4 y 12, en el orden en que se recorren. Capturar necesita la aplicación arrancada (skill `k-just`), Playwright y quizá un usuario. Se pregunta una sola vez a la persona si las quiere, diciendo qué hace falta; con un no, o si no se puede, se sigue sin ellas. La contraseña va en una variable de entorno, no se escribe en ningún fichero ni se pide que se pegue en el chat.
  4. **Escanear** en la carpeta de la rama, y leer los avisos: una llamada HTTP suelta o muchos ficheros fuera suelen ser un fallo de la configuración, y se corrige antes de seguir.
  5. **Elegir** con `resumen`, `resumen --pieza`, la wiki del proyecto y el código. Qué hace buena a una vista, en `references/vistas.md`.
  6. **Escribir `vistas.json`** en la carpeta de la rama y lanzar `validar` hasta que pase. No se quita un paso solo para que pase: se mira el código. Después, releer cada frase, cada nota «igual / salvo» y cada aviso junto a su código, que es lo que `validar` no puede comprobar.
  7. **Construir** y dar la ruta del HTML, con una línea por vista y lo que no se ha podido hacer. Si ya había un `vistas.json` de antes, se parte de él y se corrige lo que ya no vale.

  Nunca escribe en el repositorio, ni hace commits, ni cambia `grafo.json` a mano.

  `references/vistas.md`: el formato de `vistas.json` campo a campo, entero, porque quien lo usa no tiene el diseño, y el criterio:
  - **Arquitectura**, 4 como mucho, y 2 o 3 casi siempre: una por cada forma de hacer las cosas que la rama estrena o repite, contada con un ejemplo real. Entre 4 y 9 pasos, cada uno con una frase de menos de 60 caracteres que dice qué pasa y no cómo se llama la clase, una o dos líneas de código y su `marca`. Lo que no es un paso pero acompaña, en `flechas`. `notas`: en qué otros sitios es igual y qué se sale. `comparar`, si hay un camino normal con el que contrasta.
  - **Recorridos**, de 1 a 3: una acción de la persona, de la pantalla a la base de datos.
  - **Qué mirar** (`avisos`), de 3 a 5: lo que se sale de la receta, lo que afecta a muchas pantallas, las dependencias en los dos sentidos. Nunca «hay muchos ficheros nuevos».
  - «Es igual» casi nunca es del todo cierto: antes de escribirlo se miran las líneas distintas de `resumen --pieza`.

  `references/configuracion.md`: los campos de `human-code.config.json`, con un ejemplo neutro de Angular y Spring, cómo se elige `omitir` y `agrupar`, y los pasos de las capturas. `references/ejemplo-vistas.json`: un enlace simbólico a `/human-code/example/vistas.json`, como el `ejemplo-spec.md` de `k-human-markdown`.

  Tests, en `human-code/lib/escaner/tests/test_skill.py`: el `.json` enlazado pasa `validar` con el grafo del ejemplo; los bloques de JSON de las dos referencias se leen, y el de la configuración lo acepta `leer_config`; todos los campos que conoce `validar` salen en `vistas.md`, y los de `configuracion.py`, en `configuracion.md`; las órdenes que nombra `SKILL.md` existen en `cli.py`.

  Hecha cuando pasan los tests del escáner.
- [ ] Instalar human-code con el instalador del kit
  En `lib/agent-kit-install.py`, como human-markdown pero sin hook ni programas: solo necesita Python y git. Antes, leer `agents_wiki/instalador/arquitectura.md` y su `ADR.md`.

  - `"human-code"` en `APLICACIONES`, tras `"human-markdown"`, y `LANZADOR_HUMAN_CODE = "human-code.sh"`.
  - `instalar_human_code()`: `enlazar_lanzador` y, en Windows, `escribir_cmd` con `cmd_human_code()` y la marca `human-code\\human-code.cmd`.
  - La opción `--human-code` («human-code: su comando») en `crear_parser()` y `leer_argumentos()`; `--all` pasa a «Las cuatro». Y en `main()` (no va en una VM ni en GitHub), `resolver_aplicaciones()` (se guarda en el config), `aplicaciones_instaladas()`, `instalar_aplicaciones()`, el comentario de `decidir()` (es de la máquina y no convierte una carpeta en un proyecto) y la cabecera del fichero.
  - La pregunta, en `preguntar_aplicaciones()`, tras la de human-markdown: «¿Instalar human-code, para ver en un mapa qué ha cambiado una rama?», con «no» por defecto.

  Tests en `bin/tests/test_agent_kit_install.py`: añadir `human-code/human-code.sh` al kit falso de `crear_kit()`; `--human-code` lo enlaza y lo guarda en el config; `--update` lo pone al día si ya está y no lo instala si no; un fichero ajeno con ese nombre se respeta; en Windows deja el `.cmd`; y los que responden preguntas o cuentan las aplicaciones, con la nueva. Actualizar también las conversaciones y la lista de comandos de `bin/tests/vm/probar.py` y las respuestas de `capturas_instalador()` en `bin/capturas/capturas.py`.

  No se lanza el instalador de verdad contra el `HOME` de la persona: para probarlo, un `HOME` temporal, como hacen los tests.

  Hecha cuando pasa `python3 -B -m unittest discover -s bin/tests`.
- [ ] Escribir el README de human-code y ponerlo en el del kit
  `human-code/README.md`, solo para quien lo usa, con el tono y la forma de `human-markdown/README.md`: qué es y para qué sirve, con una captura; instalarlo (contestar que sí en el instalador, o `agent-kit-install.sh --human-code`); empezar (`/do-human-code` en la rama, qué pregunta y qué da); cómo se lee el mapa (color, altura, carpetas, flechas, leyenda, la frase); las vistas, las pantallas, el código y el diff; qué es un fichero «fuera del mapa»; las capturas y su Playwright, opcionales; dónde queda el resultado, que se puede mandar a otra persona porque es un solo fichero, **y que lleva dentro el código y las capturas**; usarlo a mano, con las órdenes y su orden; la configuración, con un ejemplo neutro; y qué lenguajes entiende. Nada de cómo está hecho por dentro. Cada cosa que afirma de la página se comprueba abriendo el ejemplo.

  En el `README.md` de la raíz: la pregunta nueva en las dos tablas del instalador, la frase de «Si ahora dices que no a…», `do-human-code` en la lista de skills y con su apartado, como los demás, y una línea que presenta la aplicación donde se presentan las otras.

  Las imágenes, `img/human-code/mapa.png` y `img/human-code/codigo.png`, las hace una parte nueva, `human-code`, de `bin/capturas/capturas.py`, que construye el ejemplo en su carpeta temporal y abre el HTML con `file://` como hace con human-markdown. Se lanza y se miran los PNG. Las del instalador cambian con la pregunta nueva: se rehacen con `bin/capturas/capturas.py instalador` si hay docker, Chrome y red; si no se puede, se dice, y las antiguas se quedan.

  Hecha cuando los enlaces de los dos README existen y las órdenes del de human-code se han lanzado tal como están escritas.
- [ ] Probar el escáner con otras ramas
  Lo pide el final del [anexo 4](diseno/4-escaner.md#pruebas): con otra rama se ve lo que se escribió pensando en la 23 sin darse cuenta. **Solo leyendo**, con `GIT_OPTIONAL_LOCKS=0`, la configuración en un fichero temporal con `--config` y la salida en carpetas temporales:

  | Repositorio | `--base` y `--actual` | Qué tiene de distinto |
  |---|---|---|
  | El proyecto de prueba de [encargo.md](notas/encargo.md) | `3c7c882` y `db54313` | Casi todo son cambios sobre lo que ya había y casi nada es receta: al revés que la 23. Vale la configuración del ejemplo |
  | `/home/logongas/Documentos/desarrollo/prueba-bucle-ralph/master` | `a1dab64` y `9460502` | Otro proyecto: `cliente/src/app` en Angular y `servidor/src/main/java/com/example/servidor` en Spring, con todas las clases en un paquete, sin `@RequestMapping` ni SQL, un `apiUrl('/tareas/' + id)` sin prefijo, y ficheros borrados y renombrados con cambios dentro. La configuración se escribe con `references/configuracion.md`, del skill |

  En los dos: `escanear` y `construir` salen con 0; los estados, los renombrados y las líneas cuadran con `git diff -M --stat` del mismo tramo en unos cuantos ficheros mirados a mano; cada aviso es de verdad y cada `id` y cada nombre se entienden; las peticiones del front encuentran su endpoint; ninguna receta es un disparate; y el HTML se abre sin errores en la consola, con `resumen` contando lo mismo. Que no se ha escrito nada en ellos se comprueba como en la [fase 2](tareas-4-escaner-002.md).

  Lo que falle se arregla en el código, no en la configuración, con un test de nombres neutros en el repositorio de mentira: los tests del kit no pueden depender de estas carpetas. Después, `test_foto.py` sigue dando lo mismo. Si uno de los dos repositorios ya no está, se usa otro tramo del que quede y se dice. Lo que no se arregle, al informe y a la wiki.

  Hecha cuando los dos tramos cumplen lo de arriba y pasan los tests del escáner.
- [ ] Recorrerlo entero con la rama 23
  Seguir `skills/global/do-human-code/SKILL.md` al pie de la letra, como si se acabara de instalar, sobre el proyecto de prueba de [encargo.md](notas/encargo.md), **solo leyendo**, con `XDG_DATA_HOME` en una carpeta temporal para no dejar nada en la de la persona. La configuración se escribe desde cero, sin copiar la del ejemplo, y después se comparan: lo que no cuadre es un fallo de `references/configuracion.md`. No se arranca el proyecto: sin capturas o, si hacen falta para comprobar algo, con las del ejemplo. No se hace ninguna pregunta: se responde lo que diría la persona, y se cuenta.

  Las vistas que salgan se comparan con las del ejemplo, que se escribieron a mano: no tienen que ser las mismas, pero sí contar la paginación, los padres con sus hijos y avisar de `municipio-listado`. Lo que falle o se haya tenido que adivinar se corrige en el skill, en las referencias o en los mensajes de `validar`, y se repite ese paso.

  Comprobar los puntos 31 a 37 de la [lista de aceptación](notas/objetivo.md#7-lista-de-aceptación), uno a uno, y decir cuáles se cumplen y cuáles no se han podido comprobar. El 36, sin Playwright. Que nada se ha escrito en el proyecto se comprueba como en la [fase 2](tareas-4-escaner-002.md). Después se borran las carpetas temporales; una copia del HTML se deja en `notas/` de la carpeta del plan solo si pesa menos de 5 MB, para que la persona lo abra.

  Hecha cuando sale un HTML con vistas que pasan `validar` y se ha abierto y mirado.
- [ ] Comprobar que todo funciona
  `just build` y `just test-offline-fast` pasan. Además: con un `HOME` temporal, `agent-kit-install.sh --human-code` en un proyecto de mentira deja `human-code.sh` y el skill `do-human-code` enlazados, y el comando funciona desde allí; `git status --short` solo enseña lo de este plan; no queda ningún `__pycache__` nuevo sin ignorar, ningún proceso ni ninguna carpeta temporal; y `grep -riE "fpmislata|proyecto-daw" human-code skills/global/do-human-code --include=* --exclude-dir=example --exclude-dir=node_modules --exclude-dir=tests` no encuentra nada.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`. Página nueva `agents_wiki/human-code/uso.md`: las dos partes de crear el JSON, qué hace el skill y por qué decide él las vistas, dónde se guarda cada cosa y por qué fuera del repositorio, y cómo se prueba el skill. En `agents_wiki/human-code/escaner.md`: con qué otras ramas se ha probado el escáner, qué se vio y qué no entiende todavía. En `agents_wiki/instalador/arquitectura.md`: la opción nueva, la lista de aplicaciones, el lanzador, lo que se guarda en `aplicaciones` y el `.cmd`. En `agents_wiki/agent-sandbox/ADR.md` (ADR-15) y `agents_wiki/agent-sandbox/implementacion/instalador.md`, las frases que enumeran las aplicaciones. En `agents_wiki/index.md`: el resumen del kit, la sección de human-code, las capturas de la documentación y las páginas nuevas. Si otra pieza no lo ha hecho ya: `human-code/` en las herramientas del ADR-01 de `agents_wiki/comun/ADR.md` y, en `AGENTS.md`, en el árbol de carpetas y en la tabla de la wiki, con el skill `do-human-code`. Repasar que todas las páginas de `agents_wiki/human-code/` cuentan lo que hay y que ninguna nombra los planes.
