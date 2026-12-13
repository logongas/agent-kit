---
description: Sacar agent-progress del skill do-agent-progress a una carpeta agent-progress/ del kit con un comando agent-progress en el PATH (Linux y Windows) que siempre abre una ventana nueva (la abre Python), con Rich en un venv que crea el instalador solo si falta; el skill queda en elegir el plan y lanzar el comando.
---

# agent-progress como comando del kit

Convertir agent-progress en un comando `agent-progress <tareas.md>` que se pueda lanzar desde
cualquier sitio, en Linux y en Windows, instalado por `agent-kit-install`, y dejar el skill
`do-agent-progress` sin código.

## Intención

Hoy la app vive dentro del skill (`skills/global/do-agent-progress/agent-progress/`) y solo se
abre con `lanzar.sh` (Linux) o `lanzar.ps1` (Windows), que están en el skill y que además
preparan Rich en un venv la primera vez, abren la ventana y saben de herdr. No hay un comando
para lanzarla a mano desde cualquier carpeta, el skill contiene código que no es suyo y la lógica
de abrir la ventana está duplicada en bash y en PowerShell.

Se quiere:

- Que al instalar el kit quede un comando `agent-progress [ruta/tareas.md]` en el PATH, en Linux
  y en Windows (en Windows sin escribir extensión: `agent-progress.cmd` lo encuentran PowerShell
  y cmd, y un enlace sin extensión lo encuentra Git Bash).
- Que lo que haga falta instalar (Rich) lo prepare `agent-kit-install`, no un script de arranque.
- Que todo el código esté en una carpeta propia `agent-progress/` en la raíz del kit (como
  `github/` o `human-markdown/`).
- Que el skill `do-agent-progress` solo sirva para que, al aplicar un plan, se sepa que hay que
  lanzar `agent-progress` con el plan que se está aplicando.

## Contexto

### Lo que hay ahora en el skill (`skills/global/do-agent-progress/`)

- `SKILL.md`: paso 1, elegir el fichero de tareas (argumento; si no, el plan que se aplica; si
  no, un `grep` + `ls -t` sobre la carpeta de planes con `planes.py carpetas`); paso 2, lanzar
  `bash ~/.claude/skills/do-agent-progress/lanzar.sh <tareas.md>` o, en Windows,
  `powershell ... lanzar.ps1`, con `--herdr` opcional.
- `lanzar.sh` (92 líneas):
  1. Argumentos: `[--herdr] <tareas.md> [argumentos de la app]`; la ruta con `readlink -f`; lo
     demás se pasa tal cual a la app.
  2. Añade `~/.local/bin` al PATH (por herdr).
  3. Python: el del venv `${XDG_DATA_HOME:-$HOME/.local/share}/agent-progress/venv/bin/python`
     si existe; si no, el primero de `python3`, `python`, `py` que arranque.
  4. Si ese python no importa `rich`: `python -m venv --clear <venv>` y
     `<venv>/bin/python -m pip install --quiet --disable-pip-version-check -r requirements.txt`;
     si falla, borra el venv y da error (falta red o `apt install python3-venv`).
  5. `--herdr`: `herdr pane split $HERDR_PANE_ID --direction down --ratio 0.7 --cwd <dir>
     --no-focus`, `rename`, `run`, `wait-output --match 'q para salir'`.
  6. Ventana: exige `x-terminal-emulator` y `DISPLAY`/`WAYLAND_DISPLAY` (si no, error con la
     orden a mano). Si hay `HERDR_PANE_ID`, la orden es `env HERDR_SOCKET_PATH=…
     HERDR_BIN_PATH=… <app> --panel $HERDR_PANE_ID` (las variables se pasan con `env` porque
     algunas terminales no heredan el entorno). Lanza `setsid -f x-terminal-emulator -T
     agent-progress -e <orden>` y comprueba con `pgrep -f 'progreso\.py'` que aparece un proceso
     nuevo y sigue vivo (hasta 10 × 0,5 s y 1 s más).
- `lanzar.ps1` (155 líneas, BOM): lo mismo en PowerShell; ventana con
  `Start-Process wt.exe -w new new-tab --title agent-progress powershell <orden>` (`-w new` para
  que sea una ventana nueva de verdad cuando WT es la terminal por defecto) o, sin `wt.exe`,
  `Start-Process powershell <orden>`; comprueba el arranque con `Get-CimInstance Win32_Process`.
