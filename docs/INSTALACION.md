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

Sin opciones, el instalador pregunta qué quieres, enseña la lista de todo lo que va a instalar y pide confirmación. Hasta ahí no ha tocado nada.

### En una máquina nueva, de principio a fin

Antes de instalar el kit hacen falta git, con tu nombre y tu correo, y Claude Code u OpenCode. Si falta algo, el instalador lo dice todo de una vez y sale con error sin tocar nada. En un Ubuntu recién instalado:

```bash
sudo apt install git
git config --global user.name "Tu nombre"
git config --global user.email "tu@correo"
curl -fsSL https://claude.ai/install.sh | bash  # Claude Code; después, abre una terminal nueva
```

Y el kit, con todo:

```bash
git clone https://github.com/logongas/agent-kit.git
cd <tu proyecto>
<kit>/agent-kit-install.sh --all --groups java,angular   # tus grupos; sin --groups no instala ninguno
```

En una terminal te ofrece, uno a uno, los pasos que falten y que necesitan que entres en tus cuentas. Lo que ya está hecho no se menciona:

- la sesión de GitHub (`gh auth login`) o de GitLab (`glab auth login`);
- la sesión de Claude, si tienes Claude Code (`claude auth login`);
- con `--agent-sandbox` o `--all`, preparar la máquina virtual (`agent-sandbox.sh setup`), que pide entrar en Docker y en Claude.

Lo que saltes o falle queda en la lista «Te queda por hacer» del final. En una máquina nueva, `agent-sandbox.sh setup` siempre queda ahí: antes tienes que cerrar la sesión del ordenador y volver a entrar, para que valgan los permisos de KVM y docker.

agent-cloud necesita además su propia preparación en cada proyecto: mira [`AGENT-CLOUD.md`](AGENT-CLOUD.md).

### Los programas

Instala los programas que falten. El que ya está y vale no se toca.

| Programa | Cuándo | Cómo se instala |
|---|---|---|
| `python3-venv` | Si falta el entorno de agent-progress | Con `apt`, pide sudo |
| `gh` (en un proyecto de GitLab, `glab`) | Siempre | En `~/.local` |
| Node LTS (vale el que haya desde la 22) y `just` 1.59.0 (vale el que haya) | Siempre | En `~/.local` |
| `pnpm` y `playwright-cli` | Siempre | Con `npm install -g` |
| JDK (Temurin) y Maven | Grupo `java` | En `~/.local` |
| Angular CLI | Grupo `angular` | Con `npm install -g` |
| NestJS CLI | Grupo `nestjs` | Con `npm install -g` |
| `herdr` | human-markdown | Con su instalador, en `~/.local/bin` |
| `docker`, `sbx` y los grupos `kvm` y `docker` | agent-sandbox | Con el instalador de Docker, pide sudo |

