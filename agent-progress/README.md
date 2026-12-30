# agent-progress

Barras de progreso a partir de los checks de ficheros markdown enlazados.
Necesita Python 3.8 o posterior y Rich (`lib/requirements.txt`).

![agent-progress con un plan al 60 %: una barra del plan, otra por cada fase, la tarea actual y el estado del agente](lib/screenshot.png)

## La carpeta

```
agent-progress/
├── agent-progress.sh    el comando en Linux y Git Bash
├── agent-progress.cmd   el comando en Windows (cmd y PowerShell)
├── README.md            este fichero
├── AGENTS.md            el resumen para agentes
├── example/             un plan de prueba de tres fases
├── tests/               los tests
└── lib/                 la app: progreso.py, ventana.py, extraer.py, pintar.py, agente.py,
                         requirements.txt y screenshot.png
```

## El comando

```bash
agent-progress.sh [--refresco SEGUNDOS] [--panel ID] [--en-esta-terminal] ruta/tareas.md
```

En PowerShell y cmd el comando es `agent-progress.cmd`, que se lanza escribiendo `agent-progress`, con los
mismos argumentos.

`agent-progress.sh` **abre siempre una ventana de terminal nueva** y vuelve en cuanto la app ha
arrancado en ella. Se sale de la ventana con `q`. El skill global
[`do-agent-progress`](../skills/global/do-agent-progress/SKILL.md) solo elige el plan y lanza este comando.

Opciones:

- `--refresco SEGUNDOS`: cada cuánto se actualiza (por defecto 10).
- `--panel ID`: panel de herdr del agente, para avisar si necesita atención. Si no se da y existe
  `HERDR_PANE_ID`, se usa ese.
- `--en-esta-terminal`: lo ejecuta en la terminal actual en vez de abrir una ventana. Es lo que ejecuta
  la ventana nueva, y lo que se hace solo si no hay entorno gráfico.

Cómo abre la ventana (`lib/ventana.py`, el mismo código en los dos sistemas):

- **Linux:** con `DISPLAY` o `WAYLAND_DISPLAY` y `x-terminal-emulator` en el PATH (Debian y Ubuntu),
  `x-terminal-emulator -T agent-progress -e …` en una sesión nueva. Fuera de eso (sin entorno gráfico o
  sin `x-terminal-emulator`) se ejecuta en la terminal actual.
- **Windows:** con `wt.exe`, `wt.exe -w new new-tab --title agent-progress …`; sin `wt.exe`, una consola
  nueva.
- Comprueba que la app ha arrancado y sigue viva (hasta unos 6 s); si no, da un error con la orden para
  lanzarlo a mano.
- Si no puede abrir ventana y tampoco hay terminal (la entrada o la salida no son una tty, como cuando lo
  lanza Claude con su herramienta Bash), da un error con la orden `--en-esta-terminal` para lanzarlo a mano.
- Si la app falla dentro de la ventana, espera a que pulses Intro para que se pueda leer el error.
- La ruta del plan se pasa a la ventana en absoluta. Si dentro de herdr existen `HERDR_SOCKET_PATH` y
  `HERDR_BIN_PATH`, también se le pasan en la orden, porque algunas terminales no heredan el entorno.

## Instalación

La deja `agent-kit-install.sh` (ver [`INSTALACION.md`](../docs/INSTALACION.md)), siempre, también con
`--update`:

- **El comando:** un enlace `~/.local/bin/agent-progress.sh` a `agent-progress.sh`; si hay un enlace
  `~/.local/bin/agent-progress` que apunta al kit, lo quita. En Windows el enlace es para Git Bash, y además
  escribe `%USERPROFILE%\.local\bin\agent-progress.cmd`, de una línea, que llama al `agent-progress.cmd` de
  esta carpeta (PowerShell y cmd lo encuentran sin escribir la extensión).
- **Rich:** el instalador crea el venv `${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv` con
  `lib/requirements.txt`, solo si falta o su python no importa Rich. En Debian y Ubuntu hace falta
  `python3-venv`: si no está, lo instala antes con `apt` (con `--update`, no). Si falla, avisa y sigue. Para ponerlo al día, borra el venv y lanza el instalador.
- **Los lanzadores** (`agent-progress.sh` en bash y `agent-progress.cmd` en Windows) solo eligen python y
  ejecutan `lib/progreso.py`; nunca instalan nada. Usan el python del venv; si no hay venv, el primero de
  `python3`, `python` o `py` que importe Rich; si ninguno, dan el error «falta Rich: lanza
  agent-kit-install.sh» (el `.cmd`, «lanza agent-kit-install»).

## Desde el código

Desde la carpeta `agent-progress/` (en Windows, `python` o `py` en vez de `python3`). Es lo mismo que el
comando, con el python que tenga Rich:

