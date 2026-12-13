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
bin/
├── agent-kit-install.py    → el instalador (Python 3.8+, sin dependencias)
├── agent-kit-install.sh    → lanzador en Linux: busca python y lanza el .py
├── agent-kit-install.ps1   → lanzador en Windows
└── test_agent_kit_install.py   → tests del instalador (python3 -m unittest)
software-factory/   → la Software Factory (ver software-factory/README.md)
human-markdown/     → la app del skill global k-human-markdown (ver human-markdown/README.md)
agent-progress/     → la app y el comando agent-progress, del skill global do-agent-progress (ver agent-progress/README.md)
github/             → órdenes github-issue.sh y github-kanban.sh (ver github/README.md)
agent-sandbox/      → la orden agent-sandbox.sh: un agente en una VM de sbx (ver agent-sandbox/README.md)
README.md           → uso de los skills y flujo de trabajo (para quien usa el kit)
INSTALACION.md      → instalación del kit, instalador, Windows y agents.config.json
SOFTWARE-FACTORY.md → la Software Factory contada para quien usa el kit
HUMAN-MARKDOWN.md   → human-markdown contado para quien usa el kit
AGENT-SANDBOX.md    → agent-sandbox contado para quien usa el kit
```

Un grupo nuevo es una carpeta nueva en `skills/`, en `agents/` o en las dos. Un skill es una carpeta con su `SKILL.md`; un agente es un fichero `.md` (el `AGENTS.md` de una carpeta es su documentación, no un agente). Si un grupo está en las dos carpetas, el instalador lo pregunta una sola vez e instala sus skills y sus agentes.

- **Skills y agentes**: se **enlazan** (enlace simbólico). Si editas uno aquí, se ve en todos los proyectos al momento.
- **Requisitos**: si un skill o agente necesita algo instalado en el ordenador, se pone a su lado un `<nombre>.instalar.py` (por ejemplo `skills/global/playwright-cli.instalar.py`). El instalador lo lanza, con el mismo python con el que corre él, cada vez que enlaza ese skill o agente, así que tiene que comprobar si ya está instalado y no hacer nada en ese caso. Si falla, avisa y sigue.
- **De terceros**: el `AGENTS.md` de cada grupo dice de dónde salen y cómo se actualizan (Playwright en `agents/global/AGENTS.md`).
- **Software Factory**: solo con `--con-factory`, el instalador deja el comando `software-factory`. Baja el Engine de la última release de GitHub a `~/.local/share/software-factory/engine` (solo si hay una nueva) y enlaza en `~/.local/bin` el lanzador `software-factory/bin/software-factory`, que sin argumentos pregunta si se lanza una factoría guardada en `~/.config/software-factory/` o una nueva. Una vez instalada (su lanzador en `~/.local/bin` apunta al kit) se sigue actualizando sola cada vez que se lanza el instalador, también con `--solo-global` y desde el hook `post-merge`, sin necesidad de `--con-factory`. Cómo se usa, en `software-factory/README.md`.
- **human-markdown**: solo con `--con-human-markdown`, el instalador deja el comando `human-markdown`, que usa el skill global `k-human-markdown`. La app compilada está en el repositorio (`human-markdown/app`, con sus dependencias de producción), así que no hay nada que bajar ni que publicar: el instalador enlaza en `~/.local/bin` el lanzador `human-markdown/bin/human-markdown` y pone un hook `pre-commit` que, en la rama principal, recompila `app/` cuando se commitea código de la app. `app/` no se edita a mano. Una vez instalado (su lanzador en `~/.local/bin` apunta al kit) se sigue actualizando solo, también con `--solo-global` y desde el hook `post-merge`, sin necesidad de `--con-human-markdown`. Cómo se desarrolla, en `human-markdown/README.md`.
- **agent-sandbox**: solo con `--con-agent-sandbox`, el instalador deja el comando `agent-sandbox.sh`, que ejecuta Claude Code u OpenCode en una VM de sbx sobre un proyecto (código en `agent-sandbox/`, uso en `AGENT-SANDBOX.md`). No hay nada que bajar: el instalador enlaza en `~/.local/bin` el lanzador `agent-sandbox/bin/agent-sandbox.sh` y avisa de lo que falte en la máquina (`/dev/kvm`, docker, `sbx`, python 3.10 o posterior) y de que hay que lanzar `agent-sandbox.sh setup`. Solo en Linux x86_64: en otra máquina se avisa y no se instala. Una vez instalado (su lanzador en `~/.local/bin` apunta al kit) se sigue actualizando solo, también con `--solo-global` y desde el hook `post-merge`, sin necesidad de `--con-agent-sandbox`. Es de la máquina, no del proyecto: **nunca se guarda en `agents.config.json`**; si alguien lo pone a mano en `aplicaciones`, se instala igual, se avisa y se quita del config.
- **agent-progress**: la app del skill global `do-agent-progress` y el comando `agent-progress` viven en su carpeta `agent-progress/` (ver su `README.md`). El instalador deja siempre el comando, también con `--solo-global` y desde el hook `post-merge`, sin `--con-*` ni entrada en `agents.config.json`: enlaza en `~/.local/bin` el lanzador `agent-progress/bin/agent-progress` (en Windows, además `agent-progress.cmd`) y crea el venv con Rich en `${XDG_DATA_HOME:-~/.local/share}/agent-progress/venv` solo si falta o está roto (si falla, avisa y sigue; en Debian y Ubuntu hace falta `python3-venv`). El comando siempre abre una ventana de terminal nueva (la abre `ventana.py`) y nunca instala nada; el skill solo elige el plan y lo lanza.

OpenCode lee `~/.claude/skills` y `.claude/skills`, así que no hay que configurar nada para los skills.

## Instalación (una vez por máquina)

```bash
git clone https://github.com/logongas/agent-kit.git ~/Documentos/desarrollo/agent-kit
ln -s ~/Documentos/desarrollo/agent-kit/bin/agent-kit-install.sh ~/bin/agent-kit-install.sh
agent-kit-install.sh --solo-global
```

## Windows

Todo el kit funciona en Windows menos la Software Factory y agent-sandbox.

- **Requisitos**:
  - Git for Windows (da Git Bash).
  - Modo de desarrollador (Configuración → Sistema → Para programadores), para crear enlaces simbólicos.
  - Python 3.8 o posterior.
  - node 20 o posterior, solo si se usa human-markdown.
- **Clonar**, con enlaces simbólicos y rutas largas (`human-markdown/app` lleva miles de ficheros en `node_modules`):

  ```powershell
  git clone -c core.symlinks=true -c core.longpaths=true https://github.com/logongas/agent-kit.git
  ```

- **Instalar** (una vez por máquina):

  ```powershell
  powershell -ExecutionPolicy Bypass -File <kit>\bin\agent-kit-install.ps1 --solo-global
  ```

  `agent-kit-install.ps1` busca un python 3.8 o posterior (`python3`, `python` o `py`) y lanza `agent-kit-install.py`. Antes de hacer nada, el instalador comprueba que se pueden crear enlaces simbólicos y que el kit tiene `core.symlinks=true` (y que sus enlaces son enlaces); si no, explica cómo arreglarlo y para. Solo avisa si falta `core.longpaths`.
- **Comandos**: quedan en `%USERPROFILE%\.local\bin`: `agent-kit-install.cmd`, `agent-progress.cmd` y `human-markdown.cmd` (este solo si se instala human-markdown), para PowerShell y cmd, más los enlaces `agent-kit-install.sh`, `agent-progress` y `human-markdown` para Git Bash. Esa carpeta se añade al `Path` del usuario (`HKCU\Environment`), así que hay que abrir una terminal nueva. No se toca `~/.bashrc`.
- **Qué no funciona**: la Software Factory y agent-sandbox. Si la Software Factory está pedida (`--con-factory` o en el config), se avisa, no se instala y se quita del config. Con `--con-agent-sandbox` (o si está en el config, de donde se quita siempre) se avisa y no se instala.
- **Órdenes de los skills**: son de bash, así que en Windows van con la herramienta Bash de Claude Code (Git Bash), no con PowerShell. Cada skill con órdenes bash lo dice al principio. Los hooks de git del kit (`post-merge`, `pre-commit`) los lanza Git for Windows con su `sh`.
- **Python**: las órdenes de los skills buscan `python3`, `python` o `py`. `.gitattributes` fuerza LF en todo el repositorio (menos `human-markdown/app`) para que los scripts de bash no lleguen con CRLF.

## Uso

Desde la carpeta de un proyecto:

```bash
agent-kit-install.sh                               # pregunta grupos y agents.config.json
agent-kit-install.sh --grupos java                 # sin preguntar los grupos
agent-kit-install.sh --grupos ""                   # quita los grupos del proyecto
agent-kit-install.sh --no-config                   # no crea agents.config.json
agent-kit-install.sh --con-factory                 # instala también la Software Factory
agent-kit-install.sh --con-human-markdown          # instala también human-markdown
agent-kit-install.sh --con-agent-sandbox           # instala también agent-sandbox (solo Linux x86_64)
```

`agent-kit-install.sh` solo busca un python 3.8 o posterior (`python3`, `python` o `py`) y lanza `agent-kit-install.py` con los mismos argumentos; en Windows lo hace `agent-kit-install.ps1`.

Los grupos se eligen en un menú de texto, igual en todos los sistemas: una lista numerada con los grupos marcados (`N) [x] grupo — 3 skills, 1 agente`). Se escriben los números de los que se quieren, separados por espacios; Intro deja los marcados como están y `-` no deja ninguno. Los grupos salen marcados según el `agents.config.json` del proyecto (clave `"logongas/agent-kit"`, ver abajo); los enlaces ya hechos no cuentan, así que un proyecto sin la clave sale todo desmarcado. Sin terminal no pregunta: con `--grupos` instala esos; sin `--grupos` instala exactamente los del config. Si el proyecto no tiene `agents.config.json`, sin terminal y sin `--grupos` no toca lo enlazado y avisa. `--solo-global` no lee ni escribe el config.

Cada vez que se lanza:

1. Sincroniza `~/.claude/skills` con `skills/global/` y `~/.claude/agents` con `agents/global/`: añade los nuevos y quita los enlaces a los que ya no existen.
2. En el proyecto (antes de nada pregunta «¿Instalar también los skills y agentes de proyecto en <carpeta>?», por defecto sí; si dices que no, solo quedan los globales. No pregunta con `--grupos`, sin terminal ni en `$HOME`):
   - Si no tiene `agents.config.json`, pregunta sus valores y lo crea (ver abajo). Si ya lo tiene, no lo toca. Va antes del menú para que un proyecto nuevo guarde sus grupos en la misma ejecución.
   - Instala las aplicaciones del config, las de `--con-*` y las ya instaladas en la máquina.
   - Enlaza en `./.claude/skills` y `./.claude/agents` los grupos elegidos (los del config marcados en el menú) y quita los enlaces de los grupos no elegidos.
   - Añade los enlaces al `.gitignore` de la raíz del repositorio (en un bloque entre marcas), para que no entren en el git del proyecto; hay que commitear ese `.gitignore`. Si una versión anterior los dejó en `.git/info/exclude`, quita esa entrada.
   - Guarda los grupos elegidos y las aplicaciones en `agents.config.json`.
3. Si hay `agents.config.json`, crea las carpetas de la wiki (con un `index.md` inicial) y de los planes (con un `.gitkeep`) que dice, si no existen.

Al enlazar un skill o agente, lanza su `<nombre>.instalar.py` si lo tiene.

Solo toca enlaces que apuntan al kit. Una carpeta o fichero real o un enlace a otro sitio con el mismo nombre se deja como está y se avisa.

Al lanzarse por primera vez instala un hook `post-merge` en el kit: después de cada `git pull` se resincronizan los globales solos. En los proyectos, los skills editados ya se ven al momento por el enlace. Solo hay que volver a lanzar el script en un proyecto cuando se añade o se borra un skill o agente de alguno de sus grupos.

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
  - `aplicaciones`: `human-markdown` y/o `software-factory`.

Los enlaces de los grupos no se suben a git (van en el `.gitignore` del proyecto, porque son enlaces a rutas de cada máquina), así que esta clave es lo que dice qué lleva el proyecto cuando se clona en otra máquina: al lanzar `agent-kit-install.sh` el instalador propone marcados esos grupos (y sin terminal los instala) e instala esas aplicaciones.

Se rellena sola: al acabar, el instalador guarda los grupos elegidos (en el menú o con `--grupos`) y las aplicaciones que ya tenía el config más las de `--con-*`. Las aplicaciones solo instaladas en la máquina no se añaden. No hay opción para quitar una aplicación: se quita editando el JSON a mano. Con `--no-config` y sin fichero, no se guarda nada. Si la Software Factory está pedida (config o `--con-factory`) en una máquina que no la admite (Windows o Linux que no es x86_64), se avisa, no se instala y se quita del config.

Las claves de la raíz tienen que seguir en una línea cada una (`"clave": "valor"`), porque `human-markdown/bin/pre-commit` y `software-factory/bin/software-factory` las leen con `sed`. El instalador reescribe el JSON con el módulo `json` (4 espacios, mismo orden de claves, la clave nueva al final) solo si algo cambia. Si el JSON no es válido, avisa y para sin tocar nada.

El instalador propone como valores por defecto la plataforma que dice la URL de `origin`, `develop`, `agents_wiki` y `agents_plans`, que son también los que usan los skills si falta una entrada. El fichero se commitea en el proyecto.

## Wiki y planes

La wiki es una carpeta normal de Markdown que empieza solo con un `index.md` con el título, que crea el instalador: no hay plantilla. Cómo se lee y cómo se escribe lo dice el skill global `k-wiki`, y su descripción dice cuándo se usan, así que el `AGENTS.md` del proyecto no tiene que decir nada de la wiki. Los planes los escriben y aplican `do-plan` y `do-plan-aplicar`. En los dos, una ruta con `/` inicial parte de la raíz del repositorio. Al acabar bien, `do-plan-aplicar` deja `<plan>.aplicado.json` junto al plan con el tiempo de cada sesión, y los planes aplicados no se vuelven a proponer.

## Decisiones

- **El instalador es Python.** `bin/agent-kit-install.py` es Python 3.8+ sin dependencias, lanzado por `agent-kit-install.sh` y `agent-kit-install.ps1`, para tener un solo código en Linux y Windows. El `.sh` conserva su nombre para que sigan valiendo los enlaces, el hook `post-merge` y la documentación. Se descartó un `.ps1` gemelo (dos instaladores que mantener iguales) y adaptar el bash a Git Bash (Python no depende de coreutils).
- **En Windows se exige Git for Windows: los skills usan órdenes bash y van con la herramienta Bash.** Los SKILL.md, los hooks y los hooks de git del kit son bash, y Claude Code usa Git Bash para su herramienta Bash cuando está instalado. Cada SKILL.md con órdenes bash dice que en Windows van con esa herramienta. Se descartó que todas las órdenes valgan también en PowerShell (habría que mantener dos versiones de cada una y sus comillas) y usar solo Git Bash, sin `.cmd` ni PATH de usuario (desde PowerShell no habría comando `agent-kit-install`).
- **En Windows se exigen Modo de desarrollador y `core.symlinks=true`: los enlaces son simbólicos como en Linux.** Así el instalador, las comprobaciones y los enlaces del propio repositorio son el mismo código en los dos sistemas. El instalador lo comprueba al empezar y, si no se cumple, explica cómo activarlo y para. Se descartaron las junctions para los skills y la copia de los agentes (no están documentadas en Claude Code, y una copia no se ve al momento al editar el kit).
