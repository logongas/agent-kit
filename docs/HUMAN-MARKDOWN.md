# human-markdown

human-markdown es una app en el navegador para que revises la especificación (`spec.md`) que escribe el agente y le pidas cambios. Recorres lo que el agente ha escrito, y cuando algo no te convence se lo pides desde la propia app: la petición le llega al agente, que corrige el `spec.md` y la app se actualiza sola.

Lo normal es que no la lances tú: la usa el agente con el skill global `k-human-markdown`, también desde `/do-plan` cuando escribe una especificación. Al acabar, te da la URL para que abras la revisión en tu navegador.

## Requisitos

- `node` 20 o posterior.
- `herdr`: por él le llegan al agente las peticiones que haces desde la app.

Si faltan, los instala el instalador al pedir human-markdown. En Windows, `herdr` se instala a mano.

## Cómo se instala

```bash
agent-kit-install.sh --human-markdown
```

Deja el comando `human-markdown.sh` en `~/.local/bin`. La app ya viene compilada en el kit, así que de ella no se baja nada. Una vez instalada, se actualiza sola cada vez que se lanza el instalador (también después de un `git pull` del kit), sin volver a pasar `--human-markdown`. En Windows, el instalador es `agent-kit-install` en vez de `agent-kit-install.sh`, y además de `human-markdown.sh` (para Git Bash) deja `human-markdown.cmd`, para PowerShell y cmd.

## Todo lo demás

Cómo se usa a mano, cómo se desarrolla la app y cómo se compila están en [`human-markdown/README.md`](../human-markdown/README.md).

Vuelve al [`README.md`](../README.md).