```bash
python3 lib/progreso.py ruta/tareas.md                  # abre una ventana nueva y vuelve
python3 lib/progreso.py --refresco 3 ruta/tareas.md     # refresca cada 3 s
python3 lib/progreso.py --panel wZ:p1 ruta/tareas.md    # vigila además al agente
python3 lib/progreso.py --en-esta-terminal ruta/tareas.md   # en esta terminal
```

Hay un plan de prueba de tres fases en `example/` (`example/tareas.md`).

## Pruebas

```bash
python3 -m unittest discover -s agent-progress/tests
```

Sin abrir ventanas: sustituyen `subprocess`, `shutil.which` y el entorno. `tests/test_ventana.py` cubre
la orden que construye `ventana.py` en Linux (con y sin herdr) y en Windows (con y sin `wt.exe`), cuándo
se elige ventana, terminal actual o error, y que `HERDR_PANE_ID` da `--panel` y un `--panel` explícito
manda. `tests/test_extraer.py` cubre `extraer.py` sobre `example/` (totales, fases y tarea actual). Los
tests del instalador (enlace, venv y `.cmd`) están en `bin/tests/test_agent_kit_install.py`.

## Aviso del agente (herdr)

Con `--panel` se pregunta a herdr (`agente.py` → `herdr agent get ID`) en cada
refresco. Sale en rojo si el agente está bloqueado (`blocked`) y en amarillo si
está parado (`idle` o `done`) y quedan tareas. El id de un panel es la variable
`HERDR_PANE_ID` dentro de él, o se ve con `herdr agent list`.

## Inicio, fin y duración

Se toma como inicio del plan la hora a la que se lanza la app. Mientras quedan
tareas, se ve cuánto lleva (avanza cada segundo). El fin es la hora del primer
refresco en que el plan sale terminado: todo hecho (en verde) o parado en una
tarea fallida (`Parado:`, en rojo). Desde ahí, se ve la duración total, que ya no
cambia. Si después vuelve a quedar algo pendiente, se borra el fin y se sigue
contando. Como el fin se ve al refrescar, puede llegar tarde como mucho lo que
dure un refresco.

Se sale con `q` (o Ctrl+C) y lo último que se veía queda escrito en la terminal.
Funciona en Linux, macOS y Windows.

## Arquitectura

```
ficheros .md ──> extraer.py ──> JSON ──> pintar.py ──> terminal
                      └──── progreso.py (cada N s) ─────┘
```

`ventana.py` abre la ventana y `agente.py` pregunta a herdr; `progreso.py` los junta. Todos están en `lib/`.

Cada parte también funciona por separado (en Windows, `python` o `py`):

```bash
python3 lib/extraer.py ruta/tareas.md > datos.json
python3 lib/pintar.py datos.json
```

## El JSON

```json
{
  "generado": "2026-12-08T20:15:00",
  "actual": {"tarea": "Texto del check", "titulo": "Su fichero", "fallida": false},
  "raiz": {
    "titulo": "Título del fichero",
    "fichero": "/ruta/tareas.md",
    "hechos": 3,
    "fallidos": 0,
    "total": 8,
    "hijos": []
  }
}
```

Cada elemento de `hijos` tiene la misma forma que `raiz`. Las cifras de un nodo
incluyen las de sus hijos.

`progreso.py --panel` añade
`"agente": {"panel": "wZ:p1", "titulo": "Título del panel", "estado": "working"}`.
`titulo` es el nombre puesto al panel en herdr o, si no, el de su terminal; es lo
que se enseña. `estado` es `null` si no se puede saber.

`progreso.py` añade también `"inicio"` y `"fin"` (fechas ISO; `fin` es `null`
mientras no ha terminado). Si están, `pintar.py` enseña el inicio, el fin y la
duración.

`actual` es el primer check fallido o, si no hay, el primero pendiente (`null`
si está todo hecho). Su texto es el título en negrita del check, si lo tiene; si no, la línea del check. Solo cuenta esa línea: las sangradas de debajo (la explicación de la tarea, sin check) no forman parte del texto.

## Qué se cuenta

- Hecho: `[x]`, `[X]` o `[✅]`. Fallido: `[❌]`. Pendiente: `[ ]`.
- Se siguen los enlaces a otros `.md` de la carpeta del fichero raíz y de sus subcarpetas. Los de fuera (por
  ejemplo, una referencia a otro plan) no se siguen, ni tampoco los planes de los que parte un fichero (los de
  `sources` en su cabecera YAML), aunque estén en la misma carpeta: ya están aplicados y no son tareas de este.
- Los ficheros sin checks no aparecen.
- Lo que hay dentro de bloques de código no cuenta.
