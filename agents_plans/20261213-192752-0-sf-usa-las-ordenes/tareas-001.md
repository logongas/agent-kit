---
description: Fase 1 - git-manager gana pull, agent-sandbox gana setup --check, y las cuatro órdenes se prueban contra GitHub, sbx y Claude reales (e2e de github ampliado, integración de agent-sandbox con las opciones nuevas, e2e nuevo de git-manager), arreglando en la orden lo que falle.
---

# Fase 1 · Ampliar y probar las órdenes

Al acabar, las órdenes tienen lo que la Software Factory (SF) va a necesitar, y se ha comprobado de verdad lo que
hasta ahora solo tenía tests con dobles. La SF no se toca.

Antes de empezar, leer [tareas.md](tareas.md) y [refactorizacion.md](refactorizacion.md) (sobre todo «Decisiones»).

**Las pruebas reales** van contra `logongas/prueba-bucle-ralph`.
- **Token**: el de `~/factorias/prueba-bucle-ralph.json`, campo `token`, leído con python sin escribirlo nunca en la
  salida. Se pasa por variable de entorno (`GH_TOKEN` o `GIT_MANAGER_TOKEN`), nunca por argv.
- **No se toca nada que no se cree en la prueba**: ni `develop`, ni el tablero de la SF, ni issues que no sean de la
  prueba. Todo lo que se crea se borra en un `trap` de salida.
- **Antes de lanzarlas**, comprobar que no hay un Engine en marcha sobre ese repositorio (`pgrep -f software-factory`).
- **Si falta el token, la máquina no tiene sbx o `/dev/kvm`, o no queda cuota de Claude**: la tarea acaba en ❌
  explicando qué falta.

**Si una prueba real falla por la orden**:
- se arregla en la orden, con un test unitario que reproduzca el fallo;
- se actualiza su README o su ayuda si cambia el contrato;
- se apunta en la tarea qué falló.

Las convenciones de cada orden están en su `README.md` y en su wiki (`agents_wiki/{git-manager,agent-sandbox,github}/`).

- [✅] **`git-manager.sh pull N`.**
  - Fichero `git-manager/lib/pull.sh`, como los demás subcomandos. Se añade a `main` y a `help`.
  - Pasos:
    1. Busca el worktree del issue (`gmc_find_worktree`): 3 si no hay, 2 si hay varios.
    2. Si hay un merge en curso o el worktree no está limpio, sale con 15.
    3. `fetch`.
    4. Si `origin/<rama>` no existe, sale con 0 sin hacer nada (`avanzada: false`).
    5. Si la rama local contiene a `origin/<rama>`, sale con 0 (`avanzada: false`).
    6. Si `origin/<rama>` contiene a la local, `merge --ff-only origin/<rama>` (`avanzada: true`).
    7. Si se han divergido, sale con 12 sin tocar nada.
  - Nunca fusiona la base ni sube nada.
  - Salida: el SHA; con `--json`, `{"rama":..,"sha":..,"avanzada":bool}`.
  - `--help` del subcomando. `git-manager/README.md`: la tabla de subcomandos y un ejemplo.
  - Tests en `git-manager/tests/test_pull.py`, con `tests/gitrepo.py`: nada que traer, avance rápido, divergido
    (12), worktree sucio (15), merge en curso (15), sin rama en origin y sin worktree (3).
  - Hecho cuando pasa `python3 -m unittest discover -s git-manager/tests`.
- [✅] **`agent-sandbox.sh setup --check`.**
  - En `agent-sandbox/lib/agent_sandbox/setup.py` y `cli.py`. Hace las comprobaciones de los pasos de `setup` sin
    cambiar nada:
    - requisitos (plataforma, kvm, docker, sbx, git);
    - el daemon responde, sin reiniciarlo;
    - no hay secreto `github`;
    - está el secreto `anthropic`, sin lanzar el login;
    - no quedan restos, sin borrarlos: si los hay, solo se avisa y no es un fallo;
    - existe la plantilla `agent-sandbox:latest`, sin construirla.
  - Los proveedores de OpenCode solo se avisan, como en `setup`.
  - Sale con 0 si todo está. Si no, con 1, y escribe en stderr una línea por cada cosa que falta, con qué hay que
    hacer (casi siempre, lanzar `agent-sandbox.sh setup`).
  - Nunca pide nada por la terminal.
  - `--help` y `AGENT-SANDBOX.md`/`agent-sandbox/README.md`: la opción.
  - Tests unitarios con el sbx y el docker falsos (`tests/fakesbx.py`, `tests/fakes/`): todo bien; falta cada cosa
    (sale con 1 y la nombra); nunca llama a `sbx run`, `sbx secret set`, `docker build` ni `sbx rm`.
  - Hecho cuando pasa `python3 -m unittest discover -s agent-sandbox/tests`.
