---
description: Cómo se prueba agent-progress - con python3 -m unittest discover -s agent-progress/tests, sin abrir ventanas ni usar Rich (qué se sustituye, qué cubre test_ventana.py, test_extraer.py y test_sesion.py, y qué no se prueba) - y qué cubren los tests del instalador sobre sus enlaces, su .cmd de Windows y su venv (AgentProgressTest y WindowsTest de bin/tests/test_agent_kit_install.py), con pip y venv simulados y sin red.
---

# Pruebas de agent-progress

Hay dos juegos de tests, los de la app y los del instalador que la deja instalada. Ninguno abre una ventana, ni
usa la red, ni necesita Rich.

## La app

Desde la raíz del kit:

```bash
python3 -m unittest discover -s agent-progress/tests
```

Van en la receta `just test-offline-fast`.

Solo `unittest` y la biblioteca estándar. Cada fichero añade `/agent-progress/lib/` a `sys.path` y importa los
módulos por su nombre (`import ventana`, `import extraer`, `import sesion`). No importan `progreso.py` ni `pintar.py`, que necesitan
Rich: lo que se prueba es lo que decide y lo que calcula, no lo que se dibuja. Al cambiar `pintar.py` hay que mirar la pantalla,
también a 80 columnas.

### `tests/test_ventana.py`

Prueba `ventana.py` sustituyendo todo lo que tocaría el sistema ([arquitectura.md](arquitectura.md) cuenta por qué
sus funciones son puras):

- **El entorno** es un diccionario que se pasa como argumento (`DISPLAY`, `WAYLAND_DISPLAY`, `HERDR_PANE_ID`,
  `HERDR_SOCKET_PATH`, `HERDR_BIN_PATH`), el sistema es el texto `"posix"` o `"nt"`, y `which` es una función
  que dice qué programas hay (`x-terminal-emulator`, `wt.exe`). Nada depende de la máquina en la que corre el test,
  así que las ramas de Windows se prueban en Linux.
- **`subprocess.Popen`** (el parámetro `lanzar` de `abrir`) es una función que anota la orden y las opciones que
  recibe; no lanza nada.
- **La espera del arranque** (`esperar` de `abrir`, y `existe` y `dormir` de `esperar_arranque`) también se sustituye, así
  que los tests no esperan ni un segundo de verdad.

Qué cubre, por clases:

- `DecidirTest`: cuándo elige ventana, terminal actual o error (Linux con `DISPLAY`, con Wayland, sin entorno
  gráfico, sin `x-terminal-emulator`, sin terminal; `--en-esta-terminal`; Windows siempre ventana).
- `PanelTest`: que `HERDR_PANE_ID` da el panel, que un `--panel` explícito manda, que con `--sin-herdr` no hay panel y que las variables de herdr solo
  se pasan con panel y si están definidas.
- `OrdenAppTest`, `OrdenLinuxTest`, `OrdenWindowsTest`: la orden de la app (el fichero siempre al final, el
  refresco sin decimales si es entero), la de `x-terminal-emulator` con y sin herdr, la de `wt.exe -w new` (con el
  `;` escapado) y la de la consola nueva sin `wt.exe`.
- `OpcionesPopenTest`: sesión nueva y sin entrada ni salida en Linux, y las banderas de Windows según haya `wt.exe`.
- `OrdenAManoTest`: la orden para lanzarlo a mano que sale en los errores, entrecomillada como Linux o como Windows,
  y los mensajes de falta de Rich y de falta de terminal.
- `EsperarArranqueTest`: que da bueno un fichero que aparece y sigue ahí, que aparece tras unos intentos, que da
  malo uno que muere durante el margen y uno que nunca aparece.
- `AbrirTest`: `abrir` entero con todo sustituido, en Linux y en Windows con y sin `wt.exe`, que el fichero de
  arranque llega a la orden de la app y se borra al acabar, y los errores (no arranca, no se puede lanzar) con la
  orden a mano.
- `AbrirSinHerdrTest`: que `--sin-herdr` llega a la orden de la ventana, sin panel ni variables de herdr.
- `EsperarIntroTest`: que avisa y espera un Intro, y que sin entrada o con Ctrl-C no falla.

