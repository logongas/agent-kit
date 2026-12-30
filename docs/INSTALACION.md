# Instalación del kit

Cómo instalar agent-kit en tu máquina y en tus proyectos. Para saber cómo se usan los skills, mira el [README](../README.md).

agent-kit son skills y herramientas para los agentes de IA ([Claude Code](https://claude.com/claude-code) y [OpenCode](https://opencode.ai)).

Los skills y los agentes se organizan en grupos (`global`, `java`, `angular`, `nestjs`…) y se **enlazan** con enlaces simbólicos en los proyectos: si editas un skill en el kit, se ve al momento en todos los proyectos que lo usan. OpenCode lee `~/.claude/skills` y `.claude/skills`, así que no hay que configurar nada para los skills.

## Instalación (una vez por máquina)

Descarga el kit y ejecuta el instalador:

```bash
git clone https://github.com/logongas/agent-kit.git
cd agent-kit
./agent-kit-install.sh
```

`agent-kit-install.sh` solo busca un python 3.8 o posterior (`python3`, `python` o `py`) y lanza `lib/agent-kit-install.py` con los mismos argumentos; en Windows lo hace `agent-kit-install.cmd`.

La primera vez que se ejecuta, el instalador:

- Enlaza los skills globales en `~/.claude/skills` y los agentes globales en `~/.claude/agents`, e instala lo que necesiten en el ordenador (por ejemplo `playwright-cli`). Si una versión anterior del kit dejó el servidor MCP `playwright-test` en `~/.claude.json` (y los enlaces de los agentes `playwright-test-*`), lo quita, porque el kit ya solo lleva el skill `playwright-cli`.
- Se añade a sí mismo al `PATH` (enlace en `~/.local/bin`), así que a partir de ahí lo puedes lanzar desde cualquier carpeta con `agent-kit-install.sh`. Si hace falta, abre una terminal nueva.
- Deja siempre el comando `agent-progress.sh` (enlace en `~/.local/bin` a `agent-progress/agent-progress.sh`; en Windows, además `agent-progress.cmd`; si había un enlace `~/.local/bin/agent-progress` al kit, lo quita; lo usa el skill `do-agent-progress` y se puede lanzar a mano, ver [agent-progress/README.md](../agent-progress/README.md)), también con `--solo-global` y sin ninguna opción. Para que tenga Rich crea el venv `${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv` (con `pip install -r agent-progress/lib/requirements.txt`), pero solo si falta o su python no importa Rich: si ya está bien no hace nada ni necesita red. Si falla (sin red, o en Debian y Ubuntu falta `python3-venv`: `sudo apt install python3-venv`), avisa y sigue; el comando no instala nada, así que hay que arreglarlo y volver a lanzar el instalador. Rich no se actualiza solo: para ponerlo al día, borra ese venv y lanza el instalador.
- Deja siempre las órdenes `github-issue.sh` y `github-kanban.sh` (enlaces en `~/.local/bin` a las de `github/`; en Windows, solo los enlaces para Git Bash, sin `.cmd`), para trabajar con los issues y los kanban de GitHub (ver [github/README.md](../github/README.md)), también con `--solo-global` y sin ninguna opción. Necesitan `gh`: si no está en el `PATH`, avisa y las enlaza igual.
- Deja siempre las órdenes `git-manager.sh`, para el git de las ramas de issue, y `git-clone.sh`, para clonar un repositorio con una carpeta por rama (enlaces en `~/.local/bin` a las de `git-manager/`; en Windows, solo los enlaces para Git Bash, sin `.cmd`) (ver [git-manager/README.md](../git-manager/README.md)), también con `--solo-global` y sin ninguna opción. Necesitan bash 4 y git 2.38 o posterior.
- Deja siempre `just` 1.59.0, que usa el skill global `k-just` para lanzar las recetas del `justfile` del proyecto, también con `--solo-global` y desde el hook `post-merge`, sin `--con-*` ni entrada en `agents.config.json`. Si ya hay un `just` que responde (el de `~/.local/bin` o el del `PATH`, de cualquier versión), no hace nada. En Linux lo compila con `cargo install just --version 1.59.0 --locked --root ~/.local` (unos 2 minutos), que lo deja en `~/.local/bin`; si no hay `cargo`, antes lo instala con `sudo apt-get install cargo` (sin terminal, con `sudo -n`), y si su versión es anterior a Rust 1.89 avisa y no instala `just`. En Windows baja `just-1.59.0-x86_64-pc-windows-msvc.zip` de las releases de GitHub y deja `just.exe` en `%USERPROFILE%\.local\bin`. En otro sistema, o si falla, avisa y sigue.
- Solo si se lo pides, instala [human-markdown](HUMAN-MARKDOWN.md) (`--con-human-markdown`, comando `human-markdown.sh`, en Windows además `human-markdown.cmd`, que usa el skill global `k-human-markdown`; más detalle en [human-markdown/README.md](../human-markdown/README.md)). Una vez instalado se sigue actualizando solo cada vez que lanzas el instalador (también con `--solo-global` y desde el hook `post-merge`), sin necesidad de volver a pasar `--con-human-markdown`.
- Solo si se lo pides, `--con-agent-sandbox` instala [agent-sandbox](AGENT-SANDBOX.md) (comando `agent-sandbox.sh`, que ejecuta un agente en una VM de sbx; solo Linux x86_64); solo se instala al pedirlo o si ya está instalado. Hay que lanzar después `agent-sandbox.sh setup`. Una vez instalado se sigue actualizando solo, igual que las otras (también con `--solo-global` y desde el hook `post-merge`), pero es de la máquina: no se guarda en el `agents.config.json`.
- Solo si se lo pides, `--con-agent-cloud` instala [agent-cloud](AGENT-CLOUD.md) (comando `agent-cloud.sh`, en Windows solo para Git Bash, sin `.cmd`), que pone a un agente a trabajar en GitHub Actions en la rama de un issue. En un proyecto de GitHub, además, copia en él los ficheros que le falten (sin pisar ninguno) y crea la etiqueta `agent-cloud`; en uno de GitLab avisa, no instala y lo quita del config. Una vez instalado, el comando se sigue actualizando solo (también con `--solo-global` y desde el hook `post-merge`).
- Instala un hook `post-merge` en el kit: después de cada `git pull` se resincronizan los skills globales solos.

En los proyectos no hace falta volver a lanzar nada cuando editas un skill. Solo tienes que volver a lanzar el instalador en un proyecto cuando se añade o se borra un skill o agente de alguno de sus grupos.

## Windows

Todo el kit funciona en Windows menos agent-sandbox (con `--con-agent-sandbox` se avisa y no se instala).

- **Requisitos:**
  - Git for Windows (da Git Bash).
  - Modo de desarrollador (Configuración → Sistema → Para programadores), para crear enlaces simbólicos.
  - Python 3.8 o posterior.
  - node 20 o posterior, solo si usas human-markdown.
- **Clonar**, con enlaces simbólicos y rutas largas (`human-markdown/lib/app` lleva miles de ficheros en `node_modules`):

  ```powershell
  git clone -c core.symlinks=true -c core.longpaths=true https://github.com/logongas/agent-kit.git
  ```

- **Instalar** (una vez por máquina):

  ```powershell
  <kit>\agent-kit-install.cmd --solo-global
  ```

  Antes de hacer nada, el instalador comprueba que se pueden crear enlaces simbólicos y que el kit tiene `core.symlinks=true` (y que sus enlaces son enlaces); si no, te explica cómo arreglarlo y para. Solo avisa si falta `core.longpaths`.
- **Comandos:** quedan en `%USERPROFILE%\.local\bin`: `agent-kit-install.cmd`, `agent-progress.cmd` y `human-markdown.cmd` (este solo si instalas human-markdown), para PowerShell y cmd, `just.exe`, más los enlaces `agent-kit-install.sh`, `agent-progress.sh`, `agent-cloud.sh` (este solo si instalas agent-cloud), `git-clone.sh`, `git-manager.sh`, `github-issue.sh`, `github-kanban.sh` y `human-markdown.sh` para Git Bash (las órdenes de github, `git-clone.sh`, `git-manager.sh` y `agent-cloud.sh` son de bash y no tienen `.cmd`). El venv de agent-progress queda en `%USERPROFILE%\.local\share\agent-progress\venv` y el `.cmd` usa su python. Esa carpeta se añade al `Path` del usuario (`HKCU\Environment`), así que abre una terminal nueva. No se toca `~/.bashrc`.
- **Skills:** sus órdenes son de bash y van con la herramienta Bash de Claude Code (Git Bash), no con PowerShell. Cada skill con órdenes bash lo dice al principio. Los hooks de git del kit (`post-merge`, `pre-commit`) los lanza Git for Windows con su `sh`.
- **Python:** las órdenes de los skills buscan `python3`, `python` o `py`. `.gitattributes` fuerza LF en todo el repositorio (menos `human-markdown/lib/app`) para que los scripts de bash no lleguen con CRLF; los `.cmd` van con CRLF, porque con LF `cmd.exe` falla al saltar a las etiquetas.

## Uso en un proyecto

Si aún no tienes el proyecto en tu máquina, clónalo con `git-clone.sh <url>` (en Windows, desde Git Bash). Deja el clon en `<repositorio>/<rama de desarrollo>` y los worktrees de los issues van a su lado, sin mezclarse con tus demás proyectos (ver [git-manager/README.md](../git-manager/README.md#git-clonesh)). Si ya lo tienes clonado con `git clone`, sigue funcionando; para cambiarlo, mira [Pasar un clon antiguo a la estructura nueva](#pasar-un-clon-antiguo-a-la-estructura-nueva).

Desde la carpeta del proyecto (con `git-clone.sh`, la del clon: por ejemplo `reservas-api/develop`):

```bash
agent-kit-install.sh                               # pregunta grupos y agents.config.json
agent-kit-install.sh --grupos java                 # sin preguntar los grupos
agent-kit-install.sh --grupos ""                   # quita los grupos del proyecto
agent-kit-install.sh --no-config                   # no crea agents.config.json
agent-kit-install.sh --con-human-markdown          # instala también human-markdown
agent-kit-install.sh --con-agent-sandbox           # instala también agent-sandbox (solo Linux x86_64)
agent-kit-install.sh --con-agent-cloud             # instala también agent-cloud (solo GitHub)
agent-kit-install.sh --solo-global                 # solo actualiza ~/.claude/skills y ~/.claude/agents
```

- `--con-human-markdown`: instala también [human-markdown](HUMAN-MARKDOWN.md).
- `--con-agent-sandbox`: instala también [agent-sandbox](AGENT-SANDBOX.md). Solo en Linux x86_64. No se guarda en el `agents.config.json`.
- `--con-agent-cloud`: instala también [agent-cloud](AGENT-CLOUD.md). Solo en proyectos de GitHub. Se guarda en el `agents.config.json`; los ficheros que copia en el proyecto se commitean.
- `--solo-global`: no toca ningún proyecto; ni lee ni escribe el `agents.config.json`.

Cada vez que se lanza, el instalador:

1. Sincroniza `~/.claude/skills` con `skills/global/` y `~/.claude/agents` con `agents/global/`: añade los nuevos y quita los enlaces a los que ya no existen.
2. En el proyecto (antes de nada pregunta «¿Instalar también los skills y agentes de proyecto en <carpeta>?», por defecto sí; si dices que no, solo quedan los globales. No pregunta con `--grupos`, sin terminal ni en `$HOME`):
   - Si no tiene `agents.config.json`, pregunta sus valores y lo crea (repositorio, rama principal, carpeta de la wiki y de los planes; ver [más abajo](#agentsconfigjson)). Si ya lo tiene, no lo toca. Va antes del menú para que un proyecto nuevo guarde sus grupos en la misma ejecución.
   - Instala las aplicaciones del config, las de `--con-*` y las ya instaladas en la máquina. Los ficheros y la etiqueta de agent-cloud solo van en los proyectos que lo llevan (en el config o con `--con-agent-cloud`).
   - Enlaza en `./.claude/skills` y `./.claude/agents` los grupos elegidos (los del config marcados en el menú) y quita los enlaces de los grupos no elegidos.
   - Añade los enlaces al `.gitignore` de la raíz del repositorio (en un bloque entre marcas), para que no entren en el git del proyecto; hay que commitear ese `.gitignore`. Si una versión anterior los dejó en `.git/info/exclude`, quita esa entrada.
   - Guarda los grupos elegidos y las aplicaciones en `agents.config.json`.
3. Si hay `agents.config.json`, crea las carpetas de la wiki (con un `index.md` inicial) y de los planes (con un `.gitkeep`) que dice, si no existen.

Al enlazar un skill o agente, lanza su `<nombre>.instalar.py` si lo tiene (ver [Estructura](#estructura-del-repositorio)).

### El menú de grupos

Los grupos se eligen en un menú de texto, igual en todos los sistemas: una lista numerada con los grupos marcados (`N) [x] grupo — 3 skills, 1 agente`). Escribes los números de los que quieres, separados por espacios; Intro deja los marcados como están y `-` no deja ninguno.

Los grupos salen marcados según el `agents.config.json` del proyecto (clave `"logongas/agent-kit"`, ver abajo); los enlaces ya hechos no cuentan, así que un proyecto sin la clave sale todo desmarcado.

Sin terminal no pregunta: con `--grupos` instala esos; sin `--grupos` instala exactamente los del config. Si el proyecto no tiene `agents.config.json`, sin terminal y sin `--grupos` no toca lo enlazado y avisa.

### Qué enlaces toca

Solo toca enlaces que apuntan al kit: una carpeta o fichero real, o un enlace a otro sitio, con el mismo nombre se deja como está y se avisa.

### Pasar un clon antiguo a la estructura nueva

Se hace volviendo a clonar. La carpeta antigua no se borra hasta el final. En el ejemplo el proyecto está en `~/dev/reservas-api`.

1. **Mira qué hay solo en tu máquina.** En la carpeta antigua:

   ```bash
   cd ~/dev/reservas-api
   git fetch --prune origin
   git worktree list       # los worktrees abiertos
   git status              # los cambios sin commitear; repítelo en cada worktree
   git stash list          # los stashes
   git branch -vv          # las ramas locales
   ```

2. **Guarda los cambios y los stashes.** Commitea lo que quieras conservar. Un stash no se sube: aplícalo en su rama con `git stash pop` y commitéalo, o bórralo con `git stash drop` si ya no lo quieres.
3. **Sube todas las ramas.** Borra antes las ramas locales que ya no quieras, porque se suben todas:

   ```bash
   git push origin --all
   git log --all --not --remotes=origin --oneline --decorate
   ```

   Si el push rechaza una rama, trae antes lo que tiene en `origin` y repítelo; no lo fuerces. La segunda orden enseña los commits que no están en ninguna rama de `origin`, también los de los stashes y las etiquetas. No sigas si sale algo que quieras conservar. Las etiquetas que solo tengas en local se suben con `git push origin <etiqueta>`.
4. **Cierra los worktrees abiertos.** Si el issue está acabado, con `/do-git-issue-close nnn`. Si no lo está, con su rama ya subida, quita solo el worktree:

   ```bash
   git worktree remove <ruta del worktree>
   ```

   Si tiene cambios o ficheros sin seguir, git no lo quita: vuelve al paso 2 y no uses `--force`. Los ficheros ignorados (`.env`) sí se borran con él, así que copia antes los que necesites. Al acabar, `git worktree list` solo tiene que enseñar la carpeta principal.
5. **Renombra la carpeta antigua y clona.** Hay que renombrarla porque `git-clone.sh` crea una carpeta con el nombre del repositorio y falla si ya existe. Cierra antes el editor y las sesiones de Claude que la usen.

   ```bash
   git remote get-url origin       # la URL para clonar
   cd ~/dev
   mv reservas-api reservas-api.antiguo
   git-clone.sh <url>              # escribe la ruta del clon, por ejemplo ~/dev/reservas-api/develop
   ```

6. **Copia los ficheros ignorados que hagan falta**, como `.env`. No copies lo que se vuelve a generar (`node_modules`, lo compilado) ni los enlaces de `.claude`, que los rehace el instalador.

   ```bash
   git -C reservas-api.antiguo status --short --ignored    # los ignorados salen con !!
   cp -i reservas-api.antiguo/.env reservas-api/develop/
   ```

   Tampoco se clona lo que hayas puesto a mano en `.git`: tu configuración (`git config --local --list`) y tus hooks (`.git/hooks`).
7. **Lanza el instalador en la carpeta nueva:**

   ```bash
   cd ~/dev/reservas-api/develop
   agent-kit-install.sh
   ```

8. **Recupera los issues que dejaste a medias.** `git-manager.sh start 34 login` vuelve a crear el worktree de la rama `issue_34_login` a partir de la que subiste. Instala en él las dependencias y copia sus ficheros ignorados.
9. **Borra la carpeta antigua cuando todo funcione**, y no antes: `rm -rf ~/dev/reservas-api.antiguo`.

## `agents.config.json`

Los skills necesitan en la raíz del proyecto un `agents.config.json` con, al menos, estos valores:

```json
{
    "repositorio": "gitlab",
    "ramaPrincipalDesarrollo": "develop",
    "wiki": "agents_wiki",
    "planes": "agents_plans",
    "logongas/agent-kit": {
        "grupos": ["java", "angular"],
        "aplicaciones": ["human-markdown"]
    }
}
```

- `repositorio`: `"github"` o `"gitlab"`.
- `ramaPrincipalDesarrollo`: rama donde acaba el trabajo y de la que salen las de los issues.
- `wiki`: carpeta de la wiki del proyecto.
- `planes`: carpeta de los planes.
- `logongas/agent-kit`: lo que el proyecto lleva del kit, para el instalador (los skills no la leen). Es opcional.
  - `grupos`: los grupos del proyecto (`java`, `angular`, `nestjs`...).
  - `aplicaciones`: `human-markdown` y `agent-cloud`. (agent-sandbox no va aquí.)

El instalador propone como valores por defecto la plataforma que dice la URL de `origin`, `develop`, `agents_wiki` y `agents_plans`, que son también los que usan los skills si falta una entrada. El fichero se commitea en el proyecto.

Las claves de la raíz tienen que seguir en una línea cada una (`"clave": "valor"`), porque `human-markdown/lib/pre-commit` y `git-manager/lib/common.sh` las leen con `sed`. El instalador reescribe el JSON con el módulo `json` (4 espacios, mismo orden de claves, la clave nueva al final) solo si algo cambia. Si el JSON no es válido, avisa y para sin tocar nada.

### Wiki y planes

La wiki es una carpeta normal de Markdown que empieza solo con un `index.md` con el título, que crea el instalador: no hay plantilla. Cómo se lee y cómo se escribe lo dice el skill global `k-wiki`. Los planes los escriben y aplican `do-plan` y `do-plan-aplicar`. En los dos, una ruta con `/` inicial parte de la raíz del repositorio. Cuando no queda ninguna tarea sin hacer, `do-plan-aplicar` deja `<plan>.aplicado.json` junto al plan con el tiempo y el gasto (tokens por modelo) de cada sesión, y los planes aplicados no se vuelven a proponer.

### Qué lleva el proyecto

Los enlaces de los grupos no se suben a git (van en el `.gitignore` del proyecto, porque son enlaces a rutas de cada máquina), así que el instalador guarda en el `agents.config.json` del proyecto (que sí se commitea) qué grupos y aplicaciones lleva, en la clave `"logongas/agent-kit"`:

```json
"logongas/agent-kit": {
    "grupos": ["java", "angular"],
    "aplicaciones": ["human-markdown"]
}
```

Al clonar el proyecto en otra máquina, basta lanzar `agent-kit-install.sh`: propone esos grupos marcados e instala esas aplicaciones. Sin terminal (o desde un script) instala directamente lo del config, y sin `agents.config.json` y sin `--grupos` no toca lo enlazado y avisa.

Se rellena sola: al acabar, el instalador guarda los grupos elegidos (en el menú o con `--grupos`) y las aplicaciones que ya tenía el config más las de `--con-human-markdown` y `--con-agent-cloud`. Las aplicaciones solo instaladas en la máquina no se añaden, y agent-sandbox (pedido con `--con-agent-sandbox`) nunca se guarda: si estaba en el config, se avisa y se quita. No hay opción para quitar una aplicación: se quita editando el JSON a mano. Con `--no-config` y sin fichero, no se guarda nada. `--solo-global` no lee ni escribe el config.

## Estructura del repositorio

```
skills/
├── global/     → enlazados en ~/.claude/skills (todos los proyectos)
├── java/       → enlazados en ./.claude/skills del proyecto que los elija
├── angular/
└── nestjs/
agents/
└── global/     → enlazados en ~/.claude/agents (todos los proyectos)
agent-kit-install.sh    → lanzador en Linux y Git Bash: busca python y lanza el instalador
agent-kit-install.cmd   → lanzador en Windows (cmd y PowerShell)
lib/agent-kit-install.py → el instalador (Python 3.8+, sin dependencias)
bin/
└── tests/test_agent_kit_install.py → tests del instalador (python3 -m unittest discover -s bin/tests)
human-markdown/     → la app del skill global k-human-markdown y su comando human-markdown.sh (ver human-markdown/README.md)
agent-sandbox/      → la orden agent-sandbox.sh (ver agent-sandbox/README.md)
agent-cloud/        → la orden agent-cloud.sh, los scripts de sus jobs y la plantilla para los proyectos (ver agent-cloud/README.md)
.github/workflows/  → los workflows compartidos de agent-cloud
agent-progress/     → la app agent-progress y su comando agent-progress.sh, del skill global do-agent-progress (ver agent-progress/README.md)
github/             → órdenes github-issue.sh y github-kanban.sh, que el instalador deja siempre (ver github/README.md)
git-manager/        → órdenes git-manager.sh, el git de las ramas de issue, y git-clone.sh, clonar con una carpeta por rama, que el instalador deja siempre (ver git-manager/README.md)
```

### Añadir un grupo, un skill o un agente

- Un grupo nuevo es una carpeta nueva en `skills/`, en `agents/` o en las dos. Si un grupo está en las dos carpetas, el instalador lo pregunta una sola vez e instala sus skills y sus agentes.
- Un skill es una carpeta con su `SKILL.md`; un agente es un fichero `.md` (el `AGENTS.md` de una carpeta es su documentación, no un agente).
- Skills y agentes se **enlazan** (enlace simbólico), así que si editas uno en el kit, se ve en todos los proyectos al momento.
- Si un skill o agente necesita algo instalado en el ordenador, se pone a su lado un `<nombre>.instalar.py` (por ejemplo `skills/global/playwright-cli.instalar.py`). El instalador lo lanza, con el mismo python con el que corre él, cada vez que enlaza ese skill o agente, así que tiene que comprobar si ya está instalado y no hacer nada en ese caso. Si falla, avisa y sigue.
- Tras añadir o borrar un skill o agente de un grupo, vuelve a lanzar el instalador en los proyectos que lo usan.
