---
description: Fase 6 - prueba completa - el e2e del Engine se adapta a las órdenes del kit (sin gh) y a las ramas issue_N_slug, y se lanzan todos los tests, el lint, las comprobaciones de que la SF no habla con sbx, gh ni la API de GitHub, y el e2e con sesiones reales de Claude contra prueba-bucle-ralph.
---

# Fase 6 · Prueba completa

Al acabar está comprobado de punta a punta que la SF hace lo mismo que antes de cara a la persona, usando solo las
órdenes del kit.

Antes de empezar, leer [tareas.md](tareas.md) y [refactorizacion.md](refactorizacion.md). Antes de tocarlo, analizar
con un subagente `Explore` `software-factory/engine/cmd/software-factory/e2e_test.go` y
`agents_wiki/software-factory/factory/main-y-e2e.md`.

**Las pruebas reales** van contra `logongas/prueba-bucle-ralph`, con `~/factorias/prueba-bucle-ralph.json` (ya sin
`red`, fase 5).
- Antes, comprobar que no hay un Engine en marcha sobre ese repositorio y que `agent-sandbox.sh setup --check` sale
  con 0.
- Si falta algo (token, setup, cuota de Claude), la tarea acaba en ❌ explicando qué falta.

- [✅] **Adaptar el e2e del Engine** (`software-factory/engine/cmd/software-factory/e2e_test.go`, etiqueta `e2e`).
  - Las ayudas `ghCLI` dejan `gh` y usan `github-issue.sh` y `github-kanban.sh` con `GH_TOKEN` en `Env`:
    - el tablero: `github-kanban.sh list` / `ensure`;
    - el issue: `github-issue.sh create`;
    - mover a Pendiente: `github-kanban.sh move`;
    - los comentarios: `view --comments`;
    - la cuenta: `whoami`.
  - `checkCommits` deja de usar `gh api compare`. Lee los commits de `issue_N_*` frente a la rama de desarrollo con
    git, en el clon de la carpeta de trabajo de la prueba: `git log origin/<rama>..origin/issue_N_*`, tras un
    `fetch`.
  - La limpieza (`t.Cleanup`):
    - mueve la tarjeta a Backlog y cierra el issue como `not_planned`, con las órdenes;
    - borra la rama y el worktree con `git-manager.sh --repo <clon> remove N` (sin `--conservar-remota`).
  - `checkTelemetry` comprueba los campos que hayan cambiado de nombre en la fase 4.
  - Se quita la regla del linter que obligaba a usar `gh` en los tests de `cmd/`, si la hay.
  - Hecho cuando `go vet -tags e2e ./...` y `golangci-lint run --build-tags e2e` pasan.
- [✅] **Todos los tests y el lint.**
  - Desde `software-factory/`, con `source ~/.profile`:

    ```
    go build ./... && go vet ./... && go test ./... && golangci-lint run
    for tag in integration skills e2e; do go vet -tags $tag ./... && golangci-lint run --build-tags $tag; done
    go test ./engine/internal/arquitectura
    ```

  - Desde la raíz del kit:

    ```
    python3 -m unittest discover -s git-manager/tests
    python3 -m unittest discover -s agent-sandbox/tests
    python3 -m unittest discover -s github/tests
    python3 -m unittest discover -s bin/tests
    ```

  - Hecho cuando todo pasa.