Al añadir una forma de abrir la ventana, se escribe como una función pura que construye la orden y se prueba aquí,
no dentro de `abrir`.

### `tests/test_extraer.py`

Prueba `extraer.py` sobre el plan de `/agent-progress/example/` (tres fases de 3, 4 y 4 tareas) y sobre planes
temporales que crea el propio test: los totales, las fases en orden con sus ficheros, que la tarea actual es la
primera pendiente, que una tarea fallida manda sobre las pendientes, que un plan terminado no tiene tarea actual,
y que los enlaces a las subcarpetas del plan se cuentan y los de fuera de su carpeta no,
ni los de otros planes de la misma carpeta (el anterior y el siguiente).
Si se cambia `example/`, hay que cambiar los números del test.

### `tests/test_sesion.py`

Prueba `sesion.py`:

- `SesionesTest`, sobre planes temporales: sin ficheros y con el temporal, el definitivo o los dos; que salen todas las
  sesiones de la más antigua a la más nueva, también con zonas horarias distintas; que de las repetidas queda la que tiene
  fin, y que con otro tipo no es repetida; que sin `tipo` es de aplicar y sin `sitio` es local; que una fase usa los de su
  plan, y que se salta lo que no se puede leer.
- `FilasTest`: lo que dice cada fila de la tabla de ejecuciones y el estado del que sale su color: cerrada, en marcha (y que
  avanza), cortada, parada y cada valor de `tests`. La hora actual se pasa como argumento. Los colores y la tabla, que son
  de `pintar.py`, no se prueban.

## El instalador

Los tests de lo que el instalador hace con agent-progress están en `/bin/tests/test_agent_kit_install.py`, con los demás
del instalador (`python3 -m unittest discover -s bin/tests`, también en `just test-offline-fast`). No prueban la app, solo que queda instalada:

- **`AgentProgressTest`** (Linux):
  - El enlace `~/.local/bin/agent-progress.sh` se crea siempre, también con `--update` y sin terminal ni
    config, y no se crea el `.cmd`. Un enlace a otro sitio se rehace; un fichero real en su sitio se deja y se
    avisa; sin el lanzador en el kit no hace nada.
  - Un `~/.local/bin/agent-progress` que es un enlace al kit, aunque esté roto, se quita; un fichero real o un
    enlace fuera del kit se respetan.
  - El venv se crea si falta o si no tiene python, se rehace si su python no importa Rich, no se toca si lo importa
    (y una segunda vez no vuelve a crear nada ni escribe nada), respeta `XDG_DATA_HOME` y no se prepara si el kit
    no tiene `requirements.txt`.
  - Si el venv o pip fallan, avisa (con lo de `python3-venv`), no deja el venv a medias y el resto de la
    instalación sigue; la siguiente vez lo vuelve a intentar.
  - Las órdenes exactas de `crear_venv_agent_progress` (`venv --clear` y `pip install -r`), y que si falla venv no
    se lanza pip.
- **`WindowsTest`** (Windows simulado con un registro falso): el `agent-progress.cmd` de `~/.local/bin` con CRLF,
  que llama al del kit, con el `%` de la ruta escrito doble; el enlace para Git Bash junto al `.cmd` sin pedir
  nada, y que ahí también se quita el enlace sin extensión; que un `.cmd` de otro kit se rehace y el igual no se
  toca; que un `.cmd` ajeno se respeta y se avisa sin parar lo demás; y que el venv de Windows se busca en
  `Scripts\python.exe`.

Los lanzadores del kit (`/agent-progress/agent-progress.sh` y `agent-progress.cmd`) no tienen tests: los del
instalador usan un kit falso. El `.cmd` no se ha probado en un Windows real.

Dos cosas que hay que respetar al probar el instalador:

- **El venv y pip se simulan** (el mixin `ComandoAgentProgress` de los tests parchea `crear_venv_agent_progress` y
  `ejecutar`): ninguna prueba sale a la red ni crea un venv de verdad.
- **El instalador se prueba con un `HOME` temporal**, nunca con el real, como el resto de sus tests.
