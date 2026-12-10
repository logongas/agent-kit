---
description: La app agent-progress pasa a vivir dentro del skill global do-agent-progress, que se lanza desde allí en Linux (lanzar.sh) y en Windows (lanzar.ps1, traído de prueba2), con el venv de Rich preparado por los lanzadores y sin nada de agent-progress en el instalador.
---

# agent-progress en Windows y dentro de su skill

Que `/do-agent-progress` funcione en Windows igual que en Linux, sin estropear
lo de Linux, y que la app deje de instalarse aparte: vive y se lanza desde la
carpeta del skill.

## Intención

`/do-agent-progress` solo funciona en Linux: `lanzar.sh` abre la ventana con
`x-terminal-emulator` y `progreso.py` lee el teclado con `termios`, `tty` y
`select`, que en Windows no existen. En el repositorio
<https://github.com/lgonzalezmislata/prueba2> (carpeta
`.claude/skills/do-agent-progress`) hay una versión que ya funciona en Windows:
de ahí se traen los cambios.

Además, hasta ahora la app vive en `agent-progress/` de la raíz del kit y
`agent-kit-install.sh` (bash, solo para Linux) la copia en
`~/.local/share/agent-progress/app`, crea un venv con Rich y enlaza su lanzador
en `~/.local/bin`. En Windows ese instalador no sirve. El usuario decide cambiar
el funcionamiento: **la app está siempre dentro del skill y se lanza desde el
skill** (como en prueba2). Así sobra `agent-progress/` de la raíz y el
instalador no hace nada sobre agent-progress. El venv con Rich lo preparan los
propios lanzadores del skill la primera vez.

Al acabar: el skill funciona en Linux exactamente como ahora (más los
argumentos extra) y en Windows con PowerShell, y el kit no tiene agent-progress
fuera de `skills/global/do-agent-progress/`.

## Contexto

Situación de partida en el kit:

- `agent-progress/`, en git: `AGENTS.md`, `README.md`, `agente.py`,
  `extraer.py`, `pintar.py`, `progreso.py`, `requirements.txt` (`rich`),
  `screenshot.png`, `bin/agent-progress`. (`__pycache__/` está ignorado por el
  `.gitignore` de la raíz.)
- `agent-progress/bin/agent-progress` (bash): usa
  `DATOS=${XDG_DATA_HOME:-$HOME/.local/share}/agent-progress`,
  `APP=${AGENT_PROGRESS_APP:-$DATOS/app}` y el python de `$DATOS/venv/bin/python`
  o, si no está, `python3`; hace `exec "$PYTHON" -B "$APP/progreso.py" "$@"`.
- `skills/global/do-agent-progress/`: `SKILL.md` y `lanzar.sh`. `lanzar.sh`
  busca la orden `agent-progress` en el PATH (`command -v agent-progress`),
  admite solo `[--herdr] <tareas.md>`, y o bien abre un panel de herdr o bien
  una ventana con `setsid -f x-terminal-emulator -T agent-progress -e ...`, y
  comprueba que ha arrancado buscando un proceso nuevo de `progreso\.py`.
- `skills/global/do-agent-progress` se enlaza entera en `~/.claude/skills`, así
  que `lanzar.sh` tiene que resolver su enlace (`readlink -f`) para encontrar la
  carpeta real del skill.
- `bin/agent-kit-install.sh`: comentario de cabecera (líneas ~26-27,
  «La de agent-progress se copia desde el propio kit...»), ayuda de `uso()`
  (`--solo-global` dice «human-markdown y agent-progress»; opción
  `--sin-agent-progress`), la función `instalar_agent_progress()` con su
  sección `# ---------- agent-progress ----------` (~líneas 325-383), la
  variable `AGENT_PROGRESS=1` en la línea de valores por defecto (~387), el
  `case` de `--sin-agent-progress` (~396) y la llamada
  `if [ "$AGENT_PROGRESS" = 1 ]; then instalar_agent_progress; fi` (~450).
- `AGENTS.md` de la raíz: en «Estructura», la línea
  `agent-progress/     → la app del skill global do-agent-progress (...)`, y el
  apartado `- **agent-progress**: el instalador también deja el comando...`.
- `skills/global/do-plan-aplicar/SKILL.md` (~162-165) ofrece abrir
  `do-agent-progress`: no cambia.
- La wiki (`agents_wiki/`) no tiene nada de agent-progress.
- En esta máquina no hay PowerShell (`pwsh`): lo de Windows no se puede probar
  aquí.

