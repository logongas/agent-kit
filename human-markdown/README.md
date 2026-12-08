# human-markdown

App en el navegador para que una persona revise la especificación (`spec.md`) que escribe un agente
(Claude Code en herdr) y le pida cambios sobre cualquier artefacto. La usa el
agente con el skill global [`human-markdown`](../skills/global/human-markdown/SKILL.md): genera
`spec.json` a partir de `spec.md`, levanta la app y le da la URL a la persona. Las peticiones que hace
la persona desde la app le llegan al agente por herdr como mensajes que empiezan por
`[human-markdown]`.

| Parte | Dónde | Qué hace |
| --- | --- | --- |
| **Back** | [`back/`](back/), NestJS | El CLI (`build`, `start`, `stop`) y el servidor que sirve el front y la API, y que manda las peticiones al agente con herdr |
| **Front** | [`front/`](front/), Angular | La app que usa la persona. Se compila en `back/public` y la sirve el back |
| **Lanzador** | [`bin/human-markdown`](bin/human-markdown) | La orden `human-markdown`, que lanza el CLI de la app instalada |
| **Skill** | [`/skills/global/human-markdown/`](../skills/global/human-markdown/SKILL.md) | Le dice al agente cuándo y cómo usar la app |

Cómo funciona por dentro, en la [wiki del kit](../agents_wiki/index.md#human-markdown).

## Instalar

Lo instala `agent-kit-install.sh` (con `--sin-human-markdown` no lo toca), junto con los skills globales:

- **La app compilada**: baja la última release `hm-v*` del kit a `~/.local/share/human-markdown/app`,
  solo si no es la que tiene.
- **La orden `human-markdown`**: un enlace en `~/.local/bin` a [`bin/human-markdown`](bin/human-markdown).
- **Avisos** si falta `node` (20 o posterior) o `herdr`. No los instala.

Para actualizar basta con `git pull` en el kit: el hook `post-merge` vuelve a lanzar el instalador. Un
servidor ya arrancado sigue con la versión vieja hasta que se para.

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

Para probar la app compilada en el kit sin publicar una release:
`HUMAN_MARKDOWN_APP=<kit>/human-markdown human-markdown ...`.

Para ir viendo los cambios en la app instalada mientras se usa, el skill del proyecto
[`do-human-markdown-desarrollar`](../.claude/skills/do-human-markdown-desarrollar/SKILL.md) dice cómo
compilar el front y copiarlo a `~/.local/share/human-markdown/app/back/public/browser/`.

## Publicar una versión

```bash
git tag hm-v0.2.0 && git push origin hm-v0.2.0
```

El workflow [`release-human-markdown.yml`](../.github/workflows/release-human-markdown.yml) compila,
pasa los tests del back y publica `human-markdown.tar.gz`. La release no se marca como «latest»,
que es siempre la del Engine de la Software Factory (etiquetas `vX.Y.Z`).
