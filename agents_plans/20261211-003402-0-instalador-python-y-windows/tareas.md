---
description: El instalador pasa a Python con Software Factory y human-markdown solo con --con-*, guarda los grupos y aplicaciones del proyecto en agents.config.json y todo el kit (menos la Software Factory) funciona en Windows.
---

# Instalador en Python, configuración del proyecto y Windows

Tres fases sobre `bin/agent-kit-install.sh` y el resto del kit. Al acabar:
- el instalador es Python y solo instala la Software Factory y human-markdown si se piden;
- el proyecto recuerda en `agents.config.json` qué grupos y aplicaciones lleva;
- el kit funciona en Windows, salvo la Software Factory.

## Intención

Hay tres problemas distintos:

1. **Aplicaciones que no se piden.** Hoy el instalador instala siempre la Software Factory (baja su
   Engine) y human-markdown, salvo con `--sin-factory` / `--sin-human-markdown`. La mayoría de las
   veces no hacen falta. Tienen que instalarse solo cuando se pidan.
2. **El proyecto no recuerda lo que lleva.** Los enlaces de los grupos (`.claude/skills/<skill>`,
   `.claude/agents/<agente>.md`) no se suben a git: van en `.git/info/exclude`, y eso está bien,
   porque apuntan a rutas de cada máquina. Pero al clonar el proyecto en otra máquina, nada dice qué
   grupos (java, angular, nestjs...) ni qué aplicaciones usaba. Hay que guardarlo en
   `agents.config.json`, que sí se commitea, para que el instalador lo vuelva a proponer.
3. **Windows.** Hoy el kit solo funciona en Linux:
   - el instalador es bash con `ln -s`, `whiptail`, `readlink -f`...;
   - los skills llaman a `python3`;
   - el hook de `/do-plan` falla sin avisar, y entonces deja de proteger el modo solo lectura;
   - git convierte los `.sh` a CRLF al clonar.
   
   Tiene que funcionar todo en Windows menos la Software Factory. `do-agent-progress` ya funciona en
   Windows (`skills/global/do-agent-progress/lanzar.ps1`) y sirve de guía: busca python, usa BOM en
   los `.ps1`, abre la terminal con `wt -w new`...

Como el instalador se reescribe en Python para que valga en los dos sistemas, la reescritura va en
la primera fase. Así las otras dos se hacen ya sobre el código nuevo.

No hay Windows para probar. Por eso cada parte se prueba en Linux, simulando Windows donde se
pueda, y al final queda una lista de pruebas a mano para hacer en un Windows real.

## Contexto

### Instalador actual (`bin/agent-kit-install.sh`, 534 líneas, sin commitear en parte)

**Opciones** (líneas 323-335): `--grupos <lista>` / `--grupos=<lista>`, `--no-config`, `--solo-global`,
`--sin-factory`, `--sin-human-markdown`, `-h`. `SOLO_GLOBAL` se activa solo si el cwd es `$HOME` o
está dentro del kit (339-344).

**Enlaces** (103-135):
- `enlazar` crea el enlace o lo rehace si apunta a otro sitio del kit.
- Si en el destino hay algo que no es un enlace al kit, avisa y no lo toca.
- `limpiar` quita los enlaces al kit que ya no se quieren.

**Requisitos** (142-150): lanza `<nombre>.instalar.sh` con bash, una sola vez por fichero real
(controlado con `REQUISITOS_LANZADOS`). Si falla, avisa y sigue.
- Skills: el script es hermano de la carpeta del skill (`skills/global/playwright-cli.instalar.sh`).
- Agentes: va junto al `.md`.

**Globales** (346-349): enlaza `skills/global/*` (carpetas con `SKILL.md`) en `~/.claude/skills` y
`agents/global/*.md` (menos `AGENTS.md`) en `~/.claude/agents`.

**Hook `post-merge` del kit** (351-357): solo si no existe. Contenido:
`#!/bin/sh\nexec "<KIT>/bin/agent-kit-install.sh" --solo-global`.