Lo que tiene prueba2 (carpeta `.claude/skills/do-agent-progress`), comparado con
el kit. Se lee con
`gh api "repos/lgonzalezmislata/prueba2/contents/.claude/skills/do-agent-progress/<fichero>" -H "Accept: application/vnd.github.raw"`:

- `agent-progress/agente.py`, `extraer.py`, `pintar.py`, `README.md`,
  `AGENTS.md`, `requirements.txt`, `bin/agent-progress`: **iguales** a los del
  kit.
- `agent-progress/progreso.py`: los imports `select`, `termios` y `tty` pasan a
  hacerse solo si `os.name != "nt"`; en Windows se importa `msvcrt`. El gestor
  de contexto del modo de teclado no hace nada en Windows (getwch ya lee tecla a
  tecla y sin eco). La espera de teclas, en Windows, sondea `msvcrt.kbhit()` y
  lee con `msvcrt.getwch()` hasta el límite de tiempo. Al empezar, para
  `sys.stdout` y `sys.stderr`, si tienen `reconfigure`, se llama con
  `errors="replace"` (la consola clásica de Windows no sabe codificar `▶` o
  `█`). En Linux el comportamiento no cambia.
- `agent-progress/bin/agent-progress.ps1` (nuevo): lanzador de la app en
  PowerShell. Busca la app en `~/.local/share/agent-progress/app` y si no, al
  lado (`$PSScriptRoot\..`); python del venv en `venv\Scripts\python.exe` o, si
  no, `python`; si algo falla, deja la ventana abierta con «Pulsa Intro para
  cerrar.».
- `lanzar.ps1` (nuevo): equivalente de `lanzar.sh`. Con `--herdr`, panel de
  herdr; sin él, ventana nueva con `wt.exe -w new new-tab --title
  agent-progress powershell ...` (con Windows Terminal como terminal por
  defecto, lanzar `powershell` a pelo no abre ventana visible) o
  `Start-Process powershell` si no hay `wt.exe`; comprueba el arranque buscando
  un proceso nuevo cuya línea de órdenes tenga `progreso.py`
  (`Get-CimInstance Win32_Process`). Pasa a la app los argumentos que vienen
  después del fichero.
- `lanzar.sh`: el único cambio es que pasa a la app los argumentos que vienen
  después del fichero (`[ $# -ge 1 ]`, `shift`, `"$@"` en el `a_mano`, en el
  `herdr pane run` y en `orden+=("$@")`).
- `SKILL.md`: añade en el paso 2 la orden de Windows
  (`powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\do-agent-progress\lanzar.ps1" <ruta\tareas.md>`)
  y que los dos lanzadores pasan los argumentos extra a la app.
- `example/`: `tareas.md`, `tareas-001.md`, `tareas-002.md`,
  `tareas-003.md`, un plan de prueba con tres fases.
- Los `.ps1` de prueba2 están en UTF-8 **con BOM**: hace falta para que
  Windows PowerShell 5.1 lea bien las tildes. Hay que conservarlo.

## Tareas

- [✅] **Mover la app dentro del skill.** Con `git mv`, mover todo lo que hay en
  git bajo `agent-progress/` (los `.py`, `requirements.txt`, `README.md`,
  `AGENTS.md`, `screenshot.png` y `bin/agent-progress`) a
  `skills/global/do-agent-progress/agent-progress/`, manteniendo la misma
  estructura (`bin/` incluido), y borrar lo que quede de `agent-progress/` en la
  raíz (el `__pycache__` ignorado). No se cambia el contenido en esta tarea.
  Hecho cuando `agent-progress/` no existe en la raíz y `git status` enseña los
  ficheros como renombrados.

- [✅] **Traer los cambios de Windows a `progreso.py`.** En
  `skills/global/do-agent-progress/agent-progress/progreso.py`, aplicar los
  cambios del `progreso.py` de prueba2 (ver Contexto; bajarlo con `gh api` y
  hacer `diff` con el del kit para ver exactamente qué cambia). Lo de Linux no
  cambia: en Linux sigue usando `termios`/`tty`/`select` igual que ahora.
  Hecho cuando el fichero es igual al de prueba2 (`diff` vacío) y
  `python3 -m py_compile` pasa.

