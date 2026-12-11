---
description: Todo el kit menos la Software Factory funciona en Windows - .gitattributes, instalador con enlaces simbólicos, .cmd y PATH de usuario, python y guardia de do-plan, línea de bash en los SKILL.md, human-markdown y nvm, probado con tests y pwsh, y una lista de pruebas a mano.
---

# Fase 3 · Windows

Al acabar, en un Windows con Git for Windows, Modo de desarrollador y Python 3.8+:
- se clona el kit;
- se lanza `agent-kit-install.ps1` (o `.sh` desde Git Bash);
- los skills funcionan igual que en Linux, salvo la Software Factory.

Nada de esto se puede probar en un Windows real. Se prueba simulando Windows en los tests, con
pwsh en esta máquina, y queda una lista de pruebas a mano (al final).

Guía: `skills/global/do-agent-progress/` (`lanzar.ps1`, `agent-progress/bin/agent-progress.ps1`) ya
funciona en Windows. Sus `.ps1` llevan BOM UTF-8, y eso es obligatorio para Windows PowerShell 5.1.

- [✅] **Fijar los fines de línea.**
  - El `.gitattributes` de la raíz queda con `* text=auto eol=lf` y, debajo, la regla que ya hay:
    `human-markdown/app/** -text -diff linguist-generated`.
  - Comprobar con `git add --renormalize . && git status` que no cambia ningún fichero (todo está
    ya en LF). Si alguno cambia, mirar por qué antes de seguir.
  - **Hecho cuando:** `git ls-files --eol | grep -v 'i/lf' | grep -v 'human-markdown/app/' | grep -v ' -text'`
    no da ficheros de texto propios.