**Su propio comando** (359-381):
- Enlaza `~/.local/bin/agent-kit-install.sh` → `<KIT>/bin/agent-kit-install.sh`.
- Si `~/.local/bin` no está en el PATH, añade a `~/.bashrc` y `~/.zshrc` (los que existan) un bloque
  entre `# >>> agent-kit (lo gestiona agent-kit-install.sh, no editar) >>>` y `# <<< agent-kit <<<`
  con `export PATH="$HOME/.local/bin:$PATH"`.

**Software Factory** (196-263):
- Solo en Linux x86_64.
- La última versión sale de la redirección de `https://github.com/logongas/agent-kit/releases/latest`.
- Baja `software-factory_linux_amd64.tar.gz` y extrae `software-factory` a
  `${XDG_DATA_HOME:-~/.local/share}/software-factory/engine`, con la versión en `engine.version`.
  Solo lo baja si cambia la versión; sin red, sigue con la que hay.
- Enlaza `~/.local/bin/software-factory` → `<KIT>/software-factory/bin/software-factory`.
- Avisa (sin parar) si falta `/dev/kvm`, docker, sbx, git ≥ 2.38, el login de sbx, si se lanza como
  root o si `/run/lock` no es escribible.

**human-markdown** (265-319):
- Enlaza `~/.local/bin/human-markdown` → `<KIT>/human-markdown/bin/human-markdown`.
- Pone el hook `pre-commit` del kit si no existe:
  `#!/bin/sh\nscript="$(git rev-parse --show-toplevel)/human-markdown/bin/pre-commit"\n[ ! -x "$script" ] || exec "$script"`.
  Si ya existe y no lo nombra, avisa.
- Borra la copia antigua `~/.local/share/human-markdown/app`, salvo si hay un servidor en marcha.
- Avisa si falta node ≥ 20 o herdr.

**Proyecto** (386-509):
- Sin `--grupos` y con terminal, pregunta «¿Instalar también los skills y agentes de proyecto…?».
- Detecta los grupos ya enlazados y los propone marcados: menú whiptail, o una pregunta sí/no por
  grupo si no hay whiptail. Sin terminal mantiene los enlazados.
- Enlaza y limpia.
- Reescribe en `.git/info/exclude` el bloque entre las marcas con los enlaces al kit. Conserva los de
  otros worktrees y avisa si alguno está commiteado.
- Si no hay `agents.config.json`, `--no-config` no está y hay terminal, pregunta `repositorio`
  (por defecto github si la URL de origin lo dice, si no gitlab), `ramaPrincipalDesarrollo` (develop),
  `wiki` (agents_wiki) y `planes` (agents_plans), y lo escribe con `printf`.
- Si hay `agents.config.json`:
  - crea `<wiki>/index.md` con `# Wiki de <proyecto>` y un comentario si no existe;
  - crea `<planes>/.gitkeep` si no existe la carpeta.

### Quién lee `agents.config.json`

Son todas claves de la raíz:
- `skills/global/do-plan/planes.py:142-169` (`config()`, `json.load`).
- `guardia.py:45`.
- `human-markdown/bin/pre-commit:9` y `software-factory/bin/software-factory:40,98-100`, con `sed`
  línea a línea. Por eso las claves de la raíz tienen que seguir siendo `"clave": "valor"` en una
  sola línea.
- Los SKILL.md de `do-git-*`, `do-plan*`, `do-wiki-update` y `k-wiki`.

### Requisitos `.instalar.sh` actuales

- `skills/global/playwright-cli.instalar.sh`: si no hay `playwright-cli`, hace
  `npm install -g @playwright/cli@latest`. Sin npm, falla.
- `agents/global/playwright-test.instalar.sh`: si `~/.claude.json` no tiene
  `mcpServers["playwright-test"]`, hace
  `claude mcp add -s user playwright-test -- npx playwright run-test-mcp-server` desde `$HOME`.
  Usa `jq`, o `claude mcp get` si no hay jq.