- [✅] **Lanzador bash de la app sin instalación.** En
  `skills/global/do-agent-progress/agent-progress/bin/agent-progress`: la app es
  la carpeta padre de la carpeta real del script
  (`$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/..`), no
  `~/.local/share/agent-progress/app`; se quita `AGENT_PROGRESS_APP`. El python
  es `${XDG_DATA_HOME:-$HOME/.local/share}/agent-progress/venv/bin/python` si es
  ejecutable y, si no, el primero de `python3`, `python`, `py` que arranque de
  verdad (`"$p" -c ''` sin error). Actualizar los comentarios de cabecera (ya no
  lo enlaza el instalador ni hay copia instalada) y el mensaje de error de
  «no está la app» (ya no remite a `agent-kit-install.sh`). Hecho cuando
  `skills/global/do-agent-progress/agent-progress/bin/agent-progress --help`
  enseña la ayuda de `progreso.py`.

- [✅] **Lanzador PowerShell de la app.** Crear
  `skills/global/do-agent-progress/agent-progress/bin/agent-progress.ps1` a
  partir del de prueba2, en UTF-8 con BOM, con los mismos cambios que el de bash:
  la app es siempre `$PSScriptRoot\..` (se quitan `AGENT_PROGRESS_APP` y la
  búsqueda en `~/.local/share/agent-progress/app`); el python es
  `<datos>\venv\Scripts\python.exe` si existe (`<datos>` =
  `$env:XDG_DATA_HOME\agent-progress` o `$HOME\.local\share\agent-progress`,
  como en prueba2) y, si no, el primero de `python3`, `python`, `py` que
  arranque de verdad (`& $p -c ""` con `$LASTEXITCODE` 0; así se evita el falso
  `python3` de la Microsoft Store). Se conserva la pausa «Pulsa Intro para
  cerrar.» si falla. Comentarios y mensajes sin referencias al instalador.
  Hecho cuando el fichero existe, empieza por el BOM (`head -c3 | od -c` da
  `357 273 277`) y no nombra `agent-kit-install` ni `AGENT_PROGRESS_APP`.

- [✅] **`lanzar.sh` usa la app del skill, pasa argumentos y prepara Rich.** En
  `skills/global/do-agent-progress/lanzar.sh`:
  - La app es `<carpeta real de lanzar.sh>/agent-progress/bin/agent-progress`
    (resolviendo el enlace con `readlink -f`), no `command -v agent-progress`;
    se quita el `export PATH=...$HOME/.local/bin` si ya no hace falta y el
    error que remite a `agent-kit-install.sh`.
  - Pasa a la app los argumentos que vienen después del fichero, como el
    `lanzar.sh` de prueba2 (ver Contexto): uso
    `lanzar.sh [--herdr] <tareas.md> [argumentos de la app]`, en el `a_mano`
    (que ahora da la ruta completa del lanzador de la app), en el `herdr pane
    run` y en la orden de la ventana.
  - Antes de abrir el panel o la ventana, se asegura de que hay Rich: elige el
    python como el lanzador de la app (venv si existe; si no, el primero de
    `python3`, `python`, `py` que arranque). Si ese python no puede
    `import rich`, crea el venv en
    `${XDG_DATA_HOME:-$HOME/.local/share}/agent-progress/venv`
    (`<python> -m venv --clear`) e instala
    `agent-progress/requirements.txt` con su pip, avisando en una línea. Si
    falla, borra el venv a medias y da un error que dice qué falta (red o
    `python3-venv`) y la orden a mano. Si no hay ningún python, error.
  - Todo lo demás (herdr, `x-terminal-emulator`, comprobación del proceso
    `progreso\.py`) se queda como está.
  Hecho cuando `bash -n` pasa y la comprobación final lo confirma.

- [✅] **Crear `lanzar.ps1`.** Crear `skills/global/do-agent-progress/lanzar.ps1`
  a partir del de prueba2 (bajarlo con `gh api`), en UTF-8 con BOM, con estos
  cambios:
  - La app es siempre `$PSScriptRoot\agent-progress\bin\agent-progress.ps1`
    (resolviendo el enlace si `$PSScriptRoot` es un enlace simbólico: si
    `(Get-Item $PSScriptRoot).Target` tiene valor, usar ese destino). Se quita
    la búsqueda con `Get-Command agent-progress.ps1` y el error que remite a
    `agent-kit-install.sh`.
  - Antes de abrir el panel o la ventana prepara Rich igual que `lanzar.sh`
    (mismo venv, con `venv\Scripts\python.exe`; mismos pythons en el mismo
    orden; mismo aviso y mismos errores).
  - El resto (herdr, `wt.exe -w new` o `powershell`, comprobación del
    proceso, argumentos extra) como en prueba2.
  Hecho cuando el fichero existe, empieza por el BOM y no nombra
  `agent-kit-install` ni `Get-Command agent-progress.ps1`.