- **Lo que va en `~/.local`** se baja de su web oficial, se comprueba su suma y se deja en `~/.local/share/agent-kit`, con un enlace en `~/.local/bin`. No pide sudo.
- **Java:** la versión es la de `java` en el [`agents.config.json`](#agentsconfigjson). Si el proyecto no la dice, vale el JDK que haya y, si no hay ninguno, se instala el 25. Al instalar uno se añade `JAVA_HOME` a `~/.bashrc` y `~/.zshrc`; si ya tenías otro `JAVA_HOME`, no se toca y se avisa.
- **Si algo falla**, sigue con lo demás y al final dice qué falta y sale con error. Al volver a lanzarlo solo instala lo que falta.
- **En Windows** `gh`, `glab`, Node y el JDK van con `winget`, y Maven y `herdr` se instalan a mano. En macOS hay que instalar a mano `git`, `gh`, `glab`, Node, `just` y el JDK; los demás los instala.

### Lo del kit

- Enlaza los skills globales en `~/.claude/skills` y los agentes globales en `~/.claude/agents`. Si una versión anterior del kit dejó el servidor MCP `playwright-test` en `~/.claude.json` (y los enlaces de los agentes `playwright-test-*`), lo quita.
- Se añade a sí mismo al `PATH` (enlace en `~/.local/bin`), así que a partir de ahí lo puedes lanzar desde cualquier carpeta con `agent-kit-install.sh`. Si `~/.local/bin` no está en tu `PATH`, lo añade en `~/.bashrc` y `~/.zshrc`: abre una terminal nueva.
- Deja los comandos `agent-progress.sh` ([agent-progress/README.md](../agent-progress/README.md)), `github-issue.sh` y `github-kanban.sh` ([github/README.md](../github/README.md)), y `git-manager.sh` y `git-clone.sh` ([git-manager/README.md](../git-manager/README.md)), como enlaces en `~/.local/bin`. `agent-progress.sh` necesita Rich: si falta, lo instala en `${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv`. Para ponerlo al día, borra ese venv y lanza el instalador.
- Instala un hook `post-merge` en el kit: después de cada `git pull` lanza `agent-kit-install.sh --update`, que pone al día los skills, los comandos y las aplicaciones ya instaladas. No instala programas: si falta alguno, avisa.

### Las aplicaciones

Solo se instalan si las pides, con su opción o al preguntarte. Una vez instaladas se actualizan solas.

- [human-markdown](HUMAN-MARKDOWN.md) (`--human-markdown`): el comando `human-markdown.sh`, para revisar las especificaciones en el navegador.
- [agent-sandbox](AGENT-SANDBOX.md) (`--agent-sandbox`): el comando `agent-sandbox.sh`, que ejecuta un agente en una máquina virtual. Solo Linux x86_64: en otra máquina avisa, no lo instala y sale con error (con `--all`, solo avisa). Al acabar ofrece lanzar `agent-sandbox.sh setup`, si hace falta. Si acaba de ponerte en los grupos `kvm` o `docker`, antes tienes que volver a iniciar sesión, y te lo dice. Es de la máquina: no se guarda en el `agents.config.json`.
- [agent-cloud](AGENT-CLOUD.md) (`--agent-cloud`): el comando `agent-cloud.sh`, que pone a un agente a trabajar en GitHub Actions. Solo proyectos de GitHub: en uno de GitLab avisa, no lo instala y sale con error (con `--all`, solo avisa). En el proyecto copia los ficheros que falten, sin pisar ninguno, y crea la etiqueta `agent-cloud`. Los secretos y GitHub Pages los pones tú.

En los proyectos no hace falta volver a lanzar nada cuando editas un skill. Solo tienes que volver a lanzar el instalador en un proyecto cuando se añade o se borra un skill o agente de alguno de sus grupos.

## Windows

Todo el kit funciona en Windows menos agent-sandbox (con `--agent-sandbox` se avisa y no se instala).

- **Requisitos:**
  - Git for Windows (da Git Bash).
  - Modo de desarrollador (Configuración → Sistema → Para programadores), para crear enlaces simbólicos.
  - Python 3.8 o posterior.
  - `winget`, para instalar los programas que falten.
- **Clonar**, con enlaces simbólicos y rutas largas (`human-markdown/lib/app` lleva miles de ficheros en `node_modules`):

  ```powershell
  git clone -c core.symlinks=true -c core.longpaths=true https://github.com/logongas/agent-kit.git
  ```

- **Instalar** (una vez por máquina):

  ```powershell
  <kit>\agent-kit-install.cmd
  ```

  Antes de hacer nada, el instalador comprueba que se pueden crear enlaces simbólicos y que el kit tiene `core.symlinks=true` (y que sus enlaces son enlaces); si no, te explica cómo arreglarlo y para. Solo avisa si falta `core.longpaths`.
- **Comandos:** quedan en `%USERPROFILE%\.local\bin`: `agent-kit-install.cmd`, `agent-progress.cmd` y `human-markdown.cmd` (este solo si instalas human-markdown), para PowerShell y cmd, `just.exe`, más los enlaces `agent-kit-install.sh`, `agent-progress.sh`, `agent-cloud.sh` (este solo si instalas agent-cloud), `git-clone.sh`, `git-manager.sh`, `github-issue.sh`, `github-kanban.sh` y `human-markdown.sh` para Git Bash (las órdenes de github, `git-clone.sh`, `git-manager.sh` y `agent-cloud.sh` son de bash y no tienen `.cmd`). El venv de agent-progress queda en `%USERPROFILE%\.local\share\agent-progress\venv` y el `.cmd` usa su python. Esa carpeta se añade al `Path` del usuario (`HKCU\Environment`), así que abre una terminal nueva. No se toca `~/.bashrc`.
- **Skills:** sus órdenes son de bash y van con la herramienta Bash de Claude Code (Git Bash), no con PowerShell. Cada skill con órdenes bash lo dice al principio. Los hooks de git del kit (`post-merge`, `pre-commit`) los lanza Git for Windows con su `sh`.
- **Python:** las órdenes de los skills buscan `python3`, `python` o `py`. `.gitattributes` fuerza LF en todo el repositorio (menos `human-markdown/lib/app`) para que los scripts de bash no lleguen con CRLF; los `.cmd` van con CRLF, porque con LF `cmd.exe` falla al saltar a las etiquetas.

## Uso en un proyecto

Si aún no tienes el proyecto en tu máquina, clónalo con `git-clone.sh <url>` (en Windows, desde Git Bash). Deja el clon en `<repositorio>/<rama de desarrollo>` y los worktrees de los issues van a su lado, sin mezclarse con tus demás proyectos (ver [git-manager/README.md](../git-manager/README.md#git-clonesh)). Si ya lo tienes clonado con `git clone`, sigue funcionando; para cambiarlo, mira [Pasar un clon antiguo a la estructura nueva](#pasar-un-clon-antiguo-a-la-estructura-nueva).

Desde la carpeta del proyecto (con `git-clone.sh`, la del clon: por ejemplo `reservas-api/develop`):

```bash
agent-kit-install.sh                               # pregunta todo, enseña la lista y pide confirmación
agent-kit-install.sh --human-markdown              # la base y human-markdown
agent-kit-install.sh --agent-sandbox               # la base y agent-sandbox (solo Linux x86_64)
agent-kit-install.sh --agent-cloud                 # la base y agent-cloud en este proyecto (solo GitHub)
agent-kit-install.sh --all                         # la base y las tres; la que no se pueda, se avisa y se salta
agent-kit-install.sh --groups java,angular         # la base y esos grupos: sus skills y sus programas
agent-kit-install.sh --groups ""                   # quita los grupos del proyecto
agent-kit-install.sh --no-config                   # no crea agents.config.json
agent-kit-install.sh --only-tools                  # solo los programas (para una VM o GitHub Actions)
agent-kit-install.sh --update                      # solo pone al día los skills y comandos del kit
```

- **Sin opciones** pregunta. **Con `--human-markdown`, `--agent-sandbox`, `--agent-cloud`, `--all` o `--groups`** no pregunta qué instalar: instala la base (los programas, los skills y los comandos del kit) y solo lo que pides. En los dos casos, con terminal, ofrece los pasos que falten (las sesiones y el `setup` de agent-sandbox).
- `--agent-cloud`, `--all` y `--groups` crean el `agents.config.json` si no existe, con los valores por defecto. Con solo `--human-markdown` o `--agent-sandbox`, la carpeta no se toca si no tiene ya un `agents.config.json`.
- `--only-tools`: solo los programas de la base y los de los grupos (los de `--groups` o, sin ella, los del `agents.config.json`). No deja skills ni comandos, ni toca el proyecto. La usan [agent-cloud y agent-sandbox](#en-una-vm-o-en-github-actions).
- `--update`: solo lo del kit en tu máquina. No instala programas, no pregunta y no toca ningún proyecto. La lanza el hook después de cada `git pull`; a mano solo hace falta si se rompe o falta algún enlace.
- `--update` va sola, y `--only-tools` solo admite `--groups`.
- Los nombres antiguos `--grupos`, `--con-human-markdown`, `--con-agent-sandbox` y `--con-agent-cloud` ya no valen: el instalador para y dice el nuevo. Si los usas en algún script, cámbialos.

Cada vez que se lanza, el instalador:

1. Comprueba que tienes git, con tu nombre y tu correo, y Claude Code u OpenCode. Si no, para. Después decide qué hay que instalar: con las preguntas, con las opciones o, sin terminal ni opciones, con el `agents.config.json`. Enseña la lista.
2. Instala los programas que falten y, con terminal, ofrece iniciar la sesión de GitHub o GitLab.
3. Sincroniza `~/.claude/skills` con `skills/global/` y `~/.claude/agents` con `agents/global/`, y deja los comandos y las aplicaciones: las pedidas, las del config y las ya instaladas en la máquina.
4. En el proyecto (nunca en `$HOME`):
   - Crea el `agents.config.json` si no existe ([ver más abajo](#agentsconfigjson)). Sin terminal ni opciones no lo crea: avisa.
   - Enlaza en `./.claude/skills` y `./.claude/agents` los grupos elegidos y quita los enlaces de los demás. Con una opción que no sea `--groups` los deja como están.
   - Añade los enlaces al `.gitignore` de la raíz del repositorio (en un bloque entre marcas), para que no entren en el git del proyecto; hay que commitear ese `.gitignore`. Si una versión anterior los dejó en `.git/info/exclude`, quita esa entrada.
   - Si lleva agent-cloud, copia sus ficheros y crea la etiqueta.
   - Guarda los grupos, las aplicaciones y la versión de Java en el `agents.config.json`, y crea las carpetas de la wiki (con un `index.md` inicial) y de los planes (con un `.gitkeep`), si no existen.
5. Con terminal, ofrece iniciar la sesión de Claude y, si has pedido agent-sandbox, preparar su máquina virtual.
6. Termina con «Te queda por hacer», si queda algo: volver a entrar en la sesión del ordenador o abrir una terminal nueva, y los pasos que hayas saltado o hayan fallado.

### En una VM o en GitHub Actions

La misma orden prepara una máquina de usar y tirar, sin preguntar nada:

```bash
agent-kit-install.sh --only-tools                              # según el agents.config.json de la carpeta
agent-kit-install.sh --only-tools --groups java,angular,nestjs # sin proyecto
```

En GitHub Actions deja además `~/.local/bin` y `JAVA_HOME` para los pasos siguientes. La primera es la que lanza la preparación de agent-cloud, y la segunda, el `Dockerfile` de agent-sandbox. Para usar `apt` sin terminal hace falta `sudo` sin contraseña. Aquí no se exige tener git configurado ni un agente, y git se instala si falta.

Dentro de una máquina virtual de agent-sandbox o de GitHub Actions el instalador lo detecta y actúa siempre así, aunque no lleve `--only-tools`: nunca deja allí skills ni aplicaciones. Si se le pide una (`--all`, `--agent-sandbox`...), lo dice y sale con error sin tocar nada, y `--update` no hace nada. Sabe dónde está por el fichero `/etc/agent-kit-sitio` de la imagen de agent-sandbox y por las variables `AGENT_KIT_SITIO` (`sandbox` o `cloud`) y `GITHUB_ACTIONS`. Si tu imagen de agent-sandbox es anterior a ese fichero, vuelve a lanzar `agent-sandbox.sh setup`.

### El menú de grupos

Los grupos se eligen en un menú de texto, igual en todos los sistemas: una lista numerada con los grupos marcados (`N) [x] grupo — 3 skills, 1 agente`). Escribes los números de los que quieres, separados por espacios; Intro deja los marcados como están y `-` no deja ninguno.

Los grupos salen marcados según el `agents.config.json` del proyecto (clave `"logongas/agent-kit"`, ver abajo); los enlaces ya hechos no cuentan, así que un proyecto sin la clave sale todo desmarcado.

Sin terminal no pregunta: con `--groups` instala esos; sin ninguna opción instala exactamente los del config y, si el proyecto no tiene `agents.config.json`, no toca lo enlazado y avisa. Con otra opción y sin `--groups` (`--agent-cloud`, por ejemplo), los enlaces de los grupos se quedan como están.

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
        "aplicaciones": ["human-markdown"],
        "java": "25"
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
  - `java`: la versión del JDK, si el proyecto es de Java. Vale esa o una posterior. Con el menú se pregunta; con opciones se pone a mano.

El instalador propone como valores por defecto la plataforma que dice la URL de `origin`, la rama `develop` (si el repositorio no la tiene, la rama por defecto de `origin`), `agents_wiki` y `agents_plans`. Si falta una entrada, los skills usan `develop`, `agents_wiki` y `agents_plans`. El fichero se commitea en el proyecto.

Las claves de la raíz tienen que seguir en una línea cada una (`"clave": "valor"`), porque `human-markdown/lib/pre-commit` y `git-manager/lib/common.sh` las leen con `sed`. El instalador reescribe el JSON con el módulo `json` (4 espacios, mismo orden de claves, la clave nueva al final) solo si algo cambia. Si el JSON no es válido, avisa y para sin tocar nada.

### Wiki y planes

La wiki es una carpeta normal de Markdown que empieza solo con un `index.md` con el título, que crea el instalador: no hay plantilla. Cómo se lee y cómo se escribe lo dice el skill global `k-wiki`. Los planes los escriben y aplican `do-plan` y `do-plan-aplicar`. En los dos, una ruta con `/` inicial parte de la raíz del repositorio. Cuando no queda ninguna tarea sin hacer, `do-plan-aplicar` deja `<plan>.aplicado.json` junto al plan con el tiempo y el gasto (tokens por modelo) de cada sesión, y los planes aplicados no se vuelven a proponer.

### Qué lleva el proyecto

Los enlaces de los grupos no se suben a git (van en el `.gitignore` del proyecto, porque son enlaces a rutas de cada máquina), así que el instalador guarda en el `agents.config.json` del proyecto (que sí se commitea) qué grupos, aplicaciones y versión de Java lleva, en la clave `"logongas/agent-kit"`:

```json
"logongas/agent-kit": {
    "grupos": ["java", "angular"],
    "aplicaciones": ["human-markdown"],
    "java": "25"
}
```

Al clonar el proyecto en otra máquina, basta lanzar `agent-kit-install.sh`: propone esos grupos marcados e instala esas aplicaciones. Sin terminal (o desde un script) instala directamente lo del config, y sin `agents.config.json` y sin `--groups` no toca lo enlazado y avisa.

Se rellena sola: al acabar, el instalador guarda los grupos elegidos (en el menú o con `--groups`) y las aplicaciones que ya tenía el config más las que pides (con `--human-markdown` y `--agent-cloud`, o al preguntarte). Las aplicaciones solo instaladas en la máquina no se añaden, y agent-sandbox (pedido con `--agent-sandbox`) nunca se guarda: si estaba en el config, se avisa y se quita. No hay opción para quitar una aplicación: se quita editando el JSON a mano. Con `--no-config` y sin fichero, no se guarda nada. `--update` no lee ni escribe el config.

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
- Si un skill o agente necesita algo instalado en el ordenador, se pone a su lado un `<nombre>.instalar.py` (por ejemplo `skills/global/playwright-cli.instalar.py`). Con `--check` tiene que salir con 0 si ya está y con otro código si falta, sin instalar nada; sin argumentos, lo instala. El instalador lo trata como un programa más de la lista.
- Tras añadir o borrar un skill o agente de un grupo, vuelve a lanzar el instalador en los proyectos que lo usan.
