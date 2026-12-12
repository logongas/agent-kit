# human-markdown

App en el navegador para que una persona revise la especificación (`spec.md`) que escribe un agente
(Claude Code en herdr) y le pida cambios sobre cualquier artefacto. La usa el
agente con el skill global [`k-human-markdown`](../skills/global/k-human-markdown/SKILL.md): genera
`spec.json` a partir de `spec.md`, levanta la app y le da la URL a la persona. Las peticiones que hace
la persona desde la app le llegan al agente por herdr como mensajes que empiezan por
`[human-markdown]`.

| Parte | Dónde | Qué hace |
| --- | --- | --- |
| **Back** | [`back/`](back/), NestJS | El CLI (`build`, `start`, `stop`) y el servidor que sirve el front y la API, y que manda las peticiones al agente con herdr |
| **Front** | [`front/`](front/), Angular | La app que usa la persona. Se compila en `back/public` y la sirve el back |
| **Lanzador** | [`bin/human-markdown`](bin/human-markdown) | La orden `human-markdown`, que lanza el CLI de la app compilada |
| **App compilada** | `app/`, en git | Lo que se usa: back y front compilados y las dependencias de producción. No se edita a mano |
| **Skill** | [`/skills/global/k-human-markdown/`](../skills/global/k-human-markdown/SKILL.md) | Le dice al agente cuándo y cómo usar la app |

Cómo funciona por dentro, en la [wiki del kit](../agents_wiki/index.md#human-markdown).

## Instalar

Lo instala `agent-kit-install.sh` (con `--sin-human-markdown` no lo toca), junto con los skills globales:

- **La orden `human-markdown`**: un enlace en `~/.local/bin` a [`bin/human-markdown`](bin/human-markdown),
  que usa la app compilada de [`app/`](app/). No se baja ni se copia nada.
- **El hook `pre-commit`** del kit (ver «Compilar la app»).
- **Avisos** si falta `node` (20 o posterior) o `herdr`. No los instala.

Para actualizar basta con `git pull` en el kit. Un servidor ya arrancado sigue con el back que cargó
hasta que se para.

## Usar

Lo normal es que lo haga el agente, siguiendo el skill. A mano:

```bash
human-markdown build --spec <carpeta>/spec.json                              # spec.md → spec.json
human-markdown start --spec <carpeta>/spec.json --panel "$HERDR_PANE_ID"     # imprime la URL
human-markdown stop  --spec <carpeta>/spec.json
```

## Desarrollar

```bash
cd human-markdown/back  && npm ci && npm run build && npm test && npm run test:e2e
cd human-markdown/front && npm ci && npx ng build && npx ng test --watch=false
```

Eso compila en `back/dist` y `back/public`, que no están en git. Para usar lo compilado ahí en vez de
`app/`: `HUMAN_MARKDOWN_APP=<kit>/human-markdown human-markdown ...`.

Para ir viendo los cambios mientras se usa la app, el skill del proyecto
[`do-human-markdown-desarrollar`](../.claude/skills/do-human-markdown-desarrollar/SKILL.md).

## Compilar la app

No hay releases: lo que se usa es [`app/`](app/), que está en git. Al commitear en `master` cambios
de `back/` o `front/`, el hook [`bin/pre-commit`](bin/pre-commit) compila lo que se commitea, pasa
los tests del back y mete `app/` en el mismo commit; si algo falla, no hay commit.

En las demás ramas no hace nada, para que `app/` no dé conflictos al juntarlas. El hook tampoco se
lanza en un `git pull` o un `git rebase`: si después de uno `app/` se ha quedado atrás, se compila a
mano y se commitea:

```bash
human-markdown/bin/compilar-app
```