- `agents/global/playwright-test-{generator,healer,planner}.instalar.sh` son enlaces simbólicos en git
  a `playwright-test.instalar.sh`.

### Claude Code en Windows (documentación oficial)

- **Shell por defecto:** Claude Code usa PowerShell como herramienta principal. La herramienta Bash
  usa Git Bash si está instalado, y `CLAUDE_CODE_GIT_BASH_PATH` dice dónde está.
- **Hooks `command`:** se lanzan con Git Bash si existe y con PowerShell si no. Tienen un campo
  `shell`.
- **`${CLAUDE_SKILL_DIR}`:** vale en el comando de un hook del frontmatter de un skill. Por ejemplo,
  `command: "${CLAUDE_SKILL_DIR}/scripts/check.sh"` (https://code.claude.com/docs/en/skills.md).
- **Si un hook PreToolUse sale con un código distinto de 0 y 2** (por ejemplo 127, porque no existe
  `python3`), la herramienta se deja pasar. Para bloquear hay que salir con 2
  (https://code.claude.com/docs/en/hooks.md).
- **Carpeta de usuario:** `~/.claude` es `%USERPROFILE%\.claude`.
- **Enlaces:** los skills enlazados con enlaces simbólicos están soportados. Las junctions y los
  agentes enlazados no están documentados.

### Lo que rompe en Windows (fuera del instalador)

**`skills/global/do-plan/SKILL.md:6-11`.** El hook es `python3 "$HOME/.claude/skills/do-plan/guardia.py"`
con matcher `Edit|Write|NotebookEdit|Bash`. Las órdenes `python3 … planes.py` están en las líneas
45, 116, 137 y 221. Problemas:
- Sin `python3`, el hook falla y `/do-plan` deja de ser solo lectura sin avisar.
- La herramienta PowerShell no está en el matcher.

**`guardia.py`:**
- `json.load(sys.stdin)` usa la codificación local.
- `es_plan` (48-54) solo entiende `/` (`"/../"`, `relpath`, `startswith(PLANES + "/")`, regex
  `PLAN`), así que en Windows denegaría todo.
- La excepción `/dev/null` (94) no cubre `NUL`.

**`planes.py`:**
- `print` sale en la codificación local y con `\r\n`.
- `relpath` (253, 296) devuelve `\`.
- La línea 329 mezcla separadores.
- `open(..., "w")` (360) escribe `\r\n` en `X.aplicado.json`.
- La ayuda `sys.exit(__doc__)` lleva caracteres fuera de cp1252.

**`test_planes.py`:** las líneas 74 y 270 hacen `.split("/")` sobre la salida.

**`do-plan-aplicar/SKILL.md:28-32`:** cinco órdenes `python3 … planes.py`.

**El patrón que ya se usa (`do-agent-progress/SKILL.md:30`):**
`py="$(for p in python3 python py; do "$p" -c '' >/dev/null 2>&1 && { echo "$p"; break; }; done)"`.

**`do-git-issue-create/SKILL.md:211`:** «con Node 24 (antes, `nvm alias default 24`, como dice
`CLAUDE.md`)».

**human-markdown:**
- `bin/human-markdown` es bash (`node <app>/back/dist/cli.js "$@"`).
- `back/src/.../ciclo-vida/start.ts:174-179` hace `spawn(process.execPath, …, { detached: true, … })`
  sin `windowsHide`.
- `escritura-atomica.ts:17` hace `rename(temporal, ruta)`, que en Windows puede dar `EPERM`/`EBUSY`.
- herdr se llama como `execFile('herdr', …)`. agent-progress también usa herdr en Windows.

**Fin de línea:** el `.gitattributes` de la raíz solo tiene
`human-markdown/app/** -text -diff linguist-generated`. Git for Windows (`core.autocrlf=true`)
convertiría los `.sh` y `bin/*` a CRLF, y bash fallaría con `bash\r`.

**Enlaces simbólicos en git (12):**
- los tres `playwright-test-*.instalar.sh`;
- `skills/global/human-markdown/references/ejemplo-spec.md` → `../../../../human-markdown/back/test/fixtures/banco-cuentas/spec.md`;
- 8 en `human-markdown/.claude/skills/*`.

Con `core.symlinks=false` se vuelven ficheros de texto.

**Rutas largas:** hay 5456 ficheros en `human-markdown/app/back/node_modules`, así que puede hacer
falta `core.longpaths`.

### Guía de Windows: `do-agent-progress`

- `lanzar.ps1` y `agent-progress/bin/agent-progress.ps1` van con BOM UTF-8. Es obligatorio para
  que Windows PowerShell 5.1 lea las tildes.
- Buscan python probando `python3`, `python` y `py` con `& $p -c "pass"` y `$LASTEXITCODE`. En
  PowerShell 5.1 no se puede pasar `""`.
- Resuelven su carpeta con `$PSScriptRoot` y el `.Target` del enlace.
- Envuelven en comillas las rutas con `\`.

### Documentación que habla del instalador

- `AGENTS.md`: secciones «Estructura», «Instalación», «Uso» y «agents.config.json».
- `README.md`: líneas 14-56.
- `agents_wiki/index.md:5`.
- `agents_wiki/human-markdown/comun/arquitectura.md:81,100`, que nombra `--sin-human-markdown`.
- `skills/{angular,java,nestjs}/AGENTS.md`: citan `agent-kit-install.sh --grupos …`, que sigue valiendo.

## Fases

1. [Fase 1 · Instalador en Python y aplicaciones opcionales](tareas-001.md)
   - El instalador es `bin/agent-kit-install.py`, lanzado por `agent-kit-install.sh` y
     `agent-kit-install.ps1`.
   - En Linux hace lo mismo que hoy, con estos cambios:
     - menú de texto;
     - `--con-factory` / `--con-human-markdown`;
     - las aplicaciones ya instaladas se siguen actualizando;
     - requisitos `.instalar.py`.
   - Lleva tests.
2. [Fase 2 · Grupos y aplicaciones en agents.config.json](tareas-002.md)
   - La clave `"logongas/agent-kit"` con `grupos` y `aplicaciones`.
   - Se proponen al relanzar y se instalan sin preguntar si no hay terminal.
3. [Fase 3 · Windows](tareas-003.md)
   - Instalador, comandos y PATH en Windows.
   - `.gitattributes`.
   - Python y guardia de los skills (`do-plan`, `do-plan-aplicar`), y la línea de bash en los SKILL.md.
   - human-markdown en Windows y la frase de nvm.
   - Pruebas con pwsh y una lista de pruebas a mano.

## Decisiones

**Instalador**
- **El instalador se reescribe en Python** (3.8 o posterior), con un solo código para Linux y
  Windows.
  - Lo lanzan `bin/agent-kit-install.sh` y `bin/agent-kit-install.ps1`, que buscan python como
    `do-agent-progress` (`python3`, `python`, `py`).
  - El `.sh` conserva su nombre para que sigan valiendo los enlaces de `~/bin`, el hook `post-merge`
    y la documentación.
  - **Candidata a ADR**, en `AGENTS.md` (el kit no tiene página de ADR propia): por qué Python y no
    bash ni un `.ps1` gemelo.
- **Orden de las fases:** Python con aplicaciones opcionales, luego config, luego Windows. Así no
  se hacen las fases 1 y 2 en bash para tirarlas después.

**Aplicaciones**
- **La Software Factory y human-markdown solo se instalan con `--con-factory` /
  `--con-human-markdown`.** Desaparecen `--sin-factory` y `--sin-human-markdown`. No se preguntan
  nunca en el menú.
- **Una aplicación ya instalada se sigue actualizando sin `--con-*`.** Está instalada si su lanzador
  en `~/.local/bin` apunta al kit. Así el hook `post-merge` (`--solo-global`) sigue bajando el Engine
  nuevo.

**Menú**
- **El menú de grupos es texto, igual en todos los sistemas:** una lista numerada con los marcados,
  y se escriben los números (Intro = dejar como está). Sin whiptail.

**Requisitos**
- **Los requisitos pasan a `<nombre>.instalar.py`** y se lanzan con el mismo python del instalador.
  Los tres `playwright-test-*.instalar.py` son enlaces al de `playwright-test`, como ahora.

**agents.config.json**
- **Grupos y aplicaciones van en la clave `"logongas/agent-kit"`:**
  `{"grupos": [...], "aplicaciones": [...]}`. Los nombres son el de la carpeta del grupo y
  `software-factory` / `human-markdown`. Las claves de la raíz no cambian.
- **Al relanzar en un proyecto, se proponen marcados los grupos del config.**
  - Al aceptar, se guarda lo elegido.
  - Sin terminal y sin `--grupos`, se instala exactamente lo del config.
  - Los enlaces ya hechos no cuentan: un proyecto sin la clave sale todo desmarcado.
- **`--con-*` añade la aplicación al config; para quitarla se edita el JSON a mano.** Las del config
  se instalan siempre que se lance en el proyecto.
- **La Software Factory en una máquina que no la admite** (Windows, Linux que no es x86_64): se
  avisa, no se instala y se quita del config.
- **El JSON se reescribe con el módulo json** solo si algo cambia, con el mismo orden de claves,
  4 espacios y `ensure_ascii=False`. Las claves nuevas van al final. Si el JSON no es válido, no se
  toca: se avisa y se para.

**Windows**
- **Se exige Git for Windows** (Git Bash). Las órdenes bash de los SKILL.md, los hooks y los hooks
  de git del kit funcionan con él. Cada SKILL.md con órdenes bash dice que en Windows van con la
  herramienta Bash. **Candidata a ADR** en `AGENTS.md`.
- **Se exigen el Modo de desarrollador y `core.symlinks=true`.** Los enlaces son simbólicos de
  verdad, como en Linux, también los del repo. El instalador lo comprueba y, si no se cumple, explica
  cómo activarlo y para. **Candidata a ADR** en `AGENTS.md`.
- **Comandos en Windows:**
  - en `%USERPROFILE%\.local\bin` van `agent-kit-install.cmd` y `human-markdown.cmd`, más los enlaces
    sin extensión para Git Bash (`agent-kit-install.sh`, `human-markdown`);
  - esa carpeta se añade al PATH del usuario (registro `HKCU\Environment`);
  - no se toca `~/.bashrc`.
- **`.gitattributes` de la raíz con `* text=auto eol=lf`.** Se conserva la regla `-text` de
  `human-markdown/app/**`.
- **Python en los skills:**
  - las órdenes de los SKILL.md usan el bucle `python3`/`python`/`py`;
  - el hook de `do-plan` pasa a `bash "${CLAUDE_SKILL_DIR}/guardia.sh"`, que elige python y, si no
    hay, sale con 2 (bloquea);
  - `planes.py` y `guardia.py` aceptan rutas con `\` y escriben en UTF-8 con `\n`.
- **Durante `/do-plan` se deniega toda orden de PowerShell** («usa la herramienta Bash»). No se
  mantiene una lista de cmdlets que escriben.
- **human-markdown en Windows:** `windowsHide: true` en el arranque, reintento del `rename` ante
  `EPERM`/`EBUSY` y recompilar `app/`.
- **`do-git-issue-create`:** nvm si lo hay; si no, solo se comprueba que `node -v` es la 24.

**Pruebas**
- **Tests unittest en Linux** (`bin/test_agent_kit_install.py`), con las ramas de Windows simuladas
  con mocks.
- **Se instala pwsh en esta máquina** para comprobar que los `.ps1` se analizan y arrancan.
- **Lista de pruebas a mano** para un Windows real.

**Nombres de ficheros:** `bin/agent-kit-install.py`, `bin/agent-kit-install.ps1`,
`bin/test_agent_kit_install.py` y `skills/global/do-plan/guardia.sh`.

## Documentación

**Fase 1**
- `agents_wiki/index.md`: el instalador es `bin/agent-kit-install.py`, con sus lanzadores `.sh` y
  `.ps1`.
- `agents_wiki/human-markdown/comun/arquitectura.md` (líneas 81 y 100): human-markdown se instala con
  `--con-human-markdown`, no «salvo con `--sin-human-markdown`», y se sigue actualizando una vez
  instalado.

**Fase 2**
- `agents_wiki/human-markdown/comun/arquitectura.md`: un proyecto que la usa la lleva en
  `"logongas/agent-kit".aplicaciones` de su `agents.config.json`.

**Fase 3**
- `agents_wiki/human-markdown/comun/arquitectura.md`: en Windows el comando es
  `human-markdown.cmd` en `%USERPROFILE%\.local\bin`.
- `agents_wiki/human-markdown/back/cli.md`, si habla del arranque en segundo plano o de la escritura
  atómica: `windowsHide` y el reintento del `rename`.

`AGENTS.md` y `README.md` del kit no son la wiki. Los actualizan las tareas de cada fase. Las ADR
candidatas van en `AGENTS.md` dentro de esas tareas.

## Dudas pendientes

- **Proyecto sin `agents.config.json`, sin terminal y sin `--grupos`** (por ejemplo, el hook o un
  script). Las tareas dicen que **no se toca** lo enlazado del proyecto y se avisa. Seguir «solo
  cuenta el config» al pie de la letra quitaría todos los enlaces. Confirmarlo al aplicar la fase 2.

## Descartado

- **Hacer las fases 1 y 2 en bash y reescribir luego en Python:** sería trabajo perdido.
- **Un `agent-kit-install.ps1` gemelo de unas 500 líneas:** habría dos instaladores que mantener
  iguales.
- **El mismo `.sh` adaptado a Git Bash:** se prefirió Python, con un solo código y sin depender de
  coreutils.
- **Preguntar la Software Factory y human-markdown en el menú:** solo con `--con-*`.
- **Que `--sin-*` quite aplicaciones del config:** se quitan editando el JSON.
- **Proponer marcados los grupos enlazados si el config no tiene la clave:** solo cuenta el config.
- **whiptail:** sobra con el menú de texto, que es el mismo en todos los sistemas.
- **Junctions para los skills y copia de los agentes en Windows:** se exige el Modo de desarrollador.
- **Solo Git Bash en Windows, sin `.cmd` ni PATH de usuario:** desde PowerShell no habría comando.
- **Exigir un alias `python3` en Windows:** se usa el bucle `python3`/`python`/`py`.
- **Que todas las órdenes de los SKILL.md valgan en PowerShell:** se exige Git Bash.
- **Mantener los `.instalar.sh` en bash:** pasan a `.instalar.py`.
- **Una lista de cmdlets de PowerShell que escriben, en la guardia:** se deniega toda orden
  PowerShell.
- **Tocar solo el texto de la clave `"logongas/agent-kit"` en el JSON:** es frágil.
- **Dejar fuera del config la Software Factory que no se puede instalar en esa máquina:** se quita.

## Fuera de alcance

- La Software Factory en Windows: su lanzador, su Engine y sus comprobaciones.
- `skills/global/playwright-cli/` y sus `references/`: son copias de Playwright que no se editan.
- La copia de `k-wiki` en `software-factory/brain/java-angular/skills/`.
- Desinstalar una aplicación de la máquina.
- Los scripts de desarrollo de human-markdown (`bin/compilar-app`, `bin/pre-commit`) en Windows: se
  desarrolla en Linux.
