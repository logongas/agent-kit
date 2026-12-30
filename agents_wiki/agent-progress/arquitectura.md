---
description: Qué es agent-progress (la app de barras de progreso de los planes, en Python con Rich, con su comando agent-progress.sh, agent-progress.cmd en Windows), la carpeta /agent-progress/ (los comandos en la raíz y la app en lib/) y sus módulos (progreso.py, ventana.py, extraer.py, pintar.py, agente.py), el flujo del fichero de tareas a la pantalla, cómo se abre la ventana nueva en Linux y en Windows y se comprueba que la app ha arrancado, abrir_orden (la misma ventana para otra orden, la usa do-plan-aplicar), --en-esta-terminal y la caída a la terminal actual, herdr (--panel, HERDR_PANE_ID y las variables pasadas en la orden), los lanzadores (agent-progress.sh y agent-progress.cmd), el venv con Rich y lo que hace el instalador, y cómo lo usa el skill do-agent-progress.
---

# Arquitectura de agent-progress

agent-progress enseña, en una ventana de terminal, el progreso de un plan: una barra del plan entero y una de cada
fase, con las tareas hechas, las fallidas y la que toca ahora, cuándo empezó, cuánto lleva o cuánto duró, y un
aviso si el agente de herdr que lo aplica está bloqueado o parado. Se actualiza sola mientras el agente trabaja y
se sale con `q`. Es un comando del kit (`agent-progress.sh`; en PowerShell y cmd, `agent-progress.cmd`), no un
skill ([ADR-01](ADR.md)): todo el código está en `/agent-progress/`.

En la raíz de la carpeta solo está lo que se lanza, su documentación, sus tests y su ejemplo; la implementación
va en `lib/` (la regla está en «Decisiones» de [`/AGENTS.md`](/AGENTS.md)):

```
agent-progress/
├── agent-progress.sh      lanzador bash (Linux y Git Bash): elige python y ejecuta lib/progreso.py
├── agent-progress.cmd     lo mismo en Windows (cmd y PowerShell)
├── lib/
│   ├── progreso.py        punto de entrada: opciones, decide qué hacer y, en la terminal, el bucle de pantalla
│   ├── ventana.py         abre la ventana nueva y comprueba que la app arranca en ella
│   ├── extraer.py         lee los checks de los ficheros markdown y calcula el progreso
│   ├── pintar.py          dibuja el progreso con Rich
│   ├── agente.py          pregunta a herdr en qué estado está el agente
│   ├── requirements.txt   rich
│   └── screenshot.png     la imagen del README
├── example/               un plan de prueba de tres fases
├── tests/                 tests con unittest (ver pruebas.md)
├── README.md              el uso, para quien lo lanza
└── AGENTS.md              cómo está hecha, para quien la toca
```

Necesita Python 3.8 o posterior. Solo `progreso.py` y `pintar.py` usan Rich; `ventana.py`, `extraer.py` y
`agente.py` usan la biblioteca estándar, y `ventana.py` en concreto no importa Rich para poder dar el error de que
falta (ver [Rich y el venv](#rich-y-el-venv)).

## El flujo

```
tareas.md ──► extraer.py ──► un diccionario (raíz, fases, tarea actual) ──► pintar.py ──► Rich (Live, pantalla completa)
                                       ▲
                          agente.py (estado del agente, si hay panel)
```

- **`extraer.extraer(fichero)`** lee los checks (`- [ ]`, `- [x]`, `- [✅]`, `- [❌]`, también en listas
  numeradas), ignora lo que hay en bloques de código y sigue los enlaces a otros `.md` (las fases:
  `tareas-001.md`…) que estén en la carpeta del fichero raíz o en sus subcarpetas ([ADR-06](ADR.md)). El árbol se recorre por niveles y cada fichero sale una sola vez, colgando del enlace más
  cercano a la raíz: no hay ciclos ni barras repetidas. El texto de un check es solo su línea: las líneas sangradas de debajo (la explicación de la tarea, sin check, ver `do-plan`) no se añaden. Un fichero enlazado sin ningún check no sale. La tarea
  actual es la primera `❌` o, si no hay, la primera pendiente.
- **`pintar.pintar(datos)`** convierte ese diccionario en algo que Rich muestra: una fila por fichero con su
  barra (verde si está hecho, amarillo si no, rojo si hay una fallida), la tarea actual, el aviso del agente y la
  línea de tiempos (`Inicio`, y `Lleva` o `Fin` y `Duración`; `Parado` si acabó en una tarea fallida).
- **`agente.consultar(panel)`** lanza `herdr agent get <panel>` y devuelve su estado. Si herdr no contesta, el
  estado es `None` y se enseña «No encuentro ningún agente».
- **`progreso.ejecutar`** es el bucle: lee, pinta con `rich.live.Live` a pantalla completa y vuelve a leer cada
  `--refresco` segundos (10 por defecto); redibuja cada segundo para que avance el tiempo y si cambia el tamaño
  de la ventana, y sale con `q` (teclas con `termios` o `msvcrt`). El inicio es la hora a la que se lanza la app;
  el fin, la primera vez que se ve el plan terminado o parado en una tarea fallida.

`extraer.py` y `pintar.py` también se pueden lanzar sueltos con `python3`
(`python3 lib/extraer.py fichero.md | python3 lib/pintar.py`, desde `/agent-progress/`) para depurar. Lo que pinta la app y cómo lee los planes se ve en el código; esta página cuenta cómo se arranca.

## Cómo se abre: siempre en una ventana nueva

`agent-progress.sh [--refresco SEGUNDOS] [--panel ID] [--en-esta-terminal] <tareas.md>` **abre siempre una ventana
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

Si el plan lo aplica un agente en un panel de herdr, la app avisa de cuándo hay que ir a mirarlo (rojo si está
bloqueado, amarillo si está parado y quedan tareas). El comando solo conserva `--panel` de todo lo que sabía de
herdr ([ADR-05](ADR.md)):

- El panel es `--panel ID` y, si no se da, la variable `HERDR_PANE_ID` (`ventana.panel_de`). Un `--panel`
  explícito manda.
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
Bash. Si el comando no existe, dice que se lance `agent-kit-install.sh`. `do-plan-aplicar` ofrece abrirlo al
empezar a aplicar un plan, siguiendo este skill.
