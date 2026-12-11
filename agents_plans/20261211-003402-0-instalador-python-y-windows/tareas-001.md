---
description: El instalador pasa a bin/agent-kit-install.py con lanzadores .sh y .ps1, menú de texto, aplicaciones solo con --con-* (las ya instaladas se siguen actualizando), requisitos .instalar.py y tests.
---

# Fase 1 · Instalador en Python y aplicaciones opcionales

Al acabar, `agent-kit-install.sh` lanza el instalador en Python. En Linux hace lo mismo que el bash
de antes, salvo cuatro cambios:
- el menú es de texto;
- la Software Factory y human-markdown solo se instalan con `--con-factory` / `--con-human-markdown`;
- las aplicaciones ya instaladas se siguen actualizando;
- los requisitos son `.instalar.py`.

Todavía no guarda nada nuevo en `agents.config.json` (fase 2) ni hace nada especial en Windows
(fase 3). Pero el código usa `pathlib`/`os.path`, sin órdenes unix, para que la fase 3 solo añada
lo propio de Windows.

El comportamiento de referencia es el de `bin/agent-kit-install.sh` antes de esta fase: está
resumido en el «Contexto» de `tareas.md` y se puede leer con `git show HEAD:bin/agent-kit-install.sh`.

- [✅] **Escribir `bin/agent-kit-install.py`** (Python 3.8+, solo la biblioteca estándar), con el
      mismo comportamiento que el bash y los mismos mensajes (`info`, `aviso` a stderr). En concreto:
  - **Opciones** con `argparse`:
    - `--grupos <lista>` (vale también `--grupos=<lista>`; separada por comas o espacios; `""` quita
      todos), `--no-config`, `--solo-global`, `--con-factory`, `--con-human-markdown`, `-h`;
    - una opción desconocida da error con la ayuda;
    - la ayuda dice lo que hace cada una.
  - **Kit y modo:**
    - `KIT` = la carpeta padre de la carpeta real del script (`Path(__file__).resolve().parent.parent`);
    - `SOLO_GLOBAL` si se pide, o si el cwd es `$HOME` o está dentro del kit (avisando).
  - **Enlaces:** `enlazar` y `limpiar` con las mismas reglas.
    - Solo se tocan enlaces que apuntan dentro del kit.
    - Lo que no es un enlace, o es un enlace a otro sitio, se deja y se avisa.
    - Al comparar destinos se usan rutas resueltas.
  - **Elementos de un grupo:** las carpetas de `skills/<g>/` con `SKILL.md`, y los `agents/<g>/*.md`
    menos `AGENTS.md`.
    - Avisa si un nombre se repite en dos grupos (se queda el primero).
    - Avisa si un elemento de proyecto es también global.
  - **Requisitos:** tras enlazar bien un elemento, lanza su `<nombre>.instalar.py` con
    `sys.executable`.
    - Para un skill, el script es hermano de su carpeta; para un agente, `<agente>.instalar.py`
      junto al `.md`.
    - Cada fichero real se lanza una sola vez.
    - Si falla, avisa y sigue.
  - **Globales:** sincroniza `~/.claude/skills` y `~/.claude/agents` con `skills/global` y
    `agents/global`.
  - **Hook `post-merge` del kit:** si no existe, con el mismo contenido que ahora (llama a
    `<KIT>/bin/agent-kit-install.sh --solo-global`) y ejecutable.
  - **Su propio comando:** enlace `~/.local/bin/agent-kit-install.sh` → `<KIT>/bin/agent-kit-install.sh`
    si no está en el PATH o apunta a otro sitio. Si `~/.local/bin` no está en el PATH, el bloque
    con marcas en `~/.bashrc`/`~/.zshrc`, como ahora.
  - **Aplicaciones:**
    - Se instala una aplicación si se pide con `--con-*` o si ya está instalada, es decir, si su
      lanzador en `~/.local/bin` (`software-factory`, `human-markdown`) es un enlace que apunta al kit.
    - Software Factory: igual que ahora (`urllib` para la redirección de `releases/latest` y la
      descarga, `tarfile` para extraer `software-factory`, versión en `engine.version`, avisos de
      kvm/docker/sbx/git/root/`/run/lock`). Fuera de Linux x86_64, avisa y no hace nada.
    - human-markdown: igual que ahora (enlace, hook `pre-commit` del kit, borrar
      `~/.local/share/human-markdown/app` si no hay servidor en marcha, avisos de node ≥ 20 y herdr).
  - **Proyecto:**
    - pregunta si instalar también los de proyecto;
    - **menú de texto** de grupos (ver abajo);
    - enlazar y limpiar;
    - bloque de `.git/info/exclude`, con las mismas reglas, y `git` por `subprocess`;
    - crear `agents.config.json` con las cuatro preguntas y los mismos valores por defecto. Se
      escribe con `json.dump(…, indent=4, ensure_ascii=False)` y `\n` final, con las claves en el
      orden `repositorio`, `ramaPrincipalDesarrollo`, `wiki`, `planes`;
    - crear la wiki y los planes, leyendo el JSON con `json`.
  - **Menú de texto de grupos:**
    - lista numerada `N) [x] grupo — 3 skills, 1 agente`, con marcados los grupos enlazados ahora
      (en la fase 2 pasarán a ser los del config);
    - se pide «Números de los grupos que quieres (separados por espacios; Intro deja los marcados;
      - para ninguno)»;
    - un número que no existe vuelve a preguntar;
    - las preguntas leen de la terminal con `input()`, y Ctrl+C / EOF cancela con «Cancelado.»;
    - sin terminal (`not sys.stdin.isatty()`), mantiene lo enlazado.
  - **Al principio**, si `sys.version_info < (3, 8)`, para con un error claro.
  - **Hecho cuando:** en un proyecto de prueba con git (`/tmp/...`), con `HOME` apuntando a una
    carpeta temporal, `bin/agent-kit-install.py --grupos java` deja los mismos enlaces, el mismo
    bloque de exclude y la misma wiki/planes que el bash antiguo (`git show HEAD:bin/agent-kit-install.sh`
    lanzado igual, comparando con `find -ls` y `diff`).
