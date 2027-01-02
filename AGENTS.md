# agent-kit

Skills y herramientas para los agentes de IA (Claude Code y OpenCode), y el instalador que los deja en la máquina de la persona y en cada proyecto.

## Antes de cambiar algo

Cómo funciona cada parte y por qué es así está en `agents_wiki/<carpeta>/`. Antes de proponer o hacer un cambio en una carpeta, lee su `ADR.md`: dice lo que se decidió y lo que se descartó. Si lo que se pide choca con una decisión, dilo.

Cuando la carpeta de la wiki no se llama igual:

| Qué se cambia | Carpeta en `agents_wiki/` |
|---|---|
| `lib/`, `agent-kit-install.sh`, `agent-kit-install.cmd` y `bin/tests/` | `instalador/` |
| `human-markdown/` y el skill `k-human-markdown` | `human-markdown/comun/`, `human-markdown/back/` y `human-markdown/front/` |
| Los skills de planes (`do-pensar`, `do-plan` y `do-plan-aplicar`) | `planes/` |
| Los skills de e2e (`k-test-e2e` y `do-test-e2e-*`) | `test-e2e/` |
| Los skills de issues (`do-git-*`) | `git-manager/` |
| El skill `do-agent-progress` | `agent-progress/` |
| `.github/workflows/` | `agent-cloud/` |
| Lo general: qué va en cada carpeta, los README | `comun/` |

Todas las páginas están en `agents_wiki/index.md`.

## Carpetas

```
agent-kit-install.sh    → lanza el instalador en Linux y Git Bash
agent-kit-install.cmd   → lanza el instalador en Windows (cmd y PowerShell)
lib/                    → el código del instalador (agent-kit-install.py)
skills/
├── global/             → enlazados en ~/.claude/skills (todos los proyectos)
├── java/               → enlazados en ./.claude/skills del proyecto que los elija
├── angular/
└── nestjs/
agents/
└── global/             → enlazados en ~/.claude/agents (ahora no hay ninguno)
human-markdown/         → la app del skill k-human-markdown y su comando; lib/app/ es la app compilada y no se edita a mano
human-code/             → un visor de los cambios de una rama; en construcción
agent-progress/         → el comando agent-progress.sh, del skill do-agent-progress: el progreso de un plan
github/                 → github-issue.sh y github-kanban.sh: los issues y los kanban de GitHub
git-manager/            → git-manager.sh, el git de las ramas de issue, y git-clone.sh, clonar con una carpeta por rama
agent-sandbox/          → agent-sandbox.sh: un agente en una VM de sbx
agent-cloud/            → agent-cloud.sh: un agente en GitHub Actions, y la plantilla para los proyectos
.github/workflows/      → los workflows de agent-cloud, que usan los proyectos
justfile                → las recetas para compilar y probar; las que no son del contrato de k-just, en justfile.extension
scripts/                → el código de cada receta
bin/
├── tests/              → los tests del instalador (vm/, en máquinas virtuales)
└── capturas/           → capturas.py, que rehace los PNG de img/
img/                    → las capturas de los README
agents_wiki/            → la wiki: todo lo interno
agents_plans/           → los planes
```

Los skills se enlazan, no se copian: al cambiar uno aquí, cambia al momento en todos los proyectos. Los de terceros no se editan (`agents_wiki/skills-de-terceros.md`).

## Compilar y probar

Se compila y se prueba con `just`, desde la raíz: `just build`, `just test-offline-fast` y `just test-offline-slow`. Qué lleva cada receta y cuánto tarda, en `agents_wiki/index.md`.

## Documentación

- Los `README.md` son solo para el usuario: cómo se instala y se usa. No existen donde no hay nada para él.
- Lo interno va en `agents_wiki/`: cómo está hecho, por qué es así y cómo se prueba. Si un cambio deja desfasada una página, se corrige con él.
