# agent-kit

Skills y herramientas para ser usados por los agentes de IA (Claude Code y OpenCode).

## Estructura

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
    └── vm/probar.py → prueba el instalador en máquinas virtuales con un Ubuntu recién instalado
justfile            → las recetas de just para compilar y probar el kit (justfile.extension, para las que no son del contrato de k-just)
scripts/            → el código de cada receta del justfile
human-markdown/     → la app del skill global k-human-markdown y su comando human-markdown.sh (ver human-markdown/README.md)
agent-progress/     → la app agent-progress y su comando agent-progress.sh, del skill global do-agent-progress (ver agent-progress/README.md)
github/             → órdenes github-issue.sh y github-kanban.sh, que el instalador deja siempre (ver github/README.md)
git-manager/        → órdenes git-manager.sh, el git de las ramas de issue, y git-clone.sh, clonar con una carpeta por rama, que el instalador deja siempre (ver git-manager/README.md)
agent-sandbox/      → la orden agent-sandbox.sh: un agente en una VM de sbx (ver agent-sandbox/README.md)
agent-cloud/        → la orden agent-cloud.sh: un agente en GitHub Actions; sus scripts y la plantilla para los proyectos (ver agent-cloud/README.md)
.github/workflows/  → los workflows compartidos de agent-cloud (GitHub obliga a que estén aquí)
README.md           → uso de los skills y flujo de trabajo (para quien usa el kit); es el único documento de la raíz, el resto va en docs/
docs/
├── INSTALACION.md      → instalación del kit, instalador, Windows y agents.config.json
├── HUMAN-MARKDOWN.md   → human-markdown contado para quien usa el kit
├── AGENT-SANDBOX.md    → agent-sandbox contado para quien usa el kit
└── AGENT-CLOUD.md      → agent-cloud contado para quien usa el kit
```

Un grupo nuevo es una carpeta nueva en `skills/`, en `agents/` o en las dos. Un skill es una carpeta con su `SKILL.md`; un agente es un fichero `.md` (el `AGENTS.md` de una carpeta es su documentación, no un agente). Si un grupo está en las dos carpetas, el instalador lo pregunta una sola vez e instala sus skills y sus agentes.

- **Skills y agentes**: se **enlazan** (enlace simbólico). Si editas uno aquí, se ve en todos los proyectos al momento.
- **Requisitos**: si un skill o agente necesita algo instalado en el ordenador, se pone a su lado un `<nombre>.instalar.py` (por ejemplo `skills/global/playwright-cli.instalar.py`). Con `--check` sale con 0 si ya está y con otro código si falta, sin instalar nada; sin argumentos, lo instala. El instalador lo trata como un programa más.
- **Programas**: `programas_necesarios()` dice los que hacen falta: los de la base (`gh` o `glab`; git, solo con `--only-tools`, Node, `pnpm`, `just` 1.59.0), los de cada grupo (`java`: JDK y Maven; `angular` y `nestjs`: su CLI) y los de cada aplicación (human-markdown: `herdr`; agent-sandbox: docker, `sbx` y sus permisos). El que ya está y vale no se toca. Los que se bajan van en `~/.local/share/agent-kit`, enlazados en `~/.local/bin`. Si alguno falla, sigue y al final sale con 1. `--update` y el hook `post-merge` nunca los instalan.
- **De terceros**: el `AGENTS.md` de cada grupo dice de dónde salen y cómo se actualizan (el skill `playwright-cli`, en `agents/global/AGENTS.md`).
- **human-markdown**: solo con `--human-markdown`, el instalador deja el comando `human-markdown.sh` (en Windows, además `human-markdown.cmd`), que usa el skill global `k-human-markdown`. En la raíz de `human-markdown/` están los comandos y el código en `lib/`. La app compilada está en el repositorio (`human-markdown/lib/app`, con sus dependencias de producción), así que no hay nada que bajar ni que publicar: el instalador enlaza en `~/.local/bin` el lanzador `human-markdown/human-markdown.sh` y pone un hook `pre-commit` que, en la rama principal, recompila `lib/app/` cuando se commitea código de la app. `lib/app/` no se edita a mano. Una vez instalado (su lanzador en `~/.local/bin` apunta al kit) se sigue actualizando solo, también con `--update` y desde el hook `post-merge`, sin necesidad de `--human-markdown`. Cómo se desarrolla, en `human-markdown/README.md`.
- **agent-sandbox**: solo con `--agent-sandbox`, el instalador deja el comando `agent-sandbox.sh`, que ejecuta Claude Code u OpenCode en una VM de sbx sobre un proyecto (código en `agent-sandbox/`: en la raíz, `agent-sandbox.sh`, y el paquete de Python y la plantilla de la VM en `lib/`; uso en `docs/AGENT-SANDBOX.md`). No hay nada que bajar: el instalador enlaza en `~/.local/bin` el lanzador `agent-sandbox/agent-sandbox.sh` y, cuando se ha pedido, instala docker, `sbx` y los permisos de KVM y ofrece lanzar `agent-sandbox.sh setup` si hace falta. Solo en Linux x86_64: en otra máquina se avisa, no se instala y, si se pidió con `--agent-sandbox`, sale con 1 (con `--all`, no). Una vez instalado (su lanzador en `~/.local/bin` apunta al kit) se sigue actualizando solo, también con `--update` y desde el hook `post-merge`, sin necesidad de `--agent-sandbox`. Es de la máquina, no del proyecto: **nunca se guarda en `agents.config.json`**; si alguien lo pone a mano en `aplicaciones`, se instala igual, se avisa y se quita del config.
- **agent-cloud**: solo con `--agent-cloud` (o si está en `aplicaciones` de `agents.config.json`), el instalador deja el comando `agent-cloud.sh`, que pone a un agente a trabajar en GitHub Actions en el issue de la rama actual o, desde la principal, en uno nuevo con su rama (nunca cierra el issue ni sube nada a la rama principal; código en `agent-cloud/`: en la raíz, `agent-cloud.sh`, sus scripts en `lib/` y los ficheros de cada proyecto en `plantilla/`; los workflows, en `.github/workflows/`; uso en `docs/AGENT-CLOUD.md`). En un proyecto de GitHub copia además los ficheros de `plantilla/` que falten, sin pisar ninguno (se commitean, no van al `.gitignore`), y crea la etiqueta `agent-cloud` (si `gh` falta o falla, avisa y sigue); en uno de GitLab avisa, no instala, lo quita del config y, si se pidió con `--agent-cloud`, sale con 1 (con `--all`, no). El comando, una vez instalado (su lanzador en `~/.local/bin` apunta al kit), se sigue actualizando solo, también con `--update` y desde el hook `post-merge`. Los proyectos usan los workflows y scripts de `master`: un cambio les llega al subirlo, sin reinstalar.
- **agent-progress**: la app del skill global `do-agent-progress` y su comando viven en la carpeta `agent-progress/` (ver su `README.md`): en la raíz, `agent-progress.sh` (Linux y Git Bash) y `agent-progress.cmd` (Windows), y la app en `lib/`. El instalador deja siempre el comando, también con `--update` y desde el hook `post-merge`, sin ninguna opción ni entrada en `agents.config.json`: enlaza en `~/.local/bin` el lanzador `agent-progress/agent-progress.sh` como `agent-progress.sh`, quita el enlace `~/.local/bin/agent-progress` si apunta al kit (en Windows, además, escribe allí un `agent-progress.cmd` que llama al del kit) y crea el venv con Rich en `${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv` solo si falta o está roto (si falla, avisa y sigue; en Debian y Ubuntu hace falta `python3-venv`, que instala antes si falta, menos con `--update`). El comando siempre abre una ventana de terminal nueva (la abre `lib/ventana.py`) y nunca instala nada; el skill solo elige el plan y lo lanza.
- **github**: las órdenes `github-issue.sh` y `github-kanban.sh` viven en la carpeta `github/` (ver su `README.md`): en la raíz, y lo que comparten en `lib/`. El instalador las deja siempre, también con `--update` y desde el hook `post-merge`, sin ninguna opción ni entrada en `agents.config.json`: las enlaza en `~/.local/bin` (en Windows, solo los enlaces para Git Bash, sin `.cmd`). Necesitan `gh`: si no está en el `PATH`, avisa y las enlaza igual.
- **git-manager**: las órdenes `git-manager.sh`, que hace el git de las ramas de issue, y `git-clone.sh`, que clona un repositorio con una carpeta por rama, viven en la carpeta `git-manager/` (ver su `README.md`): en la raíz, y su código en `lib/`. El instalador las deja siempre, también con `--update` y desde el hook `post-merge`, sin ninguna opción ni entrada en `agents.config.json`: las enlaza en `~/.local/bin` (en Windows, solo los enlaces para Git Bash, sin `.cmd`). Necesitan bash 4 y git 2.38 o posterior: si falta alguno, salen con el código 5.

OpenCode lee `~/.claude/skills` y `.claude/skills`, así que no hay que configurar nada para los skills.

## Instalación (una vez por máquina)

```bash
git clone https://github.com/logongas/agent-kit.git ~/Documentos/desarrollo/agent-kit
~/Documentos/desarrollo/agent-kit/agent-kit-install.sh
```

## Windows

Todo el kit funciona en Windows menos agent-sandbox.

- **Requisitos**:
  - Git for Windows (da Git Bash).
  - Modo de desarrollador (Configuración → Sistema → Para programadores), para crear enlaces simbólicos.
  - Python 3.8 o posterior.
  - `winget`, para los programas que falten (Maven y `herdr` van a mano).
- **Clonar**, con enlaces simbólicos y rutas largas (`human-markdown/lib/app` lleva miles de ficheros en `node_modules`):

  ```powershell
  git clone -c core.symlinks=true -c core.longpaths=true https://github.com/logongas/agent-kit.git
  ```

- **Instalar** (una vez por máquina):

  ```powershell
  <kit>\agent-kit-install.cmd
  ```

  Antes de hacer nada, el instalador comprueba que se pueden crear enlaces simbólicos y que el kit tiene `core.symlinks=true` (y que sus enlaces son enlaces); si no, explica cómo arreglarlo y para. Solo avisa si falta `core.longpaths`.
- **Comandos**: quedan en `%USERPROFILE%\.local\bin`: `agent-kit-install.cmd`, `agent-progress.cmd` y `human-markdown.cmd` (este solo si se instala human-markdown), para PowerShell y cmd, `just.exe`, más los enlaces `agent-kit-install.sh`, `agent-cloud.sh` (este solo si se instala agent-cloud), `agent-progress.sh`, `git-clone.sh`, `git-manager.sh`, `github-issue.sh`, `github-kanban.sh` y `human-markdown.sh` para Git Bash (las órdenes de github, `git-clone.sh`, `git-manager.sh` y `agent-cloud.sh` son de bash y no tienen `.cmd`). Esa carpeta se añade al `Path` del usuario (`HKCU\Environment`), así que hay que abrir una terminal nueva. No se toca `~/.bashrc`.
- **Qué no funciona**: agent-sandbox. Con `--agent-sandbox` (o si está en el config, de donde se quita siempre) se avisa y no se instala.
- **Órdenes de los skills**: son de bash, así que en Windows van con la herramienta Bash de Claude Code (Git Bash), no con PowerShell. Cada skill con órdenes bash lo dice al principio. Los hooks de git del kit (`post-merge`, `pre-commit`) los lanza Git for Windows con su `sh`.
- **Python**: las órdenes de los skills buscan `python3`, `python` o `py`. `.gitattributes` fuerza LF en todo el repositorio (menos `human-markdown/lib/app`) para que los scripts de bash no lleguen con CRLF; los `.cmd` van con CRLF, porque con LF `cmd.exe` falla al saltar a las etiquetas.

## Uso

Desde la carpeta de un proyecto:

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

`agent-kit-install.sh` solo busca un python 3.8 o posterior (`python3`, `python` o `py`) y lanza `lib/agent-kit-install.py` con los mismos argumentos; en Windows lo hace `agent-kit-install.cmd`.

Los grupos se eligen en un menú de texto, igual en todos los sistemas: una lista numerada con los grupos marcados (`N) [x] grupo — 3 skills, 1 agente`). Se escriben los números de los que se quieren, separados por espacios; Intro deja los marcados como están y `-` no deja ninguno. Los grupos salen marcados según el `agents.config.json` del proyecto (clave `"logongas/agent-kit"`, ver abajo); los enlaces ya hechos no cuentan, así que un proyecto sin la clave sale todo desmarcado. Sin opciones y con terminal pregunta todo antes de tocar nada, enseña la lista y pide confirmación. Con `--human-markdown`, `--agent-sandbox`, `--agent-cloud`, `--all` o `--groups` no pregunta qué instalar: instala la base (programas, skills y comandos del kit) y solo lo pedido; sin `--groups` no toca los grupos enlazados. Sin terminal ni opciones instala lo del config; si el proyecto no tiene `agents.config.json`, no toca lo enlazado y avisa. `--update` no lee ni escribe el config. `--only-tools` solo lo lee.

**Requisitos**: antes de tocar nada exige git con `user.name` y `user.email`, y `claude` u `opencode` (`requisitos_que_faltan()`); si falta algo, lo dice todo y sale con 1. **Pasos de la persona**: con terminal, también con opciones, ofrece uno a uno los que falten (`ofrecer()`): la sesión de `gh` o `glab`, la de Claude y, si se ha pedido agent-sandbox, su `setup`. Lo que se salta o falla queda en «Te queda por hacer». Nada de esto vale con `--only-tools` ni con `--update`.

**Dónde está** (`sitio()`): en una VM de agent-sandbox (fichero `/etc/agent-kit-sitio` de su imagen o `AGENT_KIT_SITIO=sandbox`) y en GitHub Actions (`AGENT_KIT_SITIO=cloud` o `GITHUB_ACTIONS=true`) actúa siempre como con `--only-tools`; si se le pide una aplicación sale con 1 sin tocar nada, y `--update` no hace nada.

Cada vez que se lanza:

1. Decide todo lo que va a instalar (`decidir()`) y lo enseña, con los programas que faltan. Hasta aquí no toca nada.
2. Instala los programas (`instalar_programas()`), antes que lo demás, porque lo demás los usa.
3. Sincroniza `~/.claude/skills` con `skills/global/` y `~/.claude/agents` con `agents/global/` (añade los nuevos y quita los enlaces a los que ya no existen), y deja los comandos y las aplicaciones: las pedidas, las del config y las ya instaladas en la máquina.
4. En el proyecto (`instalar_proyecto()`; nunca en `$HOME`, y con solo `--human-markdown` o `--agent-sandbox`, únicamente si ya tiene `agents.config.json`):
   - Crea `agents.config.json` si no lo tiene, con lo que se ha contestado o, con opciones, con los valores por defecto (sin terminal ni opciones no lo crea: avisa). Si ya lo tiene, no cambia sus valores.
   - Enlaza en `./.claude/skills` y `./.claude/agents` los grupos elegidos y quita los enlaces de los grupos no elegidos.
   - Añade los enlaces al `.gitignore` de la raíz del repositorio (en un bloque entre marcas), para que no entren en el git del proyecto; hay que commitear ese `.gitignore`. Si una versión anterior los dejó en `.git/info/exclude`, quita esa entrada.
   - Si lleva agent-cloud, copia sus ficheros y crea la etiqueta.
   - Guarda en `agents.config.json` los grupos, las aplicaciones y, si se ha preguntado, la versión de Java, y crea las carpetas de la wiki (con un `index.md` inicial) y de los planes (con un `.gitkeep`) que dice, si no existen.

Solo toca enlaces que apuntan al kit. Una carpeta o fichero real o un enlace a otro sitio con el mismo nombre se deja como está y se avisa.

Al lanzarse por primera vez instala un hook `post-merge` en el kit: después de cada `git pull` lanza `agent-kit-install.sh --update`. `--solo-global`, su nombre antiguo, sigue valiendo sin salir en la ayuda, porque lo llaman los hooks ya instalados; esa ejecución los cambia al nuevo. En los proyectos, los skills editados ya se ven al momento por el enlace. Solo hay que volver a lanzar el script en un proyecto cuando se añade o se borra un skill o agente de alguno de sus grupos.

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
  - `java`: la versión del JDK de un proyecto de Java (vale esa o una posterior). Sin ella vale el JDK que haya y, si no hay, se instala el 25.

Los enlaces de los grupos no se suben a git (van en el `.gitignore` del proyecto, porque son enlaces a rutas de cada máquina), así que esta clave es lo que dice qué lleva el proyecto cuando se clona en otra máquina: al lanzar `agent-kit-install.sh` el instalador propone marcados esos grupos (y sin terminal los instala) e instala esas aplicaciones.

Se rellena sola: al acabar, el instalador guarda los grupos elegidos (en el menú o con `--groups`) y las aplicaciones que ya tenía el config más las que se piden. Las aplicaciones solo instaladas en la máquina no se añaden. No hay opción para quitar una aplicación: se quita editando el JSON a mano. Con `--no-config` y sin fichero, no se guarda nada.

Las claves de la raíz tienen que seguir en una línea cada una (`"clave": "valor"`), porque `human-markdown/lib/pre-commit` y `git-manager/lib/common.sh` las leen con `sed`. El instalador reescribe el JSON con el módulo `json` (4 espacios, mismo orden de claves, la clave nueva al final) solo si algo cambia. Si el JSON no es válido, avisa y para sin tocar nada.

El instalador propone como valores por defecto la plataforma que dice la URL de `origin`, la rama `develop` (si el repositorio no la tiene, la rama por defecto de `origin`), `agents_wiki` y `agents_plans`. Si falta una entrada, los skills usan `develop`, `agents_wiki` y `agents_plans`. El fichero se commitea en el proyecto.

## Wiki y planes

La wiki es una carpeta normal de Markdown que empieza solo con un `index.md` con el título, que crea el instalador: no hay plantilla. Cómo se lee y cómo se escribe lo dice el skill global `k-wiki`, y su descripción dice cuándo se usan, así que el `AGENTS.md` del proyecto no tiene que decir nada de la wiki. Los planes los escriben y aplican `do-plan` y `do-plan-aplicar`. En los dos, una ruta con `/` inicial parte de la raíz del repositorio. Cuando no queda ninguna tarea sin hacer, `do-plan-aplicar` deja `<plan>.aplicado.json` junto al plan con el tiempo y el gasto (tokens por modelo) de cada sesión, y los planes aplicados no se vuelven a proponer.

## Decisiones

- **El instalador es Python.** `lib/agent-kit-install.py` es Python 3.8+ sin dependencias, lanzado por `agent-kit-install.sh` (Linux y Git Bash) y `agent-kit-install.cmd` (Windows, en cmd y en PowerShell), para tener un solo código en Linux y Windows. Los lanzadores están en la raíz del kit, el código del instalador en `lib/` y sus tests en `bin/tests/` (el único `bin/` que queda: solo lleva los tests); el `.sh` conserva su nombre para que sigan valiendo los enlaces y la documentación. Al mover los lanzadores de `bin/` a la raíz, el instalador rehace los enlaces rotos y el hook `post-merge` que apuntaban a `bin/`: tras el `git pull` hay que lanzar una vez `<kit>/agent-kit-install.sh --update` en cada máquina. Se descartó un `.ps1` gemelo (dos instaladores que mantener iguales) y adaptar el bash a Git Bash (Python no depende de coreutils). También se descartó lanzarlo con un `.ps1`: PowerShell no ejecuta scripts por defecto sin `-ExecutionPolicy Bypass`, y desde cmd un `.ps1` no se lanza por su nombre, así que obligaba a tener además un `.cmd`.
- **Los programas se bajan de su web oficial a `~/.local`, no con `apt`.** No piden sudo, valen igual en el ordenador de la persona, en la VM de agent-sandbox y en un runner de GitHub, y el Node de `apt` suele ser antiguo. Con sudo solo van git, `python3-venv`, docker y `sbx`. Se descartó compilar `just` con `cargo`: tarda unos 2 minutos y obliga a instalar Rust.
- **La VM de agent-sandbox y agent-cloud preparan la máquina con el mismo instalador (`--only-tools`).** Así los programas de cada grupo se dicen en un solo sitio, y los proyectos no tienen que adaptar `agent-cloud-preparar`. No deja skills: en la VM se montan los de la persona, y en agent-cloud los pone `instalar-skills.sh`.
- **En cada herramienta, la raíz solo dice qué se lanza: la implementación va en `lib/`.** En la raíz del kit (el instalador) y en las de `agent-progress/`, `github/`, `git-manager/`, `agent-sandbox/`, `agent-cloud/` y `human-markdown/` solo están:
  - el comando: bash para Linux y Git Bash y, en las que también se lanzan desde PowerShell y cmd, un `.cmd`;
  - `README.md` y `AGENTS.md`;
  - `tests/`, `example/` y, en agent-cloud, `plantilla/` (lo que se copia a los proyectos).

  En la raíz del kit están además el `justfile`, `justfile.extension` y `scripts/`, donde los pone el skill `k-just` en todos los proyectos.

  Todo lo demás va en `lib/`, para que quien entra en la carpeta vea qué hace sin perderse en los detalles. Los comandos bash acaban siempre en `.sh`, y los `.cmd` llevan el mismo nombre sin `.sh` (`agent-kit-install.sh` y `agent-kit-install.cmd`). Los `.cmd` están en el repositorio y encuentran `lib\` con `%~dp0`; en `~/.local/bin` el instalador deja otro `.cmd`, mínimo, que los llama por su ruta absoluta, porque un `.cmd` enlazado no sabe dónde está el kit. Se descartó `src/` como nombre, porque no encaja con tests, ejemplos ni una app compilada.
- **En Windows se exige Git for Windows: los skills usan órdenes bash y van con la herramienta Bash.** Los SKILL.md, los hooks y los hooks de git del kit son bash, y Claude Code usa Git Bash para su herramienta Bash cuando está instalado. Cada SKILL.md con órdenes bash dice que en Windows van con esa herramienta. Se descartó que todas las órdenes valgan también en PowerShell (habría que mantener dos versiones de cada una y sus comillas) y usar solo Git Bash, sin `.cmd` ni PATH de usuario (desde PowerShell no habría comando `agent-kit-install`).
- **En Windows se exigen Modo de desarrollador y `core.symlinks=true`: los enlaces son simbólicos como en Linux.** Así el instalador, las comprobaciones y los enlaces del propio repositorio son el mismo código en los dos sistemas. El instalador lo comprueba al empezar y, si no se cumple, explica cómo activarlo y para. Se descartaron las junctions para los skills y la copia de los agentes (no están documentadas en Claude Code, y una copia no se ve al momento al editar el kit).