- [✅] **Traer `example/`.** Copiar de prueba2 `example/tareas.md`,
  `tareas-001.md`, `tareas-002.md` y `tareas-003.md` a
  `skills/global/do-agent-progress/example/`, tal cual. Hecho cuando
  `python3 skills/global/do-agent-progress/agent-progress/extraer.py skills/global/do-agent-progress/example/tareas.md`
  da un JSON con tres hijos.

- [✅] **Quitar agent-progress del instalador.** En `bin/agent-kit-install.sh`,
  quitar todo lo de agent-progress (ver Contexto): la frase del comentario de
  cabecera, «y agent-progress» de la ayuda de `--solo-global` (queda
  «(y la Software Factory y human-markdown)»), la opción
  `--sin-agent-progress` de la ayuda y del `case`, `AGENT_PROGRESS=1`, la
  sección y la función `instalar_agent_progress()` y su llamada. Nada más
  cambia. Hecho cuando `grep -n -i progress bin/agent-kit-install.sh` no da
  nada y `bash -n bin/agent-kit-install.sh` pasa.

- [✅] **Actualizar `SKILL.md`.** En `skills/global/do-agent-progress/SKILL.md`:
  - Paso 1: el python con el que se lanza `planes.py` es el primero de
    `python3`, `python`, `py` que arranque (en Windows `python3` puede no
    existir o ser el falso de la Store), por ejemplo
    `py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"`
    y luego `"$py" "$HOME/.claude/skills/do-plan/planes.py" carpetas`.
  - Paso 2: como el de prueba2 (ver Contexto): orden de Linux con
    `lanzar.sh`, orden de Windows con
    `powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\do-agent-progress\lanzar.ps1" <ruta\tareas.md>`,
    que los dos pasan los argumentos extra a la app y que `--herdr` vale en los
    dos.
  - Que la app está en `agent-progress/` dentro del skill y que la primera vez
    el lanzador prepara Rich en un venv (puede tardar unos segundos).
  - En «Si falla»: ya no se remite a `agent-kit-install.sh --solo-global`; si
    falta python o no se puede instalar Rich, se cuenta el mensaje del
    lanzador.
  Hecho cuando el `SKILL.md` no nombra `agent-kit-install` y tiene las dos
  órdenes.

- [✅] **Actualizar el `README.md` de la app y el `AGENTS.md` de la raíz.**
  - `skills/global/do-agent-progress/agent-progress/README.md`: la sección
    «Instalada» pasa a decir que la app vive en el skill global
    `do-agent-progress` y se lanza desde allí con `lanzar.sh` (Linux) o
    `lanzar.ps1` (Windows), o a mano con `bin/agent-progress` o
    `bin/agent-progress.ps1`, y que el lanzador crea el venv con Rich en
    `~/.local/share/agent-progress/venv` si hace falta; el enlace a
    `SKILL.md` pasa a `../SKILL.md`. «Funciona en Linux y macOS» pasa a incluir
    Windows. Nada más cambia.
  - `AGENTS.md` de la raíz: quitar la línea `agent-progress/ → ...` de
    «Estructura» y reescribir el apartado `- **agent-progress**` para decir
    que la app de `do-agent-progress` vive dentro del skill
    (`skills/global/do-agent-progress/agent-progress/`), que la lanzan
    `lanzar.sh`/`lanzar.ps1` y que el instalador no hace nada con ella
    (prepara Rich el lanzador). Quitar cualquier otra mención a
    `--sin-agent-progress`.
  Hecho cuando `grep -rn "sin-agent-progress\|\.local/share/agent-progress/app" --exclude-dir=.git --exclude-dir=agents_plans .`
  no da nada.

- [✅] **Borrar los restos de la instalación vieja en esta máquina.** Borrar
  `~/.local/bin/agent-progress` (solo si es un enlace que apunta al kit) y la
  carpeta `~/.local/share/agent-progress/app`. **No** borrar
  `~/.local/share/agent-progress/venv`. Hecho cuando ninguno de los dos existe
  y el venv sigue.