- `agent-progress/`: la app.
  - `progreso.py` (punto de entrada; `argparse` con `fichero`, `--refresco SEGUNDOS`,
    `--panel ID`; `rich.live.Live`; teclas con `msvcrt` o `termios`; sale con `q`).
  - `extraer.py` (solo biblioteca estándar; lee los checks y sigue los enlaces a fases),
    `pintar.py` (Rich), `agente.py` (`herdr agent get <panel>`).
  - `requirements.txt` (`rich`, sin versión), `README.md`, `AGENTS.md`, `screenshot.png`.
  - `bin/agent-progress` (bash) y `bin/agent-progress.ps1` (BOM; si algo falla, «Pulsa Intro
    para cerrar.» para que la ventana no se cierre sola): ejecutan la app en la terminal actual
    con el python del venv o el del sistema (`exec python -B progreso.py "$@"`).
  - No hay tests. Necesita Python 3.8+ (usa `:=`).
- `example/`: un plan de prueba de tres fases (`tareas.md`, `tareas-001.md`…`tareas-003.md`).

La app no importa nada de fuera de su carpeta; la única dependencia con otro skill es el `grep`
del `SKILL.md`, que usa `~/.claude/skills/do-plan/planes.py carpetas`.

### Quién nombra agent-progress

- `AGENTS.md:36` (apartado «agent-progress»: vive en el skill, la lanzan `lanzar.sh` y
  `lanzar.ps1`, el instalador no hace nada con ella).
- `README.md:48`, `README.md:111` y la sección `### /do-agent-progress [plan]`
  (`README.md:140-149`).
- `skills/global/do-plan-aplicar/SKILL.md:169-175`: pregunta «¿Abro agent-progress…?» y, con un
  sí, sigue el skill `do-agent-progress`. No hay que cambiarlo.
- `img/ciclo-issue.json:58` («ofrece abrir agent-progress»). No hay que cambiarlo.
- `bin/agent-kit-install.py`, sus tests, `INSTALACION.md` y `agents_wiki/`: nada.

### Cómo deja comandos el instalador (`bin/agent-kit-install.py`)

- `enlazar_lanzador(nombre, lanzador, explicacion)` (≈l.413-426): enlaza
  `~/.local/bin/<nombre>` al lanzador del kit; si ya está bien no hace nada; si hay un fichero
  real, avisa y lo deja; un enlace a otro sitio se rehace.
- `instalar_comando_propio()` (≈l.849-882): se llama siempre desde `ejecutar_instalacion`
  (≈l.1285), también con `--solo-global`; enlaza `agent-kit-install.sh` y, si `~/.local/bin` no
  está en el PATH, lo añade a `~/.bashrc`/`~/.zshrc` en un bloque con marcas. En Windows,
  `instalar_comando_propio_windows()` (≈l.827-836): enlace para Git Bash, `escribir_cmd(...)` y
  `anadir_al_path_windows(bin_dir)` (PATH de usuario en `HKCU\Environment`).
- `escribir_cmd(dest, lineas, marca)` (≈l.739-766): CRLF, codificación `oem`; solo reescribe un
  `.cmd` existente si contiene la `marca` (si no, es ajeno: avisa y lo deja). `ruta_cmd(*partes)`
  (≈l.697-699) da la ruta del kit con `\` y `%` escapado. Ejemplo: `cmd_human_markdown()`
  (≈l.718-724).
- Las aplicaciones opcionales (`APLICACIONES`, `--con-*`, `app_instalada`, guardado en
  `agents.config.json`) **no** se usan para agent-progress: se instala siempre.
- No hay nada que gestione venvs ni pip. Los `<nombre>.instalar.py` (≈l.329-379) son para skills
  y agentes y no se usan aquí.
- Tests: `bin/test_agent_kit_install.py`, clases `GlobalesTest`
  (`test_hook_post_merge_y_comando_propio`, ≈l.255), `AplicacionesTest` (≈l.667) y
  `WindowsTest` (≈l.1216, Windows simulado con `RegistroFalso`; por ejemplo
  `test_cmd_de_human_markdown_con_crlf_node_y_la_ruta_del_kit`, ≈l.1275, y
  `test_un_cmd_ajeno_se_respeta_y_se_avisa`, ≈l.1313). Se lanzan con
  `python3 -m unittest bin/test_agent_kit_install.py`.

### La wiki

`agents_wiki/` tiene secciones para software-factory, human-markdown, agent-sandbox y github,
pero nada de agent-progress. La de `github/` (`arquitectura.md`, `pruebas.md`, `glosario.md`,
`ADR.md` y su sección en `index.md` con un párrafo de presentación) es el modelo.

## Cuerpo

### Cómo queda

```
agent-progress/
├── bin/agent-progress   lanzador bash (Linux y Git Bash)
├── progreso.py          punto de entrada
├── ventana.py           abre la ventana nueva (nuevo)
├── extraer.py
├── pintar.py
├── agente.py
├── requirements.txt     rich
├── example/             plan de 3 fases para probar
├── tests/               unittest
├── README.md
├── AGENTS.md
└── screenshot.png

