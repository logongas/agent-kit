---
description: Fase 3 - github con github-issue.sh y github-kanban.sh en la raíz, common.sh en lib/ y tests/ al lado; el instalador los enlaza siempre en ~/.local/bin y avisa si falta gh.
---

# Fase 3 · github

Deja `github/` con la estructura nueva:
- en la raíz, `github-issue.sh`, `github-kanban.sh`, `README.md` y `tests/`;
- en `lib/`, `common.sh`.

El instalador enlaza siempre las dos órdenes en `~/.local/bin`, como agent-progress.

- [✅] Mover con `git mv` `github/bin/github-issue.sh` y `github/bin/github-kanban.sh` a `github/`
  (y quitar `bin/`). `github/lib/common.sh` ya está en su sitio.
  - En los dos `.sh` (l. 11 y l. 18), `root` pasa a ser la carpeta del script real:
    `root="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"`. El `source "$root/lib/common.sh"`
    se queda igual.
  - Actualizar el comentario de `lib/common.sh:7-9`, que describe esa convención.
  - En los tests:
    - `tests/fakegh.py:36-38`: `BIN_DIR` (o como se llame) es la carpeta de `github/`.
    - `tests/e2e.sh:77-78`: `$here/../github-issue.sh` y `$here/../github-kanban.sh`.
    - `tests/test_common.py:715-717` y `tests/fakes/common-driver.sh:29,33`: comprobar que siguen
      llegando a `github/lib/common.sh`.
  - Hecho cuando `python3 -m unittest discover -s github/tests` pasa y
    `github/github-issue.sh --help` funciona, también desde un enlace.
- [✅] Hacer que el instalador (`bin/lib/agent-kit-install.py`) enlace siempre las órdenes de github,
  igual que `instalar_agent_progress`.
  - Una función `instalar_github()` que enlace con `enlazar_lanzador`
    `~/.local/bin/github-issue.sh` y `~/.local/bin/github-kanban.sh` a `KIT/"github"/<orden>`.
  - Si no existen esos lanzadores (kit falso), no hace nada.
  - Si `gh` no está en el `PATH` (`shutil.which("gh")`), avisa
    (`github-issue.sh y github-kanban.sh necesitan gh (https://cli.github.com)`) y enlaza igual.
  - Sin `--con-*` ni entrada en `agents.config.json`. Se llama desde `main` donde se llama a
    `instalar_agent_progress`, así que va también con `--solo-global` y desde `post-merge`.
  - En Windows, solo los enlaces `.sh` (para Git Bash), sin `.cmd`.
  - Tests nuevos en `bin/tests/test_agent_kit_install.py`:
    - con `--solo-global` deja los dos enlaces;
    - un fichero real con ese nombre en `~/.local/bin` se respeta y se avisa;
    - sin `gh` en el `PATH` avisa y enlaza.
  - Hecho cuando `python3 -m unittest discover -s bin/tests` pasa.
- [✅] Actualizar la documentación de esta fase:
  - `github/README.md`: rutas nuevas, y ya no hay que enlazar a mano porque lo hace el
    instalador.
  - `github/tests/README.md`.
  - `agents_wiki/github/{arquitectura,github-issue,github-kanban,pruebas}.md`: `/github/bin/…`
    pasa a `/github/…`.
  - `AGENTS.md`: en «Estructura» y en las viñetas, que el instalador deja siempre
    `github-issue.sh` y `github-kanban.sh`, como agent-progress.
  - `INSTALACION.md`: lo mismo.
  - Hecho cuando
    `grep -rn "github/bin" --exclude-dir=agents_plans --exclude-dir=node_modules .` no da nada.
- [✅] Comprobar que todo funciona:
  - Pasan `python3 -m unittest discover -s bin/tests` y
    `python3 -m unittest discover -s github/tests`.
  - En una copia temporal del kit, con `HOME` temporal, `bin/agent-kit-install.sh --solo-global`
    deja `~/.local/bin/github-issue.sh` y `github-kanban.sh` apuntando a
    `<kit>/github/github-issue.sh` y `<kit>/github/github-kanban.sh`, y los dos responden a
    `--help`.
