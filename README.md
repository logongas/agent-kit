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
- Baja e instala la [Software Factory](software-factory/README.md) (comando `software-factory`) y [human-markdown](human-markdown/README.md) (comando `human-markdown`, que usa el skill global del mismo nombre). `--sin-factory` y `--sin-human-markdown` los saltan.
- Instala un hook `post-merge` en el kit: después de cada `git pull` se resincronizan los skills globales solos.

## Uso en un proyecto

Desde la carpeta del proyecto:

```bash
agent-kit-install.sh                               # pregunta grupos y agents.config.json
agent-kit-install.sh --grupos java                 # sin preguntar los grupos
agent-kit-install.sh --grupos ""                   # quita los grupos del proyecto
agent-kit-install.sh --no-config                   # no crea agents.config.json
agent-kit-install.sh --solo-global                 # solo actualiza ~/.claude/skills y ~/.claude/agents
```

Cada vez que se lanza, el instalador:

1. Sincroniza `~/.claude/skills` con `skills/global/` y `~/.claude/agents` con `agents/global/`.
2. Enlaza en `./.claude/skills` y `./.claude/agents` los grupos elegidos y los añade a `.git/info/exclude`, para que no entren en el git del proyecto.
3. Si no tiene `agents.config.json`, pregunta sus valores y lo crea (repositorio, rama principal, carpeta de la wiki y de los planes).
4. Crea las carpetas de la wiki y de los planes si no existen.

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
└── agent-kit-install.sh
software-factory/   → la Software Factory
human-markdown/     → la app del skill global human-markdown
```

Un grupo nuevo es una carpeta nueva en `skills/`, en `agents/` o en las dos (se pregunta una sola vez); un skill es una carpeta con su `SKILL.md` y un agente, un fichero `.md`. Si un skill o agente necesita algo instalado en el ordenador, se pone a su lado un `<nombre>.instalar.sh`, que el instalador lanza al enlazarlo. Tras añadir o borrar un skill o agente de un grupo, vuelve a lanzar el instalador en los proyectos que lo usan.