skills/global/do-agent-progress/
└── SKILL.md             solo esto

~/.local/bin/agent-progress      -> enlace a agent-progress/bin/agent-progress
~/.local/bin/agent-progress.cmd  (solo Windows, lo escribe el instalador)
~/.local/share/agent-progress/venv   (lo crea el instalador; respeta XDG_DATA_HOME)
```

### El comando

`agent-progress [--refresco SEGUNDOS] [--panel ID] [--en-esta-terminal] <tareas.md>`

- **Siempre abre una ventana nueva** y vuelve en cuanto la app ha arrancado en ella. Lo hace
  `ventana.py`, en Python, con el mismo código en los dos sistemas:
  - Linux: con `DISPLAY` o `WAYLAND_DISPLAY` y `x-terminal-emulator` en el PATH,
    `x-terminal-emulator -T agent-progress -e <python> <progreso.py> --en-esta-terminal …` en una
    sesión nueva (equivalente a `setsid -f`, sin heredar la entrada ni la salida). Solo
    `x-terminal-emulator`.
  - Windows: con `wt.exe`, `wt.exe -w new new-tab --title agent-progress <python> <progreso.py>
    --en-esta-terminal …`; sin `wt.exe`, una consola nueva (`CREATE_NEW_CONSOLE`).
  - `<python>` es el mismo con el que corre (`sys.executable`).
  - Comprueba que la app ha arrancado y sigue viva (hoy: hasta 10 × 0,5 s y 1 s más). Cómo se
    detecta es libre (por ejemplo, un fichero que la app crea al empezar a pintar y cuya ruta se
    le pasa por una variable de entorno), pero no depende de `pgrep` ni de PowerShell. Si no
    arranca, error con la orden para lanzarlo a mano.
- **`--en-esta-terminal`**, documentada en `--help` y en el README: la app se ejecuta en la
  terminal actual (es lo que usa la ventana nueva y lo que puede usar quien lo quiera ver en su
  terminal).
- **Sin entorno gráfico** (sin `DISPLAY`/`WAYLAND_DISPLAY`, o sin `x-terminal-emulator` en
  Linux): se ejecuta en la terminal actual, como con `--en-esta-terminal`. Si tampoco hay
  terminal (la entrada o la salida no son una tty, como cuando lo lanza Claude con Bash), error
  con la orden para lanzarlo a mano.
- **herdr**: si no se da `--panel` y existe `HERDR_PANE_ID`, se usa ese panel. A la ventana
  nueva se le pasan `--panel` y, si están definidas, `HERDR_SOCKET_PATH` y `HERDR_BIN_PATH`
  explícitamente en la orden (por ejemplo con `env` en Linux), porque algunas terminales no
  heredan el entorno. Desaparece `--herdr` (abrir un panel de herdr).
- **Si la app falla dentro de la ventana** (con `--en-esta-terminal` lanzada por `ventana.py`),
  espera a que se pulse Intro antes de terminar, para que la ventana no se cierre sin dejar ver
  el error (como hoy `bin/agent-progress.ps1`).
- La ruta del plan se convierte en absoluta antes de abrir la ventana. El resto de la app (qué
  pinta, cómo lee los planes, `--refresco`, `q` para salir) no cambia.
- Si no se puede importar Rich: error «falta Rich: lanza agent-kit-install.sh» (con el nombre del
  comando que corresponda en Windows).

### Los lanzadores

- `agent-progress/bin/agent-progress` (bash): resuelve su carpeta real con `readlink -f`, elige
  python y hace `exec <python> -B <carpeta>/../progreso.py "$@"`. Python: el del venv
  (`${XDG_DATA_HOME:-$HOME/.local/share}/agent-progress/venv/bin/python` o, en Git Bash,
  `…/venv/Scripts/python.exe`); si no hay venv, el primero de `python3`, `python`, `py` que pueda
  importar `rich`; si ninguno, el error «falta Rich: lanza agent-kit-install.sh». Nunca instala
  nada.
- `agent-progress.cmd` (Windows, lo escribe el instalador en `%USERPROFILE%\.local\bin`): llama a
  `progreso.py` del kit con el python del venv, cuya ruta absoluta escribe el instalador en el
  `.cmd`; si no existe, el primero de `python3`, `python`, `py` que importe `rich`; si no, el
  mismo error. La marca para `escribir_cmd` es `agent-progress\progreso.py`.

### El instalador

Siempre (también con `--solo-global`, sin terminal y desde el hook `post-merge`), junto a
`instalar_comando_propio()`:

1. `enlazar_lanzador("agent-progress", KIT/agent-progress/bin/agent-progress, "")`.
2. En Windows, además, `escribir_cmd(~/.local/bin/agent-progress.cmd, cmd_agent_progress(),
   "agent-progress\\progreso.py")`.
3. El venv `${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv`: si existe y su python importa
   `rich`, no hace nada (no necesita red). Si falta o está roto, `sys.executable -m venv --clear`
   y `<venv python> -m pip install --quiet --disable-pip-version-check -r
   agent-progress/requirements.txt`. Si algo falla, borra el venv a medias, avisa (falta red, o
   en Debian/Ubuntu `apt install python3-venv`) y sigue.

No se guarda en `agents.config.json` ni tiene opción `--con-*`.

### El skill

`skills/global/do-agent-progress/SKILL.md` queda en:

1. Elegir el fichero de tareas **principal** (nunca una fase suelta salvo que se pida): el del
   argumento (un `.md`, o una carpeta o slug de la carpeta de planes, de la que vale su
   `tareas.md` o el plan con checks); si no hay, el plan que se está aplicando o se acaba de
   escribir en la conversación; si no hay ninguno, preguntar. Se quita el `grep` + `ls -t`.
2. Lanzar `agent-progress <ruta/tareas.md>` con la herramienta Bash (en Windows, Git Bash, que
   encuentra el enlace de `~/.local/bin`). Si el comando no existe, decir que se lance
   `agent-kit-install.sh`. Decir en una línea qué plan se muestra y que se sale con `q`. Si
   falla, contar el mensaje del comando.

La `description` del skill cambia lo justo (ya no dice cómo se abre, solo qué es y cuándo se usa).

### Tareas

- [✅] Mover la app a `agent-progress/` en la raíz del kit con `git mv`: los módulos de
  `skills/global/do-agent-progress/agent-progress/` (`progreso.py`, `extraer.py`, `pintar.py`,
  `agente.py`, `requirements.txt`, `README.md`, `AGENTS.md`, `screenshot.png`, `bin/agent-progress`)
  y `skills/global/do-agent-progress/example/` a `agent-progress/example/`. Borrar `lanzar.sh`,
  `lanzar.ps1` y `bin/agent-progress.ps1`. Hecho cuando el skill solo tiene `SKILL.md` y
  `agent-progress/` tiene la estructura de «Cómo queda» (sin `ventana.py` ni `tests/` todavía).
- [✅] Escribir `agent-progress/ventana.py` y adaptar `progreso.py` según «El comando»:
  `--en-esta-terminal`, apertura de la ventana en Linux y Windows con comprobación de arranque,
  caída a la terminal actual sin entorno gráfico, error sin tty, `--panel` desde
  `HERDR_PANE_ID` con las variables de herdr pasadas en la orden, espera de Intro si falla dentro
  de la ventana, ruta absoluta y error claro si falta Rich. Sin dependencias nuevas (biblioteca
  estándar). Hecho cuando `python3 agent-progress/progreso.py --help` documenta las tres opciones
  y, en este escritorio, `python3 agent-progress/progreso.py agent-progress/example/tareas.md`
  abre una ventana con el progreso y vuelve.
- [✅] Reescribir `agent-progress/bin/agent-progress` según «Los lanzadores» (venv, o python del
  sistema con Rich, o error; nunca instala). Hecho cuando, enlazado desde otra carpeta, lanza la
  app con el venv y, sin venv y sin Rich en el sistema, da el error «falta Rich: lanza
  agent-kit-install.sh».
- [✅] Tests de la app en `agent-progress/tests/` con `unittest`, sin abrir ventanas de verdad
  (sustituyendo `subprocess`, `shutil.which` y el entorno): qué orden construye `ventana.py` en
  Linux (con y sin herdr) y en Windows (con y sin `wt.exe`), cuándo elige ventana, terminal
  actual o error, que `HERDR_PANE_ID` da `--panel` y que un `--panel` explícito manda, y
  `extraer.py` sobre `agent-progress/example/` (totales, fases y tarea actual). Hecho cuando
  `python3 -m unittest discover -s agent-progress/tests` pasa.
- [✅] Instalador: en `bin/agent-kit-install.py`, una función (por ejemplo
  `instalar_agent_progress()`) que hace lo de «El instalador», llamada siempre desde
  `ejecutar_instalacion` junto a `instalar_comando_propio()`, y `cmd_agent_progress()` para el
  `.cmd`. Hecho cuando la tarea siguiente pasa.
- [✅] Tests del instalador en `bin/test_agent_kit_install.py`, con el venv y pip simulados (sin
  red): el enlace en `~/.local/bin` se crea siempre, también con `--solo-global`; un fichero real
  en su sitio se deja y se avisa; el venv se crea si falta, se rehace si no importa Rich y no se
  toca si está bien; si pip falla se avisa, no queda venv a medias y el instalador sigue; en
  `WindowsTest`, el `.cmd` con CRLF, la ruta del kit y la del venv, el enlace para Git Bash, y un
  `agent-progress.cmd` ajeno se respeta. Hecho cuando
  `python3 -m unittest bin/test_agent_kit_install.py` pasa entero.
- [✅] Reescribir `skills/global/do-agent-progress/SKILL.md` según «El skill», con la línea de que
  sus órdenes son de bash y en Windows van con la herramienta Bash. Hecho cuando no nombra
  `lanzar.sh`, `lanzar.ps1`, `--herdr` ni `planes.py`.
- [✅] Documentación del kit: `AGENTS.md` (la estructura con `agent-progress/` y el apartado
  «agent-progress»: carpeta propia, comando `agent-progress` que el instalador deja siempre en
  `~/.local/bin`, venv que crea el instalador solo si falta), `README.md` (sección
  `/do-agent-progress` y donde haga falta: el comando `agent-progress` también a mano),
  `INSTALACION.md` (el comando que deja el instalador, el venv y `python3-venv`),
  `agent-progress/README.md` y `agent-progress/AGENTS.md` (uso del comando, opciones, lanzadores,
  tests; sin «el instalador no hace nada»). Hecho cuando
  `grep -rn "lanzar\.sh\|lanzar\.ps1\|do-agent-progress/agent-progress" --exclude-dir=agents_plans --exclude-dir=.git .`
  no da nada.
- [✅] Comprobar que todo funciona: `python3 -m unittest bin/test_agent_kit_install.py`,
  `python3 -m unittest discover -s agent-progress/tests`; lanzar el instalador con un `HOME`
  temporal (`HOME=$(mktemp -d) bin/agent-kit-install.sh --solo-global`) y ver que deja
  `~/.local/bin/agent-progress` y el venv con Rich; lanzarlo otra vez y ver que no vuelve a
  crear el venv; en esta máquina, `agent-kit-install.sh --solo-global` y después
  `agent-progress agent-progress/example/tareas.md` desde otra carpeta abre la ventana; y
  `agent-progress … </dev/null` sin tty da el error con la orden a mano.

## Decisiones

- **Siempre se abre una ventana nueva**; `--en-esta-terminal` (documentada) ejecuta en la
  terminal actual. El usuario lo prefirió a ejecutar por defecto en la terminal actual con
  `--ventana`. Candidata a ADR (`agents_wiki/agent-progress/ADR.md`).
- **La ventana la abre la app, en Python (`ventana.py`)**: un solo código para Linux y Windows;
  desaparecen los dos lanzadores con lógica. Candidata a ADR.
- **Sin entorno gráfico se ejecuta en la terminal actual**; sin tty, error con la orden a mano.
- **En Linux solo `x-terminal-emulator`**: menos código y más fácil de probar; fuera de Debian y
  Ubuntu se cae a la terminal actual. Parte del ADR de la ventana.
- **Rich en un venv que crea el instalador, solo si falta o está roto**: lo prepara el instalador,
  como se pidió, sin red en cada `git pull`. El comando nunca instala; sin venv usa el python del
  sistema si tiene Rich. Candidata a ADR.
- **Se instala siempre**, también con `--solo-global`, sin opción `--con-*` ni entrada en
  `agents.config.json`: el skill `do-agent-progress` es global y siempre está instalado.
  Candidata a ADR.
- **De herdr solo queda `--panel`**, que el comando toma solo de `HERDR_PANE_ID`; se quita
  `--herdr`. Candidata a ADR.
- **La carpeta como `github/`**: los módulos sueltos como están, `ventana.py` nuevo, `bin/`,
  `tests/` y `example/`.
- **El skill solo elige el plan y lanza el comando**: argumento, plan que se aplica o se acaba de
  escribir, o pregunta; se quita la búsqueda del plan más reciente.
- **Tests del instalador y de la app.**
- **Se documenta en la wiki**, en `agents_wiki/agent-progress/`.

## Documentación

- `agents_wiki/index.md`: en el resumen inicial, `agent-progress/` con la app de barras de
  progreso de los planes (en Python con Rich); una sección nueva `## agent-progress` con un
  párrafo de presentación y las tres páginas.
- `agents_wiki/agent-progress/arquitectura.md` (nueva): qué es agent-progress, la carpeta y sus
  módulos (`progreso.py`, `ventana.py`, `extraer.py`, `pintar.py`, `agente.py`), el flujo
  `.md → extraer → pintar`, cómo se abre la ventana en cada sistema y se comprueba el arranque,
  `--en-esta-terminal` y la caída a la terminal actual, herdr (`--panel`, `HERDR_PANE_ID`, las
  variables pasadas en la orden), los lanzadores (`bin/agent-progress` y el `.cmd`), el venv y
  qué hace el instalador, y cómo lo usa el skill `do-agent-progress`.
- `agents_wiki/agent-progress/pruebas.md` (nueva): cómo se prueba (`python3 -m unittest discover
  -s agent-progress/tests`, qué se sustituye para no abrir ventanas, qué cubre cada fichero) y
  qué cubren los tests del instalador.
- `agents_wiki/agent-progress/ADR.md` (nuevo), con:

```markdown
## ADR-01 · agent-progress es un comando del kit en el PATH, fuera del skill

**Contexto:** la app vivía dentro del skill do-agent-progress y solo se abría con los lanzadores del skill (`lanzar.sh` y `lanzar.ps1`), así que no se podía lanzar a mano desde cualquier carpeta y el skill llevaba código que no era suyo.
**Decisión:** el código está en `/agent-progress/` y el instalador deja el comando `agent-progress` en `~/.local/bin` (un enlace a `agent-progress/bin/agent-progress` y, en Windows, además `agent-progress.cmd`). El skill solo elige el plan y lanza `agent-progress <plan>`.
**Alternativas descartadas:** dejar la app en el skill con sus lanzadores (no hay comando y el skill tiene lógica); que el skill abra la ventana y el comando solo pinte (el skill vuelve a tener código).
**Consecuencias:** el skill depende de que el instalador haya dejado el comando; si no está, dice que se lance `agent-kit-install.sh`.

## ADR-02 · El comando siempre abre una ventana nueva, y la abre Python

**Contexto:** Claude no puede enseñar una app de pantalla completa en su herramienta Bash, así que hay que abrirla fuera, y la lógica de abrir la ventana estaba duplicada en bash y en PowerShell.
**Decisión:** `agent-progress <plan>` abre siempre una ventana nueva desde `ventana.py` (Linux: `x-terminal-emulator`; Windows: `wt.exe -w new` o una consola nueva) y comprueba que la app arranca. `--en-esta-terminal` la ejecuta en la terminal actual; sin entorno gráfico se hace eso solo, y sin tty se da un error con la orden a mano.
**Alternativas descartadas:** ejecutar por defecto en la terminal actual con una opción `--ventana` (el usuario prefirió que el uso normal sea abrir la ventana); mantener dos lanzadores, bash y PowerShell, con la misma lógica (dos códigos que mantener iguales); probar una lista de terminales de Linux (gnome-terminal, konsole, kitty…: cada una pasa los argumentos a su manera y hay que probarlas todas; fuera de Debian y Ubuntu se cae a la terminal actual).
**Consecuencias:** en Linux sin `x-terminal-emulator` no hay ventana; los lanzadores solo eligen python.

## ADR-03 · Rich va en un venv que crea el instalador, solo si falta o está roto

**Contexto:** Rich es la única dependencia que no trae Python y antes la instalaba el lanzador la primera vez que se usaba.
**Decisión:** `agent-kit-install` crea `${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv` con `pip install -r agent-progress/requirements.txt` cuando falta o su python no importa Rich; si no, no hace nada. Si falla, avisa y sigue. El comando nunca instala: usa el venv o, si no hay, un python del sistema con Rich, y si no, pide lanzar el instalador.
**Alternativas descartadas:** copiar Rich y sus dependencias en el repositorio (código de terceros que actualizar a mano); que lo cree el comando la primera vez (lo que se quería era que lo preparase el instalador); `pip install -U` en cada ejecución (red y tiempo en cada `git pull`, porque el instalador corre en el hook post-merge).
**Consecuencias:** en Debian/Ubuntu hace falta `python3-venv`; Rich no se actualiza solo (se borra el venv y se relanza el instalador).

## ADR-04 · agent-progress se instala siempre, no es una aplicación opcional

**Contexto:** las apps del kit como human-markdown solo se instalan con `--con-*` o si están en `agents.config.json`.
**Decisión:** el comando y su venv se instalan en cada ejecución del instalador, también con `--solo-global`, sin opción ni entrada en el config.
**Alternativas descartadas:** `--con-agent-progress` como una aplicación más (el skill global do-agent-progress está siempre instalado y se quedaría sin comando que lanzar).
**Consecuencias:** cada máquina con el kit tiene el comando y su venv.

## ADR-05 · De herdr solo se usa `--panel`, y se toma solo de `HERDR_PANE_ID`

**Contexto:** los lanzadores sabían abrir agent-progress en un panel de herdr (`--herdr`) y pasar a la app el panel del agente para avisar si está bloqueado.
**Decisión:** el comando solo tiene `--panel`; si no se da y existe `HERDR_PANE_ID`, se usa ese, y a la ventana nueva se le pasan en la orden `HERDR_SOCKET_PATH` y `HERDR_BIN_PATH`, porque algunas terminales no heredan el entorno.
**Alternativas descartadas:** mantener `--herdr` para abrir un panel (no se quiere); que el skill pase `--panel $HERDR_PANE_ID` (el skill tendría que saber de herdr); quitar herdr del todo (se pierde el aviso de agente bloqueado).
**Consecuencias:** dentro de herdr agent-progress se abre en una ventana aparte, no en un panel.
```

## Dudas pendientes

Nada.

## Descartado

- Ejecutar por defecto en la terminal actual y abrir la ventana con `--ventana`: el usuario
  prefiere que el comando siempre abra una ventana.
- Que la ventana la abra el skill: el skill no debe tener lógica.
- Mantener dos lanzadores (bash y PowerShell) con la lógica de la ventana: dos códigos iguales que
  mantener.
- Copiar Rich en el repositorio: código de terceros que actualizar a mano.
- Que el venv lo cree el comando la primera vez: lo debe preparar el instalador.
- `pip install -U` en cada ejecución del instalador: red y tiempo en cada `git pull`.
- `--con-agent-progress` como aplicación opcional: el skill global se quedaría sin comando.
- Abrir un panel de herdr con `--herdr`: no se quiere; queda solo `--panel`.
- Probar una lista de terminales de Linux: más código y más casos; basta `x-terminal-emulator`.
- Meter el código en un paquete Python (`agent_progress/`, `python -m`): hay que cambiar imports
  sin necesidad.
- Mantener en el skill la búsqueda del plan con checks modificado más recientemente (`grep` +
  `ls -t`): el skill solo lanza el plan que se aplica o pregunta.
- Que `--en-esta-terminal` sea una opción interna y oculta: se documenta.

## Fuera de alcance

- Cambiar lo que pinta la app o cómo lee los planes (`extraer.py`, `pintar.py`, `agente.py`
  siguen igual).
- Cambiar `skills/global/do-plan-aplicar/SKILL.md` o `img/ciclo-issue.json`.