- [✅] **Comprobar que todo funciona en Linux.**
  - `python3 -m py_compile` de todos los `.py` de
    `skills/global/do-agent-progress/agent-progress/`; `bash -n` de
    `lanzar.sh`, `agent-progress/bin/agent-progress` y
    `bin/agent-kit-install.sh`.
  - `bash ~/.claude/skills/do-agent-progress/lanzar.sh ~/.claude/skills/do-agent-progress/example/tareas.md`
    (por el enlace, como lo lanza el agente) abre una ventana y dice
    «agent-progress abierto en una ventana nueva»; repetirlo con
    `--refresco 2` detrás del fichero. Cerrar después las ventanas que se
    hayan abierto en esta comprobación.
  - Con un venv sin Rich (por ejemplo con `XDG_DATA_HOME` apuntando a una
    carpeta temporal vacía), `lanzar.sh` crea el venv, instala Rich y abre la
    ventana; borrar luego esa carpeta temporal.
  - `bin/agent-kit-install.sh --solo-global` termina sin errores y sin decir
    nada de agent-progress.
  - Los `.ps1` no se pueden ejecutar aquí (no hay PowerShell): comprobar solo
    que tienen BOM y releerlos buscando errores de sintaxis evidentes.

## Prueba en Windows (a mano, por el usuario)

No es una tarea con check: lo hace el usuario en un Windows con el kit
enlazado en `%USERPROFILE%\.claude\skills`.

1. En PowerShell:
   `powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\do-agent-progress\lanzar.ps1" "$env:USERPROFILE\.claude\skills\do-agent-progress\example\tareas.md"`.
   La primera vez crea el venv con Rich; se abre una ventana nueva de Windows
   Terminal con las barras y se sale con `q`.
2. Lo mismo con `--refresco 2` detrás del fichero.
3. Desde Claude Code en Windows, `/do-agent-progress` sin argumento encuentra
   un plan y lo abre.

## Decisiones

- **La app vive dentro del skill y se lanza desde él**; sobra `agent-progress/`
  de la raíz y el instalador no hace nada sobre agent-progress. Lo decide el
  usuario para que funcione igual en Windows, donde el instalador no sirve.
  Candidata a ADR en `agents_wiki/` si se documenta el kit (la wiki aún no
  tiene páginas propias): «las apps de los skills que no se compilan viven en
  el skill y no las instala el instalador».
- **Rich lo preparan `lanzar.sh` y `lanzar.ps1`** antes de abrir la ventana,
  en `~/.local/share/agent-progress/venv`: funciona igual en los dos sistemas y
  no depende del instalador. Antes de abrir, para que la espera de la
  comprobación de arranque no falle la primera vez.
- **Los dos lanzadores pasan a la app los argumentos que vienen después del
  fichero** (`--refresco 2`), como en prueba2.
- **Python**: se prueba `python3`, `python` y `py`, en ese orden, y vale el
  primero que arranca de verdad (en el paso 1 del `SKILL.md` y en los
  lanzadores).
- **Se trae `example/`** de prueba2, para probar sin un plan real.
- **Los restos de la instalación vieja** (`~/.local/bin/agent-progress` y
  `~/.local/share/agent-progress/app`) se borran a mano; el venv se queda.
- **Documentación**: `SKILL.md`, el `README.md` de la app (solo lo que queda
  mal) y el `AGENTS.md` de la raíz (obligado, porque nombra la carpeta que
  desaparece).

## Documentación

La wiki del kit (`agents_wiki/`) solo tiene `index.md` y no trata
agent-progress: **nada**. La documentación del kit que cambia (`AGENTS.md` de la
raíz, `SKILL.md`, `README.md` de la app) va en las tareas.

## Dudas pendientes

Ninguna.

## Descartado

- Que `lanzar.ps1` busque la app instalada o en el PATH: la app está siempre en
  el skill.
- Adaptar `agent-kit-install.sh` a Windows (Git Bash): mucho trabajo, y con la
  app en el skill no hace falta.
- Instalar Rich con un `do-agent-progress.instalar.sh`: solo funcionaría en
  Linux y el usuario no quiere nada de agent-progress en el instalador.
- Que el instalador limpie los restos de la instalación vieja: contradice que
  el instalador no haga nada sobre agent-progress.
- Dejar que el lanzador de la app cree el venv dentro de la ventana nueva: la
  comprobación de arranque (unos 5 s) fallaría la primera vez.

## Fuera de alcance

- El uso de `python3` en los demás skills del kit (`do-plan`, `planes.py`...)
  en Windows.
- Probar en Windows desde aquí: lo prueba el usuario a mano.
- Documentar Windows en otros sitios aparte de los nombrados.
