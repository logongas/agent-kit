# agent-kit

Skills y herramientas para los agentes de IA ([Claude Code](https://claude.com/claude-code) y [OpenCode](https://opencode.ai)).

Los skills y los agentes se organizan en grupos (`global`, `java`, `angular`, `nestjs`…) y se **enlazan** con enlaces simbólicos en los proyectos: si se edita un skill aquí, se ve al momento en todos los proyectos que lo usan.

## Instalación

Descarga el kit y ejecuta el instalador:

```bash
git clone https://github.com/logongas/agent-kit.git
cd agent-kit
./bin/agent-kit-install.sh
```

La primera vez que se ejecuta, el instalador:

- Enlaza los skills globales en `~/.claude/skills` y los agentes globales en `~/.claude/agents`, e instala lo que necesiten en el ordenador (por ejemplo `playwright-cli`).
- Se añade a sí mismo al `PATH` (enlace en `~/.local/bin`), así que a partir de ahí se puede lanzar desde cualquier carpeta con `agent-kit-install.sh`. Si hace falta, abre una terminal nueva.
- Solo si se piden, instala la [Software Factory](software-factory/README.md) (`--con-factory`, comando `software-factory`) y [human-markdown](human-markdown/README.md) (`--con-human-markdown`, comando `human-markdown`, que usa el skill global del mismo nombre). Una vez instaladas se siguen actualizando solas cada vez que se lanza el instalador, también desde el hook `post-merge`.
- Instala un hook `post-merge` en el kit: después de cada `git pull` se resincronizan los skills globales solos.

### Windows

Todo funciona menos la Software Factory (se avisa, no se instala y se quita del config).

- **Requisitos:** Git for Windows, Modo de desarrollador (Configuración → Sistema → Para programadores), Python 3.8+ y, solo para human-markdown, node 20+.
- **Clonar:** `git clone -c core.symlinks=true -c core.longpaths=true https://github.com/logongas/agent-kit.git`
- **Instalar:** `powershell -ExecutionPolicy Bypass -File <kit>\bin\agent-kit-install.ps1 --solo-global`
- **Comandos:** quedan en `%USERPROFILE%\.local\bin` (`agent-kit-install.cmd`, `human-markdown.cmd` y los enlaces `agent-kit-install.sh` / `human-markdown` para Git Bash), que se añade al `Path` del usuario: abre una terminal nueva.
- **Skills:** sus órdenes son de bash y van con la herramienta Bash de Claude Code (Git Bash), no con PowerShell.

## Uso en un proyecto

Desde la carpeta del proyecto:

```bash
agent-kit-install.sh                               # pregunta grupos y agents.config.json
agent-kit-install.sh --grupos java                 # sin preguntar los grupos
agent-kit-install.sh --grupos ""                   # quita los grupos del proyecto
agent-kit-install.sh --no-config                   # no crea agents.config.json
agent-kit-install.sh --con-factory                 # instala también la Software Factory
agent-kit-install.sh --con-human-markdown          # instala también human-markdown
agent-kit-install.sh --solo-global                 # solo actualiza ~/.claude/skills y ~/.claude/agents
```

Cada vez que se lanza, el instalador:

1. Sincroniza `~/.claude/skills` con `skills/global/` y `~/.claude/agents` con `agents/global/`.
2. Si el proyecto no tiene `agents.config.json`, pregunta sus valores y lo crea (repositorio, rama principal, carpeta de la wiki y de los planes).
3. Enlaza en `./.claude/skills` y `./.claude/agents` los grupos elegidos y los añade a `.git/info/exclude`, para que no entren en el git del proyecto.
4. Guarda los grupos y las aplicaciones del proyecto en su `agents.config.json`.
5. Crea las carpetas de la wiki y de los planes si no existen.

Los grupos se eligen en un menú de texto: una lista numerada con los grupos marcados, y se escriben los números de los que se quieren, separados por espacios (Intro deja los marcados; `-` no deja ninguno). Salen marcados los grupos del `agents.config.json` del proyecto, no los ya enlazados.

### Qué lleva el proyecto

Los enlaces no se suben a git, así que el instalador guarda en el `agents.config.json` del proyecto (que sí se commitea) qué grupos y aplicaciones lleva, en la clave `"logongas/agent-kit"`:

```json
"logongas/agent-kit": {
    "grupos": ["java", "angular"],
    "aplicaciones": ["human-markdown"]
}
```

Al clonar el proyecto en otra máquina, basta lanzar `agent-kit-install.sh`: propone esos grupos marcados e instala esas aplicaciones. Sin terminal (o desde un script) instala directamente lo del config, y sin `agents.config.json` y sin `--grupos` no toca lo enlazado y avisa.

Se rellena sola con lo que se elige (menú o `--grupos`) y con `--con-factory` / `--con-human-markdown`. Para quitar una aplicación hay que editar el JSON a mano. La Software Factory en una máquina que no la admite se avisa, no se instala y se quita del config. `--solo-global` no lee ni escribe el config.

Solo toca enlaces que apuntan al kit: una carpeta o fichero real o un enlace a otro sitio con el mismo nombre se deja como está y se avisa.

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
├── agent-kit-install.py    → el instalador (Python 3.8+)
├── agent-kit-install.sh    → lanzador en Linux
└── agent-kit-install.ps1   → lanzador en Windows (PowerShell)
software-factory/   → la Software Factory
human-markdown/     → la app del skill global human-markdown
```

Un grupo nuevo es una carpeta nueva en `skills/`, en `agents/` o en las dos (se pregunta una sola vez); un skill es una carpeta con su `SKILL.md` y un agente, un fichero `.md`. Si un skill o agente necesita algo instalado en el ordenador, se pone a su lado un `<nombre>.instalar.py`, que el instalador lanza al enlazarlo. Tras añadir o borrar un skill o agente de un grupo, vuelve a lanzar el instalador en los proyectos que lo usan.
