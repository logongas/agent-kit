---
description: Qué es agent-progress (la app de barras de progreso de los planes, en Python con Rich, con su comando agent-progress.sh, agent-progress.cmd en Windows), la carpeta /agent-progress/ (los comandos en la raíz y la app en lib/) y sus módulos (progreso.py, ventana.py, extraer.py, sesion.py, pintar.py, agente.py), el flujo del fichero de tareas a la pantalla, qué se cuenta como hecho o fallido, la tabla con todas las ejecuciones del plan, el JSON que se pasan extraer.py y pintar.py, cómo se abre la ventana nueva en Linux y en Windows y se comprueba que la app ha arrancado, abrir_orden (la misma ventana para otra orden, la usa do-plan-aplicar), --en-esta-terminal y la caída a la terminal actual, herdr (--panel, --sin-herdr, HERDR_PANE_ID y las variables pasadas en la orden), los lanzadores (agent-progress.sh y agent-progress.cmd), el venv con Rich y lo que hace el instalador, y cómo lo usa el skill do-agent-progress.
---

# Arquitectura de agent-progress

agent-progress enseña, en una ventana de terminal, el progreso de un plan: una barra del plan entero y una de cada
fase, con las tareas hechas, las fallidas y la que toca ahora, una tabla con todas las ejecuciones del plan (cuándo
empezó cada una y cuánto duró o lleva) y un aviso si el agente de herdr que lo aplica está bloqueado o parado. Se actualiza sola mientras el agente trabaja y
se sale con `q`. Es un comando del kit (`agent-progress.sh`; en PowerShell y cmd, `agent-progress.cmd`), no un
skill ([ADR-01](ADR.md)): todo el código está en `/agent-progress/`.

En la raíz de la carpeta solo está lo que se lanza, sus tests y su ejemplo; la implementación va en `lib/`
(ADR-01 de [las decisiones comunes](../comun/ADR.md)):

```
agent-progress/
├── agent-progress.sh      lanzador bash (Linux y Git Bash): elige python y ejecuta lib/progreso.py
├── agent-progress.cmd     lo mismo en Windows (cmd y PowerShell)
├── lib/
│   ├── progreso.py        punto de entrada: opciones, decide qué hacer y, en la terminal, el bucle de pantalla
│   ├── ventana.py         abre la ventana nueva y comprueba que la app arranca en ella
│   ├── extraer.py         lee los checks de los ficheros markdown y calcula el progreso
│   ├── sesion.py          lee las ejecuciones del plan de sus .aplicado.json y da lo que dice cada fila
│   ├── pintar.py          dibuja el progreso con Rich
│   ├── agente.py          pregunta a herdr en qué estado está el agente
│   └── requirements.txt   rich
├── example/               un plan de prueba de tres fases
└── tests/                 tests con unittest (ver pruebas.md)
```