- [✅] **Ampliar `github/tests/e2e.sh`.** Se añaden pasos para lo que la SF va a usar y no cubre:
  - `github-issue.sh`:
    - `whoami` (scopes con `repo` y `project`);
    - `permission` de la cuenta del token (`admin` o `write`) y de una cuenta que no existe (`none`);
    - `list --state open --limit 0` (sale el issue de la prueba);
    - `edit --add-label` y `--remove-label`, `label create --force` cambiando el color;
    - `comment` con `--body-file -`;
    - `view --comments` (con `node_id` y `url`);
    - `comment-editors` de un comentario editado con `gh api -X PATCH` y de uno sin editar;
    - `status` a un estado que exista y a uno que no (3);
    - `status --skip-closed` sobre el issue cerrado (no escribe);
    - `close --reason completed`;
    - `view` de un issue que no existe (3);
    - un token falso (4).
  - `github-kanban.sh`:
    - `ensure` sobre un título que no existe (lo crea, lo enlaza, pone las columnas con color y crea la vista);
    - `ensure` repetido (no escribe nada);
    - `move` de una tarjeta que ya está en esa columna;
    - `items --state all` con `issue_status`;
    - `move` a una columna que no existe (3).

  Todo lo creado lleva `[e2e]` en el nombre y se borra en el `trap`. El README de `github/tests/` dice qué cubre.
  Hecho cuando `bash -n` no da errores.
- [✅] **Lanzar `github/tests/e2e.sh`** contra `logongas/prueba-bucle-ralph`:

  ```
  GITHUB_E2E_REPO=logongas/prueba-bucle-ralph GH_TOKEN=<token> github/tests/e2e.sh
  ```

  Si falla algo, se arregla en `github/` como dice la cabecera de esta fase y se vuelve a lanzar. Hecho cuando pasa
  entero y, al acabar, no queda nada de la prueba en el repositorio: ni issues abiertos `[e2e]`, ni proyectos
  `[e2e]`, ni etiquetas de la prueba.
- [✅] **`git-manager/tests/e2e.sh`, nuevo**, como `github/tests/e2e.sh`.
  - Variables: `GIT_MANAGER_E2E_REPO=owner/repo` y `GIT_MANAGER_TOKEN`. Sin ellas, escribe el uso y sale con 0.
  - Trabaja en un `mktemp -d`:
    - clona el repositorio por https;
    - crea una rama base temporal `e2e-gm-<marca>` desde la rama por defecto y la sube;
    - lanza todo con `--base e2e-gm-<marca>`, así que nunca toca `develop`;
    - usa un segundo clon para hacer de «otra persona».
  - Pasos, comprobando el código y el `--json` de cada uno:
    1. `start 999999 e2e_<marca>`: crea la rama y el worktree, y la rama está en origin.
    2. Un commit en el worktree y `push`.
    3. Desde el otro clon, un commit en la rama del issue: `pull` trae el avance rápido.
    4. Desde el otro clon, un commit en la base que choca: `update` sale con 10. Se resuelve a mano y `update
       --continue` lo sube.
    5. Otro conflicto, y `update --abort`.
    6. `close -m "e2e" --fichero e2e.txt=<f> --verificar 'agent-sandbox.sh exec --output <dir nuevo> --project
       "$GIT_MANAGER_WORKTREE" -- sh -c "test -f e2e.txt"'`: sale con 0, el squash está en la base temporal y la
       rama del issue se ha borrado en origin.
    7. Otro issue con `--verificar` que falla (`-- sh -c "exit 1"`): sale con 13 y no sube nada. Se borra con
       `remove`.
    8. Un token falso en `start`: sale con 4.
  - El paso 6 solo se lanza si hay `agent-sandbox.sh` y `setup --check` sale con 0. Si no, se hace con
    `--verificar true` y se avisa.
  - El `trap` borra en origin la base temporal y las ramas `issue_999999_*` y `issue_999998_*`, y la carpeta
    temporal.
  - `git-manager/tests/README.md` (o el README de la orden, si no hay) dice cómo se lanza.
  - Hecho cuando `bash -n` no da errores.