- [✅] **Hacer el instalador portable a Windows** en `bin/agent-kit-install.py`, con
      `os.name == "nt"` en una función `es_windows()` para poder simularlo en los tests.
  - **Comprobaciones al empezar, en Windows.** Si alguna falla, explica qué hacer y para:
    - que puede crear un enlace simbólico. Se prueba con `os.symlink` en una carpeta temporal. Si
      falla: «Activa el Modo de desarrollador (Configuración → Sistema → Para programadores) y vuelve
      a lanzarlo»;
    - que el kit tiene `git -C <KIT> config core.symlinks` a `true`;
    - que `skills/global/human-markdown/references/ejemplo-spec.md` es un enlace. Si no: «Clona el kit
      con `git clone -c core.symlinks=true …`, o pon `git config core.symlinks true` y
      `git checkout -- .`»;
    - si `core.longpaths` no está a `true`, solo avisa.
  - **Rutas:**
    - comparar los destinos de los enlaces con `os.path.normcase` sobre rutas resueltas;
    - quitar el prefijo `\\?\` que puede devolver `os.readlink` en Windows;
    - en `.git/info/exclude`, las entradas siempre con `/`.
  - **Comandos en `%USERPROFILE%\.local\bin`, en Windows:**
    - el enlace `agent-kit-install.sh` (para Git Bash), como en Linux;
    - `agent-kit-install.cmd`, que llama a
      `powershell -NoProfile -ExecutionPolicy Bypass -File "<KIT>\bin\agent-kit-install.ps1" %*`;
    - si human-markdown está instalado o pedido, el enlace `human-markdown` y `human-markdown.cmd`,
      que hace `node "<KIT>\human-markdown\app\back\dist\cli.js" %*`. Si falta node, error con el
      mismo texto que `human-markdown/bin/human-markdown`;
    - los `.cmd` se escriben con CRLF y `@echo off`, y se rehacen si su contenido cambia;
    - una aplicación cuenta como «ya instalada» si existe su `.cmd` y nombra al kit, o su enlace
      apunta al kit.
  - **PATH, en Windows:**
    - si `%USERPROFILE%\.local\bin` no está en el `Path` de `HKCU\Environment` (con `winreg`), se
      añade al final, conservando el tipo `REG_EXPAND_SZ`;
    - se avisa del cambio con `SendMessageTimeoutW(HWND_BROADCAST, WM_SETTINGCHANGE, 0, "Environment", …)`
      por `ctypes`;
    - se dice «abre una terminal nueva»;
    - no se toca `~/.bashrc` ni `~/.zshrc`.
  - **Software Factory en Windows:** avisa de que no está soportada y no la instala. La fase 2 ya la
    quita del config.
  - **Hooks de git del kit** (`post-merge`, `pre-commit`): igual que en Linux. Git for Windows los
    lanza con su sh. Se escriben con `\n`.
  - **human-markdown en Windows:** se salta el borrado de la copia antigua (`pgrep` no existe;
    esa copia solo existía en Linux) y el aviso de herdr se mantiene.
  - **Hecho cuando:** los tests de la tarea siguiente pasan.
- [✅] **Simular Windows en `bin/test_agent_kit_install.py`.** Con `unittest.mock`:
  - `es_windows()` → `True`;
  - `winreg` falso (un dict);
  - `os.symlink` que falla, para el mensaje del Modo de desarrollador.
  
  Casos:
  - `.cmd` creados con su contenido, CRLF y ruta del kit;
  - PATH añadido una sola vez y conservando lo que había;
  - sin `.bashrc`;
  - error claro si no se pueden crear enlaces o `core.symlinks` es `false`;
  - Software Factory no instalada;
  - rutas con `\\?\` y mayúsculas distintas reconocidas como del kit.
  
  **Hecho cuando:** `python3 -m unittest bin/test_agent_kit_install.py` pasa.
- [✅] **Python y guardia de `do-plan`.**
  - **`skills/global/do-plan/guardia.sh`** (bash, LF, ejecutable):
    - elige el primer python que arranque de `python3`, `python` y `py`, con el bucle de
      `do-agent-progress/lanzar.sh`;
    - hace `exec "$py" "$(dirname "$0")/guardia.py"` pasando stdin;
    - si no hay python, escribe a stderr «do-plan: falta python, se bloquea por seguridad» y sale
      con 2.
  - **`do-plan/SKILL.md`, hook:**
    - `command: "bash \"${CLAUDE_SKILL_DIR}/guardia.sh\""`;
    - matcher `Edit|Write|NotebookEdit|Bash|PowerShell`.
  - **`guardia.py`:**
    - lee stdin como UTF-8 (`json.load(io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8"))`);
    - stderr en UTF-8;
    - en `es_plan`, normaliza las rutas a `/` (`.replace("\\", "/")`) antes de comprobar `/../`,
      `relpath`, `startswith` y el regex. Si `relpath` da `ValueError` (otra unidad), deniega;
    - deniega toda orden de la herramienta `PowerShell` con «durante /do-plan usa la herramienta Bash
      (Git Bash) para leer; no se modifica nada»;
    - acepta `NUL` igual que `/dev/null`.
  - **`planes.py`:**
    - al arrancar, `sys.stdout`/`sys.stderr` con `reconfigure(encoding="utf-8", newline="\n")` donde
      exista;
    - todas las rutas que imprime, con `/` (`.replace(os.sep, "/")`);
    - la línea 329 con `/`;
    - los JSON (`X.aplicado.json`, `.X.aplicado.json`) con `newline="\n"`;
    - `relpath` protegido ante `ValueError`.
  - **`test_planes.py`:**
    - quitar los `.split("/")` frágiles (74, 270);
    - añadir pruebas de `guardia.py` con rutas Windows simuladas (`C:\\…\\agents_plans\\…\\tareas.md`,
      con `CLAUDE_PROJECT_DIR` al estilo Windows y `os.path` parcheado con `ntpath` donde haga falta);
    - añadir pruebas de la herramienta PowerShell denegada y de `guardia.sh` sin python (con un PATH
      vacío → sale con 2).
  - **Hecho cuando:** `python3 -m unittest skills/global/do-plan/test_planes.py` pasa y, en una
    sesión, el hook sigue denegando un `Write` fuera de los planes.
- [✅] **Cambiar `python3` en los SKILL.md.**
  - En `skills/global/do-plan/SKILL.md` (líneas 45, 116, 137, 221) y
    `skills/global/do-plan-aplicar/SKILL.md` (28-32), cada orden
    `python3 "$HOME/.claude/skills/do-plan/planes.py" …` pasa a usar el python elegido con el bucle
    de `do-agent-progress/SKILL.md:30`.
  - Para no repetir el bucle en cada orden, se define una vez al principio de la sección
    («elige python así y úsalo en las órdenes de abajo») y las órdenes usan `"$py"`. Hay que tener
    en cuenta que cada llamada a Bash es un shell nuevo: el texto dice que el bucle va delante en
    la misma orden.
  - Revisar `do-agent-progress/agent-progress/README.md` y `AGENTS.md`, que siguen con
    `python3 progreso.py`: añadir «(en Windows, `python` o `py`)».
  - **Hecho cuando:** `grep -rn 'python3 "' skills/global/*/SKILL.md` no encuentra órdenes sin el
    bucle.
- [✅] **Añadir la línea de bash a los SKILL.md con órdenes bash.**
  - Texto: «Las órdenes de este skill son de bash: en Windows, lánzalas con la herramienta Bash
    (Git Bash), no con PowerShell.»
  - Va en una sección cerca del principio, en estos skills: `do-plan`, `do-plan-aplicar`,
    `do-git-commit`, `do-git-issue-close`, `do-git-issue-create`, `do-git-update`, `do-wiki-update`,
    `k-wiki` y `human-markdown`.
  - No va en `playwright-cli`, que es de terceros, ni en `do-agent-progress`, que ya da las dos
    órdenes.
  - En `human-markdown/SKILL.md` (líneas 38-46): en Windows la orden `human-markdown` la deja
    `agent-kit-install` como `human-markdown.cmd` y como enlace para Git Bash; se instala con
    `--con-human-markdown`.
  - **Hecho cuando:** los nueve SKILL.md llevan la línea.
- [✅] **human-markdown en Windows.**
  - En `human-markdown/back/src/**/ciclo-vida/start.ts`, el `spawn` lleva `windowsHide: true`.
  - En `escritura-atomica.ts`, el `rename` se reintenta ante `EPERM`, `EBUSY` o `EACCES`: hasta 10
    veces, esperando 50 ms × intento. Luego se lanza el error.
  - Un test del back para el reintento (con el `rename` simulado que falla dos veces).
  - Pasar los tests del back.
  - Recompilar con `human-markdown/bin/compilar-app` (o dejar que lo haga el hook `pre-commit` al
    commitear en la rama principal) y comprobar que `human-markdown/app/back/dist` lleva los dos
    cambios.
  - **Hecho cuando:** los tests del back pasan y `grep -rn windowsHide human-markdown/app/back/dist`
    lo encuentra.
- [✅] **Cambiar la frase de nvm** en `skills/global/do-git-issue-create/SKILL.md:211`: «con Node 24:
      si existe `nvm` (Linux), antes `nvm alias default 24`, como dice `CLAUDE.md`; si no (Windows o
      sin nvm), comprobar con `node -v` que es la 24 y, si no lo es, avisar y seguir».
  - **Hecho cuando:** la frase está cambiada.
- [✅] **Comprobar los `.ps1` con pwsh.**
  - Instalar PowerShell en esta máquina (paquete `powershell` de Microsoft o snap). Si pide sudo o
    contraseña, pedírselo al usuario y no seguir sin pwsh.
  - Para cada `.ps1` del kit (`bin/agent-kit-install.ps1`, `skills/global/do-agent-progress/lanzar.ps1`,
    `skills/global/do-agent-progress/agent-progress/bin/agent-progress.ps1`):
    - que se analiza sin errores:
      `pwsh -NoProfile -Command '$e=$null; [System.Management.Automation.Language.Parser]::ParseFile("<f>",[ref]$null,[ref]$e) | Out-Null; $e'`
      no da nada;
    - que lleva BOM (`head -c3 | od -An -tx1` da `ef bb bf`).
  - Lanzar `pwsh -NoProfile -File bin/agent-kit-install.ps1 -h` y comprobar que muestra la ayuda.
  - **Hecho cuando:** los tres se analizan bien, llevan BOM y el `-h` funciona.
- [✅] **Documentar Windows** en `AGENTS.md` y `README.md`. Una sección «Windows» con:
  - **requisitos:** Git for Windows, Modo de desarrollador, Python 3.8+ y node 20+ si se usa
    human-markdown;
  - **clonar:** `git clone -c core.symlinks=true -c core.longpaths=true https://github.com/logongas/agent-kit.git`;
  - **instalar:** `powershell -ExecutionPolicy Bypass -File <kit>\bin\agent-kit-install.ps1 --solo-global`;
  - **dónde quedan los comandos:** `%USERPROFILE%\.local\bin`, con el PATH de usuario;
  - **qué no funciona:** la Software Factory;
  - **órdenes de los skills:** son bash y van por Git Bash.
  
  Además, los dos ADR candidatos en `AGENTS.md`:
  - «En Windows se exige Git for Windows: los skills usan órdenes bash y van con la herramienta Bash»;
  - «En Windows se exigen Modo de desarrollador y `core.symlinks=true`: los enlaces son simbólicos
    como en Linux; se descartaron junctions y copias».
  
  **Hecho cuando:** las dos secciones están escritas.
- [✅] **Comprobar que todo funciona:**
  - `python3 -m unittest bin/test_agent_kit_install.py` y
    `python3 -m unittest skills/global/do-plan/test_planes.py` pasan, y también los tests del back de
    human-markdown;
  - `bash -n` de `bin/agent-kit-install.sh` y `skills/global/do-plan/guardia.sh`;
  - en Linux, `agent-kit-install.sh --solo-global` termina sin errores y `/do-plan` sigue bloqueando
    escrituras fuera de los planes, lanzando a mano el hook con un JSON de `Write`:
    `echo '{"tool_name":"Write","tool_input":{"file_path":"/tmp/x"}}' | bash skills/global/do-plan/guardia.sh; echo $?`
    da 2 o una denegación;
  - los `.ps1` pasan la tarea de pwsh;
  - al terminar, enseñar al usuario la lista de pruebas a mano de abajo.

## Pruebas a mano en un Windows real

Las hace el usuario. No son tareas con check de este plan.

1. Con Git for Windows, Python y Modo de desarrollador, `git clone -c core.symlinks=true …`. En
   `git ls-files -s | grep ^120000` los 12 enlaces son enlaces de verdad (`Get-Item … | Select Target`).
2. **Sin** el Modo de desarrollador, `agent-kit-install.ps1 --solo-global` para con el mensaje que lo
   explica.
3. Con él, `agent-kit-install.ps1 --solo-global`:
   - `%USERPROFILE%\.claude\skills` y `\agents` tienen los enlaces;
   - `%USERPROFILE%\.local\bin` tiene `agent-kit-install.cmd` y está en el PATH en una terminal nueva.
4. En una terminal nueva:
   - `agent-kit-install --con-human-markdown` en un proyecto con git: pregunta el config, el menú de
     grupos, crea los enlaces, `.git/info/exclude` y la clave `"logongas/agent-kit"`;
   - `--con-factory` avisa y no la instala.
5. `human-markdown build/start/stop --spec …` desde PowerShell y desde Git Bash. `start` no abre
   ninguna ventana de consola y la app se ve en el navegador.
6. En Claude Code:
   - `/do-plan` deniega un `Write` fuera de `agents_plans/…` y una orden PowerShell, y deja escribir
     el plan;
   - `planes.py hojas` sale bien con tildes y `✅`.
7. `/do-plan-aplicar` en un plan de prueba deja `X.aplicado.json` con LF.
8. `/do-agent-progress` sigue funcionando.
9. `git pull` en el kit lanza el `post-merge` y resincroniza los globales.
