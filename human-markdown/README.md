# human-markdown

App en el navegador para que una persona revise la especificación (`spec.md`) que escribe un agente
(Claude Code en herdr) y le pida cambios sobre cualquier artefacto. La usa el
agente con el skill global [`k-human-markdown`](../skills/global/k-human-markdown/SKILL.md): genera
`spec.json` a partir de `spec.md`, levanta la app y le da la URL a la persona. Las peticiones que hace
la persona desde la app le llegan al agente por herdr como mensajes que empiezan por
`[human-markdown]`.

| Parte | Dónde | Qué hace |
| --- | --- | --- |
| **Back** | [`lib/back/`](lib/back/), NestJS | El CLI (`build`, `start`, `stop`) y el servidor que sirve el front y la API, y que manda las peticiones al agente con herdr |
| **Front** | [`lib/front/`](lib/front/), Angular | La app que usa la persona. Se compila en `lib/back/public` y la sirve el back |
| **Lanzador** | [`human-markdown.sh`](human-markdown.sh) y [`human-markdown.cmd`](human-markdown.cmd) | La orden que lanza el CLI de la app compilada: `human-markdown.sh` en Linux y Git Bash, `human-markdown.cmd` en Windows (PowerShell y cmd) |
| **App compilada** | `lib/app/`, en git | Lo que se usa: back y front compilados y las dependencias de producción. No se edita a mano |
| **Skill** | [`/skills/global/k-human-markdown/`](../skills/global/k-human-markdown/SKILL.md) | Le dice al agente cuándo y cómo usar la app |

Cómo funciona por dentro, en la [wiki del kit](../agents_wiki/index.md#human-markdown).

## Instalar

Lo instala `agent-kit-install.sh --con-human-markdown`; una vez instalado, se sigue actualizando solo cada
vez que se lanza el instalador:

- **La orden `human-markdown.sh`**: un enlace en `~/.local/bin` a [`human-markdown.sh`](human-markdown.sh),
  que usa la app compilada de [`lib/app/`](lib/app/). No se baja ni se copia nada.
- **En Windows**, además, `human-markdown.cmd` en `%USERPROFILE%\.local\bin`, para PowerShell y cmd: llama
  al [`human-markdown.cmd`](human-markdown.cmd) del kit.
- **El hook `pre-commit`** del kit (ver «Compilar la app»).
- **Avisos** si falta `node` (20 o posterior) o `herdr`. No los instala.

Para actualizar basta con `git pull` en el kit. Un servidor ya arrancado sigue con el back que cargó
hasta que se para.

## Usar

Lo normal es que lo haga el agente, siguiendo el skill. A mano:

```bash
human-markdown.sh build --spec <carpeta>/spec.json                              # spec.md → spec.json
human-markdown.sh start --spec <carpeta>/spec.json --panel "$HERDR_PANE_ID"     # imprime la URL
human-markdown.sh stop  --spec <carpeta>/spec.json
```

En PowerShell y cmd son las mismas, con `human-markdown.cmd`.

## Desarrollar

```bash
(cd human-markdown/lib/back  && pnpm install --frozen-lockfile && pnpm run build && pnpm test && pnpm run test:e2e)
(cd human-markdown/lib/front && pnpm install --frozen-lockfile && pnpm exec ng build && pnpm exec ng test --watch=false)
```

Con `just`, desde la raíz del kit: `just build` instala las dependencias y compila los dos, `just test-offline-fast` pasa
los tests del back y del front (con los rápidos del resto del kit) y `just test-offline-slow`, los e2e del back.

Eso compila en `lib/back/dist` y `lib/back/public`, que no están en git. Para usar lo compilado ahí en vez
de `lib/app/`: `HUMAN_MARKDOWN_APP=<kit>/human-markdown/lib human-markdown.sh ...`.

Para ir viendo los cambios mientras se usa la app, el skill del proyecto
[`do-human-markdown-desarrollar`](../.claude/skills/do-human-markdown-desarrollar/SKILL.md).

## Compilar la app

No hay releases: lo que se usa es [`lib/app/`](lib/app/), que está en git. Al commitear en `master` cambios
de `lib/back/` o `lib/front/`, el hook [`lib/pre-commit`](lib/pre-commit) compila lo que se commitea, pasa
los tests del back y mete `lib/app/` en el mismo commit; si algo falla, no hay commit.

En las demás ramas no hace nada, para que `lib/app/` no dé conflictos al juntarlas. El hook tampoco se
lanza en un `git pull` o un `git rebase`: si después de uno `lib/app/` se ha quedado atrás, se compila a
mano y se commitea:

```bash
human-markdown/lib/compilar-app
```