- [✅] **Convertir `bin/agent-kit-install.sh` en un lanzador.**
  - Busca el primer python que arranque de `python3`, `python` y `py`, con el mismo bucle que
    `skills/global/do-agent-progress/lanzar.sh`.
  - Hace `exec "$py" "<carpeta real del script>/agent-kit-install.py" "$@"`. La carpeta real se saca
    con `readlink -f`, porque el `.sh` se lanza desde un enlace en `~/.local/bin` o `~/bin`.
  - Sin python, error: «Falta python 3.8 o posterior (se ha probado python3, python y py)».
  - **Hecho cuando:** `agent-kit-install.sh -h` muestra la ayuda de Python, también lanzado desde un
    enlace.
- [✅] **Crear `bin/agent-kit-install.ps1`** con BOM UTF-8 (como `skills/global/do-agent-progress/lanzar.ps1`).
  - Busca python como ese lanzador: `python3`, `python`, `py`; prueba con `-c "pass"` y
    `$LASTEXITCODE`.
  - Lanza `agent-kit-install.py` de su carpeta (`$PSScriptRoot`, o el `.Target` si es un enlace) con
    `@args`, y sale con el código de python.
  - Sin python, error con el mismo texto.
  - **Hecho cuando:** está escrito y revisado. Se comprueba con pwsh en la fase 3.
- [✅] **Pasar los requisitos a Python.**
  - `skills/global/playwright-cli.instalar.py`:
    - sale si `shutil.which("playwright-cli")`;
    - sin npm (`shutil.which("npm")`), avisa a stderr y sale con 1;
    - si no, `npm install -g @playwright/cli@latest`, lanzando el npm que encuentre `shutil.which`
      (en Windows es `npm.cmd`).
  - `agents/global/playwright-test.instalar.py`:
    - sale si `~/.claude.json` tiene `mcpServers["playwright-test"]` (leído con `json`, sin jq);
    - si no hay `claude`, avisa y sale con 1;
    - si no, `claude mcp add -s user playwright-test -- npx playwright run-test-mcp-server` con
      `cwd=HOME`.
  - Rehacer con `git mv`/`ln -s` los tres enlaces `playwright-test-{generator,healer,planner}.instalar.py`
    → `playwright-test.instalar.py`, y borrar los `.instalar.sh`.
  - Actualizar `agents/global/AGENTS.md` si nombra los `.instalar.sh`.
  - **Hecho cuando:** `python3 skills/global/playwright-cli.instalar.py` y
    `python3 agents/global/playwright-test.instalar.py` salen con 0 en esta máquina (ya instalados),
    y `git ls-files -s agents/global` muestra los tres como enlaces (modo 120000).
- [✅] **Escribir `bin/test_agent_kit_install.py`** (unittest, al estilo de
      `skills/global/do-plan/test_planes.py`).
  - Lanza el instalador con `sys.executable` y `subprocess`, con `HOME`, proyecto y `XDG_DATA_HOME`
    temporales. Las partes que van a la red se sustituyen importando el módulo y parcheando la
    descarga.
  - Casos:
    - globales enlazados y limpiados;
    - `--grupos java,angular`, `--grupos ""` y grupo inexistente (error);
    - enlace ajeno o carpeta real en el destino (se deja y se avisa);
    - bloque de `.git/info/exclude`;
    - `agents.config.json` y carpetas de wiki y planes;
    - `--solo-global`;
    - sin `--con-*` no se instalan las aplicaciones;
    - con `--con-human-markdown` sí;
    - con el lanzador ya enlazado al kit se actualiza sin `--con-*`;
    - requisitos lanzados una sola vez;
    - menú de texto (con stdin simulado: Intro, números, `-`, número malo).
  - **Hecho cuando:** `python3 -m unittest bin/test_agent_kit_install.py` pasa.
- [✅] **Actualizar la documentación del kit:**
  - `AGENTS.md`: «Estructura» (`bin/` con `.py`, `.sh` y `.ps1`), «Requisitos» (`<nombre>.instalar.py`),
    «Software Factory» y «human-markdown» (`--con-factory` / `--con-human-markdown` en vez de
    `--sin-*`, y que una vez instaladas se siguen actualizando) y «Uso»;
  - el ADR candidato en `AGENTS.md`: «El instalador es Python 3.8+ sin dependencias, lanzado por un
    `.sh` y un `.ps1`, para tener un solo código en Linux y Windows; se descartó un `.ps1` gemelo y
    adaptar el bash a Git Bash»;
  - `README.md` (líneas 14-56) con las opciones nuevas.
  - **Hecho cuando:** `grep -rn "sin-factory\|sin-human-markdown\|instalar\.sh" AGENTS.md README.md agents skills/*/AGENTS.md`
    no encuentra nada.
- [✅] **Comprobar que todo funciona:**
  - `python3 -m unittest bin/test_agent_kit_install.py` y
    `python3 -m unittest skills/global/do-plan/test_planes.py` pasan;
  - `bash -n bin/agent-kit-install.sh`;
  - en esta máquina, `bin/agent-kit-install.sh --solo-global` termina sin errores y deja
    `~/.claude/skills`, `~/.claude/agents` y `~/.local/bin` como estaban (con human-markdown y la
    Software Factory actualizados porque ya están instalados);
  - en un proyecto temporal con git, `agent-kit-install.sh --grupos nestjs --no-config` enlaza el
    grupo.