- [✅] **Lanzar `git-manager/tests/e2e.sh`** contra `logongas/prueba-bucle-ralph`, con `setup --check` en 0.

  Si falla algo, se arregla en `git-manager/` y se vuelve a lanzar. Comprobar en concreto que el token va por
  `GIT_CONFIG_*` contra GitHub real (era uno de los «sin comprobar»).

  Hecho cuando pasa entero y no quedan en origin ramas `e2e-gm-*` ni `issue_99999*`.
- [✅] **Tests de integración de agent-sandbox para las opciones nuevas.**
  - Fichero nuevo `agent-sandbox/tests/it/test_integration_phase6.py`, con `itsupport.py`, Haiku y proyectos
    temporales.
  - Casos:
    - `exec -- sh -c 'exit 0'` sale con 0; `-- sh -c 'exit 3'`, con 1 y `command_exit_code: 3`; con `--timeout 5`
      y `sleep 60`, con 3. `exec.log` tiene la salida.
    - `run --git rw` sobre un **worktree** de un repositorio temporal: el agente hace un commit.
      - `result.json` da `git_commit_end` y `commits` con ese commit.
      - El commit está en la rama del worktree, en el host.
      - Con la identidad puesta por `GIT_AUTHOR_NAME`/`GIT_AUTHOR_EMAIL` en el entorno.
    - `run --no-user-config --skills <dir>`: el agente ve el skill de `<dir>` (con un prompt `/<skill> <fichero>`
      que lo expande) y no ve los de `~/.claude/skills`.
    - `run --mount <dir>`: el agente lee un fichero de `<dir>` por su ruta absoluta y no puede escribir en él.
    - `run --no-ask` con un prompt que pida preguntar: acaba sin quedarse esperando, sin `questions/`.
    - `run --json-schema <f>` con un esquema pequeño: `structured_output` llega y cumple el esquema.
  - Hecho cuando el fichero está escrito y `python3 -m unittest discover -s agent-sandbox/tests` sigue pasando.
- [✅] **Lanzar la integración de agent-sandbox**:

  ```
  AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it -p 'test_integration_phase6.py'
  ```

  Primero, `agent-sandbox.sh setup --check` tiene que salir con 0. Si falla algo, se arregla en `agent-sandbox/` y
  se vuelve a lanzar.

  Hecho cuando pasa entero y `sbx ls` no deja VMs `agent-sandbox-*` de la prueba.
- [✅] **Comprobar que todo funciona.**
  - Pasan enteros:
    - `python3 -m unittest discover -s git-manager/tests`;
    - `python3 -m unittest discover -s agent-sandbox/tests`;
    - `python3 -m unittest discover -s github/tests`;
    - `python3 -m unittest discover -s bin/tests`.
  - `bash -n` sin errores en `git-manager/git-manager.sh`, `git-manager/lib/*.sh`, `git-manager/tests/e2e.sh` y
    `github/tests/e2e.sh`.
  - Las tres pruebas reales de arriba están en verde.
  - Desde `software-factory/` (con `source ~/.profile`), `go test ./...` y `golangci-lint run` siguen en verde:
    la SF no se ha tocado.
- [✅] **Actualizar la wiki**, con lo que dice la fase 1 en «Documentación» de [tareas.md](tareas.md):
  - `agents_wiki/git-manager/`: `pull`, el e2e y el ADR-13;
  - `agents_wiki/agent-sandbox/`: `setup --check`, las pruebas y el ADR-22;
  - `agents_wiki/github/`: lo comprobado contra la API real;
  - `agents_wiki/index.md`: si cambian descripciones.

  Se carga antes el skill `k-wiki`.
