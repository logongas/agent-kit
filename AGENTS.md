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
└── agent-kit-install.sh
software-factory/   → la Software Factory (ver software-factory/README.md)
human-markdown/     → la app del skill global human-markdown (ver human-markdown/README.md)
agent-progress/     → la app del skill global do-agent-progress (ver agent-progress/README.md)
```

Un grupo nuevo es una carpeta nueva en `skills/`, en `agents/` o en las dos. Un skill es una carpeta con su `SKILL.md`; un agente es un fichero `.md` (el `AGENTS.md` de una carpeta es su documentación, no un agente). Si un grupo está en las dos carpetas, el instalador lo pregunta una sola vez e instala sus skills y sus agentes.

- **Skills y agentes**: se **enlazan** (enlace simbólico). Si editas uno aquí, se ve en todos los proyectos al momento.
- **Requisitos**: si un skill o agente necesita algo instalado en el ordenador, se pone a su lado un `<nombre>.instalar.sh` (por ejemplo `skills/global/playwright-cli.instalar.sh`). El instalador lo lanza cada vez que enlaza ese skill o agente, así que tiene que comprobar si ya está instalado y no hacer nada en ese caso. Si falla, avisa y sigue.
- **De terceros**: el `AGENTS.md` de cada grupo dice de dónde salen y cómo se actualizan (Playwright en `agents/global/AGENTS.md`).
- **Software Factory**: el instalador también deja el comando `software-factory`. Baja el Engine de la última release de GitHub a `~/.local/share/software-factory/engine` (solo si hay una nueva) y enlaza en `~/.local/bin` el lanzador `software-factory/bin/software-factory`, que sin argumentos pregunta si se lanza una factoría guardada en `~/.config/software-factory/` o una nueva. `--sin-factory` lo salta. Cómo se usa, en `software-factory/README.md`.
- **human-markdown**: el instalador también deja el comando `human-markdown`, que usa el skill global del mismo nombre. La app compilada está en el repositorio (`human-markdown/app`, con sus dependencias de producción), así que no hay nada que bajar ni que publicar: el instalador enlaza en `~/.local/bin` el lanzador `human-markdown/bin/human-markdown` y pone un hook `pre-commit` que, en la rama principal, recompila `app/` cuando se commitea código de la app. `app/` no se edita a mano. `--sin-human-markdown` lo salta. Cómo se desarrolla, en `human-markdown/README.md`.
- **agent-progress**: el instalador también deja el comando `agent-progress`, que usa el skill global `do-agent-progress`. Copia la app de `agent-progress/` a `~/.local/share/agent-progress/app` (es Python: no hay releases) y enlaza en `~/.local/bin` el lanzador `agent-progress/bin/agent-progress`. `--sin-agent-progress` lo salta.

OpenCode lee `~/.claude/skills` y `.claude/skills`, así que no hay que configurar nada para los skills.

## Instalación (una vez por máquina)

```bash
git clone https://github.com/logongas/agent-kit.git ~/Documentos/desarrollo/agent-kit
ln -s ~/Documentos/desarrollo/agent-kit/bin/agent-kit-install.sh ~/bin/agent-kit-install.sh
agent-kit-install.sh --solo-global
```

## Uso

Desde la carpeta de un proyecto:

```bash
agent-kit-install.sh                               # pregunta grupos y agents.config.json
agent-kit-install.sh --grupos java                 # sin preguntar los grupos
agent-kit-install.sh --grupos ""                   # quita los grupos del proyecto
agent-kit-install.sh --no-config                   # no crea agents.config.json
```

Cada vez que se lanza:

1. Sincroniza `~/.claude/skills` con `skills/global/` y `~/.claude/agents` con `agents/global/`: añade los nuevos y quita los enlaces a los que ya no existen.
2. En el proyecto:
   - Enlaza en `./.claude/skills` y `./.claude/agents` los grupos elegidos, proponiendo marcados los que ya tiene, y quita los enlaces de los grupos desmarcados.
   - Añade los enlaces a `.git/info/exclude`, para que no entren en el git del proyecto.
3. Si el proyecto no tiene `agents.config.json`, pregunta sus valores y lo crea (ver abajo). Si ya lo tiene, no lo toca.
4. Si hay `agents.config.json`, crea las carpetas de la wiki (con un `index.md` inicial) y de los planes (con un `.gitkeep`) que dice, si no existen.

Al enlazar un skill o agente, lanza su `<nombre>.instalar.sh` si lo tiene.

Solo toca enlaces que apuntan al kit. Una carpeta o fichero real o un enlace a otro sitio con el mismo nombre se deja como está y se avisa.

Al lanzarse por primera vez instala un hook `post-merge` en el kit: después de cada `git pull` se resincronizan los globales solos. En los proyectos, los skills editados ya se ven al momento por el enlace. Solo hay que volver a lanzar el script en un proyecto cuando se añade o se borra un skill o agente de alguno de sus grupos.

## `agents.config.json`

Los skills necesitan en la raíz del proyecto un `agents.config.json` con, al menos, estos valores:

```json
{
    "repositorio": "gitlab",
    "ramaPrincipalDesarrollo": "develop",
    "wiki": "agents_wiki",
    "planes": "agents_plans"
}
```

- `repositorio`: `"github"` o `"gitlab"`.
- `ramaPrincipalDesarrollo`: rama donde acaba el trabajo y de la que salen las de los issues.
- `wiki`: carpeta de la wiki del proyecto.
- `planes`: carpeta de los planes.

El instalador propone como valores por defecto la plataforma que dice la URL de `origin`, `develop`, `agents_wiki` y `agents_plans`, que son también los que usan los skills si falta una entrada. El fichero se commitea en el proyecto.

## Wiki y planes

La wiki es una carpeta normal de Markdown que empieza solo con un `index.md` con el título, que crea el instalador: no hay plantilla. Cómo se lee y cómo se escribe lo dice el skill global `k-wiki`, y su descripción dice cuándo se usan, así que el `AGENTS.md` del proyecto no tiene que decir nada de la wiki. Los planes los escriben y aplican `do-plan` y `do-plan-aplicar`. En los dos, una ruta con `/` inicial parte de la raíz del repositorio. Al acabar bien, `do-plan-aplicar` deja `<plan>.aplicado.json` junto al plan con el tiempo de cada sesión, y los planes aplicados no se vuelven a proponer.