- [✅] **La SF no habla con sbx, gh ni la API de GitHub.**
  - `grep -rnE '"(sbx|docker|gh)"|api\.github\.com|go-github|githubv4' software-factory/engine --include=*.go`
    no da nada fuera de comentarios.
  - Los únicos `proc.Cmd` con `Name` de producción son:
    - `git`, solo en `integraciones/git`;
    - `git-manager.sh`, `agent-sandbox.sh`, `github-issue.sh` y `github-kanban.sh`, en sus adaptadores.
  - Las órdenes de `git` de `integraciones/git` son solo clone, fetch, lecturas y la escritura local del worktree
    (commit, `reset` comprobado, `checkout`/`clean`): nada de `push`, `merge` ni `branch -D`. Se revisa leyendo el
    paquete.
  - Hecho cuando se cumple y se ha apuntado en esta tarea el resultado de la revisión.
  - **Resultado de la revisión (se cumple)**:
    - El `grep` solo da en producción `managers/sandboxes/machine.go:17`: `LookPath` de `gh` (comprueba que está
      instalado, como piden las fases 2 y 4). El resto son textos de tests. No queda `go-github` ni `githubv4`.
    - Los `proc.Cmd` del binario son `git` (solo en `integraciones/git`) y las cuatro órdenes del kit en sus
      adaptadores. `os/exec` solo está en `primitivas/proc`.
    - `integraciones/git`: clone, fetch, ls-remote, lecturas y escritura local (add, commit, reset, clean, switch y
      `--quit` de operaciones a medias). Ni push, ni merge de ramas, ni `branch -D`.
- [✅] **Lanzar el e2e del Engine**:

  ```
  SF_E2E_CONFIG=$HOME/factorias/prueba-bucle-ralph.json go test -tags e2e -count=1 -v -timeout 90m ./engine/cmd/software-factory/...
  ```

  - Si falla, se busca la causa en el log del Engine (`<carpeta_trabajo>/logs/`) y en `issues/<N>/sesiones/`, se
    arregla donde toque (la SF, o la orden si es genérico, con su test) y se vuelve a lanzar.
  - Hecho cuando pasa. Se apuntan en esta tarea:
    - el tiempo total y el del Engine;
    - las dos sesiones de Claude;
    - que no han quedado en el repositorio de pruebas ni issues abiertos `[e2e:engine]` ni ramas `issue_*` de la
      prueba.
  - **Resultado (2026-12-14): pasa a la primera.**
    - `go test`: 2 min 44 s en total; el Engine, 2 min 20 s.
    - `decidir-fase` (claude-sonnet-5-5): 31 s, 0,24 USD. `Planeando` (claude-opus-5-5): 1 min 14 s, 0,88 USD.
    - Sin issues abiertos ni ramas `issue_*` en el repositorio de pruebas. El issue de la prueba (#85) queda cerrado
      como `not_planned`, con su tarjeta en Backlog.
- [✅] **Comprobar a mano lo que el e2e no cubre**, sobre lo que ha dejado el e2e en su carpeta de trabajo, antes de
  borrarla:
  - el worktree estaba en `<carpeta_trabajo>/clon-wt-issue_<N>_<slug>`, y lo ha borrado la limpieza;
  - `issues/<N>/sesiones/<base>/` tiene `entrada/`, `salida/result.json` y `agent-sandbox.log`;
  - `<carpeta_trabajo>/brain/skills` tiene los skills del Brain;
  - `sbx ls` no deja VMs `agent-sandbox-*` de la prueba.

  Después se borra la carpeta de trabajo de la prueba si el e2e la deja. Hecho cuando todo se cumple.
- [✅] **Comprobar que todo funciona.** Repaso final:
  - todas las tareas de esta fase están en verde;
  - `git status` del kit solo tiene los cambios esperados: nada fuera de `software-factory/`, las órdenes, el
    instalador, la documentación y la wiki;
  - no quedan ficheros temporales de las pruebas en el repositorio.
- [✅] **Actualizar la wiki**, con lo que dice la fase 6 en «Documentación» de [tareas.md](tareas.md):
  - `agents_wiki/software-factory/factory/main-y-e2e.md`: el e2e adaptado y los tiempos medidos;
  - `factory/ADR.md`: el ADR-03 (el e2e con `gh`) queda sustituido por uno que dice que usa las órdenes del kit;
  - `agents_wiki/index.md`, si cambian descripciones.

  Se carga antes el skill `k-wiki`.