Necesita Python 3.8 o posterior. Solo `progreso.py` y `pintar.py` usan Rich; `ventana.py`, `extraer.py`,
`sesion.py` y `agente.py` usan la biblioteca estándar, y `ventana.py` en concreto no importa Rich para poder dar el error de que
falta (ver [Rich y el venv](#rich-y-el-venv)).

Lo que enseña sale solo de los `.md` del plan, de sus `.aplicado.json` y, si hay panel, de herdr ([ADR-09](ADR.md)): no
llama a `planes.py`, ni a git, ni mira los procesos del sistema.

La imagen del README del kit, `/img/agent-progress/plan.png`, la hace `/bin/capturas/capturas.py agent-progress`, que
importa `extraer`, `sesion`, `pintar` y `progreso` de `lib/`: si se cambian sus funciones, hay que mirarlo. agent-progress
no sabe nada de ese script.

## El flujo

```
tareas.md ──► extraer.py ──► un diccionario (raíz, fases, tarea actual) ──► pintar.py ──► Rich (Live, pantalla completa)
                                       ▲
                          sesion.py (ejecuciones del plan)
                          agente.py (estado del agente, si hay panel)
```

- **`extraer.extraer(fichero)`** lee los checks, también en listas numeradas (hecho es `[x]`, `[X]` o `[✅]`; fallido,
  `[❌]`; pendiente, `[ ]`), ignora lo que hay en bloques de código y sigue los enlaces a otros `.md` (las fases:
  `tareas-001.md`…) que estén en la carpeta del fichero raíz o en sus subcarpetas ([ADR-06](ADR.md)). Tampoco sigue los planes
  de los que parte un fichero (los `resource` de `sources` en su cabecera YAML), aunque estén en la misma carpeta: ya
  están aplicados y no son tareas de este. Ni los ficheros enlazados que tienen `sources`: las fases no lo llevan, así que
  son otros planes, como el siguiente de la misma carpeta. El árbol se recorre por niveles y cada fichero sale una sola vez, colgando del enlace más
  cercano a la raíz: no hay ciclos ni barras repetidas. El texto de un check es solo su línea: las líneas sangradas de debajo (la explicación de la tarea, sin check, ver `do-plan`) no se añaden. Si empieza por un título en negrita, se enseña solo ese título. Un fichero enlazado sin ningún check no sale. La tarea
  actual es la primera `❌` o, si no hay, la primera pendiente.
- **`sesion.sesiones(plan)`** da todas las ejecuciones (sesiones) del plan, de la más antigua a la más nueva
  ([ADR-08](ADR.md)). Junta las de `.X.aplicado.json` (mientras se aplica) y `X.aplicado.json` (ya aplicado), que escribe
  `planes.py` junto al plan, y las ordena por la hora real, aunque estén en zonas distintas. Si una está repetida (mismo
  inicio y mismo tipo), vale la que tiene fin: `planes.py` escribe el definitivo antes de borrar el temporal. Sin `tipo` es
  de aplicar y sin `sitio` es local. Una fase (`tareas-001.md`) usa los de su plan. Lo que no se puede leer se salta.
- **`sesion.filas(lista, pendientes, ahora)`** da los textos de cada fila de [la tabla](#la-tabla-de-ejecuciones) y el
  estado del que sale su color (`BIEN`, `MAL`, `AVISO` o `None`), sin usar Rich, para poder probarlo.
- **`pintar.pintar(datos, ahora=None)`** convierte ese diccionario en algo que Rich muestra: una fila por fichero con su
  barra (verde si está hecho, amarillo si no, rojo si hay una fallida), la tarea actual, el aviso del agente y la
  tabla de ejecuciones, con las filas de `sesion.filas`. `ahora` (una fecha con zona) es la hora con la que se calcula lo que
  lleva la que está en marcha; sin él, la actual.
- **`agente.consultar(panel)`** lanza `herdr agent get <panel>` y devuelve su estado. Si herdr no contesta, el
  estado es `None` y se enseña «No encuentro ningún agente».
- **`progreso.ejecutar`** es el bucle: lee, pinta con `rich.live.Live` a pantalla completa y vuelve a leer cada
  `--refresco` segundos (10 por defecto); redibuja cada segundo para que avance el tiempo y si cambia el tamaño
  de la ventana, y sale con `q` (teclas con `termios` o `msvcrt`). Las ejecuciones también se leen en cada refresco. No hay
  scroll: lo que no cabe se corta por abajo. Al salir, también con Ctrl+C, lo último que se veía queda escrito en la terminal.

Desde el código, en `/agent-progress/`, `python3 lib/progreso.py` lleva las mismas opciones que el comando, con un python
que tenga Rich. `extraer.py` y `pintar.py` también se pueden lanzar sueltos para depurar:

```bash
python3 lib/progreso.py --en-esta-terminal --refresco 3 example/tareas.md
python3 lib/extraer.py example/tareas.md | python3 lib/pintar.py
```

El resto de lo que pinta la app y de cómo lee los planes se ve en el código.

### La tabla de ejecuciones

Sale debajo de la tarea actual, con una fila por ejecución, aunque solo haya una. No tiene cabecera ni total:

```
Aplicar  local  01/01/2027 12:33:51  7 min 24 s
Reparar  local  01/01/2027 12:41:23  8 s         tests: no hacen falta
```

| Columna | Qué dice |
|---|---|
| Tipo | `Aplicar` o `Reparar` |
| Sitio | `local`, `sandbox` o `cloud` |
| Inicio | `dd/mm/aaaa hh:mm:ss`, en la hora local |
| Duración | Cerrada, su fin menos su inicio. La última sin cerrar, `lleva 8 s`, en amarillo. Una anterior sin cerrar, `cortada`: no se sabe cuánto duró |
| Resultado | `tests: <valor>` si la sesión lo tiene: en verde `pasan` y `no hacen falta`, en rojo `fallan` y en amarillo `sin comprobar`. Y `parado`, en rojo, solo en la última, si está cerrada y quedan tareas sin hacer |

Solo se parte la última columna, para que se lea en 80 columnas. Sin ejecuciones no se pinta la tabla.

### El JSON

Lo que da `extraer.py` y pinta `pintar.py`:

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

- Cada elemento de `hijos` tiene la forma de `raiz`, y las cifras de un nodo incluyen las de sus hijos.
- `actual` es `null` si está todo hecho.
- `progreso.py` añade `sesiones`, la lista que da `sesion.sesiones`, vacía si no hay ninguna. Cada una es
  `{"tipo": "aplicar", "sitio": "local", "inicio": "…", "fin": "…", "tests": "pasan"}`, con las fechas en ISO con zona; `fin`
  es `null` si no se ha cerrado, y `tests`, si no se sabe. Sin `sesiones`, como en el JSON de `extraer.py`, `pintar.py` no
  pinta la tabla.
- Con panel añade `"agente": {"panel": "wZ:p1", "titulo": "Título del panel", "estado": "working"}`. `titulo` es el
  nombre puesto al panel en herdr o, si no, el de su terminal. `estado` es `null` si no se puede saber.

## Cómo se abre: siempre en una ventana nueva

`agent-progress.sh [--refresco SEGUNDOS] [--panel ID | --sin-herdr] [--en-esta-terminal] <tareas.md>` **abre siempre una ventana
nueva y vuelve en cuanto la app ha arrancado en ella** ([ADR-02](ADR.md)): quien lo lanza (una persona o Claude
con su herramienta Bash) no se queda con la terminal ocupada. Lo hace `ventana.py`, en Python y con el mismo
código en los dos sistemas. `progreso.main` convierte la ruta del plan en absoluta y, con `ventana.decidir`,
elige entre tres caminos:

| Camino | Cuándo | Qué hace |
|---|---|---|
| `VENTANA` | No se pide `--en-esta-terminal` y se puede abrir una ventana | `ventana.abrir`: abre la ventana, espera al arranque y vuelve |
| `TERMINAL` | `--en-esta-terminal`, o no se puede abrir ventana y hay terminal | `progreso.ejecutar` en la terminal actual |
| `ERROR` | No se puede abrir ventana ni hay terminal (la entrada o la salida no son una tty, como cuando lo lanza Claude con Bash sin entorno gráfico) | error con la orden para lanzarlo a mano |

`--en-esta-terminal` está documentada en `--help`: es lo que ejecuta la ventana nueva y lo que puede usar quien
quiera verlo en su terminal.

**Cuándo se puede abrir una ventana** (`ventana.puede_abrir_ventana`):

- **Linux**: con `DISPLAY` o `WAYLAND_DISPLAY` y `x-terminal-emulator` en el `PATH`. Solo esa terminal
  ([ADR-02](ADR.md)); fuera de Debian y Ubuntu, o sin entorno gráfico, se cae a la terminal actual.
  En macOS se decide igual, así que lo normal es que se vea en la terminal actual.
  - La orden es `x-terminal-emulator -T agent-progress -e <python> -B <progreso.py> --en-esta-terminal …`, lanzada
    con `subprocess.Popen(start_new_session=True)` y sin heredar entrada ni salida (lo que hacía `setsid -f`).
- **Windows**: siempre.
  - Con `wt.exe` (Windows Terminal) en el `PATH`: `wt.exe -w new new-tab --title agent-progress <python> …`. El
    `-w new` hace que sea una ventana nueva de verdad cuando Windows Terminal es la terminal por defecto, y los
    `;` de los argumentos se escapan porque `wt.exe` los usa para separar sus órdenes.
  - Sin `wt.exe`: una consola nueva (`CREATE_NEW_CONSOLE`) que ejecuta directamente la orden de la app.

`<python>` es el mismo con el que corre `progreso.py` (`sys.executable`): el del venv si lo lanzó el comando.
Cada función de `ventana.py` que decide o construye una orden (`decidir`, `puede_abrir_ventana`, `panel_de`,
`variables_herdr`, `orden_app`, `orden_linux`, `orden_windows_terminal`, `orden_de_ventana`, `opciones_popen`,
`orden_a_mano`) es **pura**: recibe el sistema, el entorno y `which` en vez de tocarlos, para probarla sin abrir
ventanas. Solo `abrir_orden` (y `abrir`, que la llama) y `esperar_arranque` lanzan procesos y esperan, y también reciben sustitutos
(ver [pruebas.md](pruebas.md)).

### Cómo se sabe que ha arrancado

`ventana.abrir_orden` crea el nombre de un fichero temporal que no existe (`agent-progress-….arranque`) y se lo pasa a
la app con la opción oculta `--arranque RUTA`. La app **crea ese fichero cuando ya está pintando**
(`progreso.avisar_arranque`, tras el primer `live.refresh()`) y lo borra al terminar. `ventana.esperar_arranque`
mira hasta 10 veces cada 0,5 s si aparece, y una vez visto espera 1 s más y comprueba que sigue ahí: así no da por
bueno un arranque que muere enseguida. Si no aparece, o desaparece, `abrir_orden` devuelve un error con la orden para
lanzarlo a mano. No depende de `pgrep` ni de PowerShell, por eso vale igual en Linux y en Windows
([ADR-02](ADR.md)). Al terminar, `abrir_orden` borra el fichero aunque algo falle.

### La ventana sirve para otra orden

`ventana.abrir_orden(orden_con, titulo)` abre una ventana con cualquier orden y hace todo lo anterior: elegir la terminal,
esperar al arranque y dar el error con la orden a mano. `orden_con(arranque)` devuelve la orden que corre en la ventana, que
tiene que crear el fichero `arranque` al empezar; con `None`, la que se enseña para lanzarla a mano. `abrir` es
`abrir_orden` con la orden de agent-progress.

La usa también `/skills/global/do-plan-aplicar/sandbox.py`, para la ventana en la que se aplica un plan en el sandbox
([aplicar un plan](/agents_wiki/planes/TEMA.md)). La importa de `/agent-progress/lib/` por la ruta real del kit, junto con
`puede_abrir_ventana`, `orden_a_mano` y `esperar_intro`: si se cambian, hay que mirar los dos.

### Si la app falla dentro de la ventana

Con `--arranque` (es decir, lanzada por `ventana.py`), `progreso.main` envuelve `ejecutar`: si falla, imprime el
error y **espera a un Intro** (`ventana.esperar_intro`) antes de salir, para que la ventana no se cierre sin dejar
ver qué pasó. Una salida normal no espera.

## herdr

Si el plan lo aplica un agente en un panel de herdr, la app avisa en cada refresco de cuándo hay que ir a mirarlo: en
rojo si está bloqueado (`blocked`) y en amarillo si está parado (`idle` o `done`) y quedan tareas. De
herdr, el comando solo tiene `--panel` y `--sin-herdr` ([ADR-05](ADR.md) y [ADR-07](ADR.md)):

- El panel es `--panel ID` y, si no se da, la variable `HERDR_PANE_ID` (`ventana.panel_de`). Un `--panel`
  explícito manda. El id de un panel se ve con `herdr agent list`.
- Con `--sin-herdr` no hay panel aunque exista `HERDR_PANE_ID`, y no sale la línea del agente. Es para los planes que se
  aplican en el sandbox. No se puede dar junto a `--panel`, y se pasa en la orden de la ventana nueva, que puede heredar
  `HERDR_PANE_ID`.
- Algunas terminales no heredan el entorno, y en Windows `wt.exe` puede no heredarlo. Por eso `ventana.abrir`
  **pasa a la ventana nueva, dentro de su orden, el panel y las variables** `HERDR_SOCKET_PATH` y
  `HERDR_BIN_PATH` (las que estén definidas, y solo si hay panel) como opciones ocultas `--variable CLAVE=VALOR`.
  `progreso.main` las copia al entorno de la app antes de llamar a `agente.consultar`, que las necesita para
  hablar con herdr. Es el mismo mecanismo en Linux y en Windows; no se usa `env` en la orden.

## Los lanzadores y el venv

Los dos lanzadores, `agent-progress.sh` y `agent-progress.cmd`, **solo eligen python y ejecutan
`lib/progreso.py`**; la lógica de abrir la ventana no está en ellos. Nunca instalan nada. El python es, por este
orden:

1. el del venv de `${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv`;
2. el primero de `python3`, `python` o `py` que pueda importar `rich`;
3. si ninguno, el error «falta Rich».

- **`agent-progress.sh`** (bash: Linux y Git Bash): resuelve su carpeta real con `readlink -f`, así que funciona
  desde el enlace, y ejecuta `<python> -B <carpeta>/lib/progreso.py "$@"`. El python del venv es `bin/python` o,
  en Git Bash, `Scripts/python.exe`.
- **`agent-progress.cmd`** (Windows, para PowerShell y cmd): encuentra `lib\` con `%~dp0`. El venv lo busca en
  `%XDG_DATA_HOME%` o, si no está definida, en `%USERPROFILE%\.local\share`, que es la ruta de
  `ruta_venv_agent_progress` en el instalador: si cambia una, se cambia la otra.

No hay un `.ps1`: el `.cmd` vale en cmd y en PowerShell y la lógica está en Python ([ADR-02](ADR.md)).

### Rich y el venv

Rich es la única dependencia que no trae Python ([ADR-03](ADR.md)). La prepara el instalador
(`/lib/agent-kit-install.py`, sección «agent-progress»), que **siempre**, en cada ejecución, también con
`--update`, sin terminal y desde el hook `post-merge` del kit ([ADR-04](ADR.md)), hace `instalar_agent_progress`:

1. Enlaza `~/.local/bin/agent-progress.sh` a `agent-progress/agent-progress.sh` (`enlazar_lanzador`: un fichero
   real en su sitio se deja y se avisa; un enlace a otro sitio se rehace), y borra `~/.local/bin/agent-progress`
   solo si es un enlace que apunta al kit, aunque esté roto (`quitar_enlace_antiguo`).
2. En Windows, además, escribe en `~/.local/bin` un `agent-progress.cmd` que solo llama, por su ruta absoluta, al
   del kit (`cmd_agent_progress`): un `.cmd` no se puede enlazar, porque enlazado no sabría dónde está `lib\`.
   `escribir_cmd` solo reescribe un `.cmd` que reconoce como del kit (el que ejecuta `progreso.py` directamente
   o el que llama al del kit); uno ajeno se deja y se avisa.
3. Prepara el venv `${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv` (`preparar_venv_agent_progress`): si su
   python importa `rich` **no hace nada** (no necesita red), y si falta o está roto lo crea con
   `<python del instalador> -m venv --clear` y `pip install -r agent-progress/lib/requirements.txt`. Si falla, borra el
   venv a medias, avisa (falta red, o en Debian y Ubuntu `apt install python3-venv`) y sigue con el resto de la
   instalación. Ese paquete lo pone antes `programas_necesarios()`, si falta y hay que crear el venv, menos con
   `--update`, que no instala programas.

No hay ninguna opción ni entrada en `agents.config.json`: no es una aplicación opcional. Rich no se actualiza
solo: para ponerlo al día se borra el venv y se lanza el instalador.

Si, sin venv ni Rich en el sistema, se lanza `progreso.py` a mano, `progreso.main` da el mismo error de falta de
Rich antes de nada (`ventana.hay_rich`, y los imports de Rich de `progreso.py` están protegidos para que `--help`
funcione sin él).

## El skill do-agent-progress

`/skills/global/do-agent-progress/SKILL.md` es lo único que queda del skill, sin código: elige el fichero de
tareas **principal** del plan (el del argumento, el plan que se está aplicando o se acaba de escribir, o
pregunta; nunca una fase suelta salvo que se pida) y lanza `agent-progress.sh <ruta/tareas.md>` con la herramienta
Bash, con `--sin-herdr` si el plan se aplica en el sandbox. Si el comando no existe, dice que se lance `agent-kit-install.sh`. `do-plan-aplicar` ofrece abrirlo al
empezar a aplicar un plan, siguiendo este skill.
