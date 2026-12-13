---
description: Esqueleto de agent-sandbox, plantilla propia con un setup mínimo, y run con Claude en primer plano en una VM de sbx con montajes, git de solo lectura, red, skills, timeout, Ctrl+C y un result.json con estado y métricas.
---

# Fase 1 · run con Claude en primer plano

Al acabar, `agent-sandbox/bin/agent-sandbox.sh setup` construye la plantilla y
`agent-sandbox.sh run --output <dir> --prompt "…"` lanza Claude en una VM
nueva, enseña el progreso, deja `request.json`, `prompt.md`, `status.json`,
`progress.log`, `native/` y `result.json`, borra la VM y sale con el código de
la tabla de estados. Si Claude pregunta, en esta fase se le contesta que
decida él (las preguntas de verdad llegan en la fase 3).

Lee antes la [especificación](especificacion.md), [tareas.md](tareas.md)
(sobre todo «Lo comprobado al planificar» y «Decisiones») y el
[contrato](tareas/contrato.md). Las dudas menores (nombres, mensajes,
detalles) se deciden sin parar y se anotan (ver la regla de la Intención de
`tareas.md`).

- [✅] **Esqueleto y lanzador.** Crear `agent-sandbox/` con la estructura de
  «Estructura propuesta» de `tareas.md`:
  - `bin/agent-sandbox.sh`, ejecutable, con `set -euo pipefail`. Resuelve su
    ruta con `readlink -f "${BASH_SOURCE[0]}"`, busca `python3` o `python`
    (como `bin/agent-kit-install.sh`) con versión 3.10 o mayor (si no, error
    en español y código 5) y hace `exec "$py" -m agent_sandbox "$@"` con
    `PYTHONPATH` en `agent-sandbox/`.
  - `agent_sandbox/__main__.py` y `cli.py`, con argparse y las subórdenes
    `run`, `answer`, `status`, `stop`, `list` y `setup`. Las que aún no
    existen dicen que no están hechas y salen con 2.
  - `VERSION = "0.1.0"` en el paquete.
  - Los mensajes para la persona, en español. Órdenes, opciones y campos, en
    inglés.
  - `agent-sandbox/README.md`: cómo se lanza desde el kit y cómo se prueba.
  - Hecho cuando `agent-sandbox/bin/agent-sandbox.sh --help` enseña las
    subórdenes y `python3 -m unittest discover -s agent-sandbox/tests` corre
    (aunque haya pocos tests).

- [✅] **Cliente de sbx y sbx falso para los tests.**
  - `sbx.py` lanza toda orden como `sbx --no-input …`, con stdin
    `/dev/null` (salvo `exec -i`) y un límite corto (5 min) en el host. Las que
    confirman llevan `--force`.
  - Funciones: `version`, `ls` (JSON), `create`, `exec`
    (devuelve el proceso para hablar por tuberías), `exec_capture`,
    `policy_allow`, `policy_deny`, `rm` (idempotente: si no existe, nada),
    `secrets` (`secret ls -g --json`), `template_ls` y `template_load`.
  - Cualquier fallo de sbx es una excepción propia que acaba en `infra_error`
    (5). Los formatos de referencia están en
    `software-factory/engine/internal/integraciones/sbx/testdata/`.
  - `tests/fakes/sbx` es un script que se pone primero en el PATH: apunta
    cada orden en un fichero, responde según lo que el test le prepare y, en
    `exec`, puede lanzar un «claude falso» que lee y escribe stream-json.
  - Hecho cuando hay tests unitarios del cliente con el sbx falso.

- [✅] **Plantilla propia y `setup` mínimo.**
  - `agent-sandbox/template/Dockerfile` parte de
    `docker/sandbox-templates:claude-code` y lleva lo de la decisión
    «Plantilla propia» de `tareas.md`:
    - OpenCode con su instalador oficial, para el usuario `agent`, y en el
      PATH;
    - OpenJDK 21 como `java`/`javac` por defecto (`update-alternatives`) y
      `JAVA_HOME` apuntando a él;
    - Maven;
    - la caché de Spring Boot: un proyecto generado con
      `https://start.spring.io/starter.zip` (Maven, Java 21, última versión,
      dependencias web, data-jpa, validation, h2, postgresql) y compilado con
      `mvn -B -q package` como `agent`, y después borrado, para que quede
      `~/.m2`;
    - Node LTS vigente en lugar del 22;
    - `@angular/cli` y `@nestjs/cli` globales;
    - Google Chrome y `CHROME_BIN`, como `software-factory/brain/java-angular/plantilla/Dockerfile`;
    - los navegadores de Playwright (`npx playwright install --with-deps chromium`);
    - `postgresql-client` y `default-mysql-client`;
    - `python3-pip`, `python3-venv` y `uv`;
    - `claude update` al final, como `agent`.
  - `template.py` construye con `docker build --pull --no-cache -t agent-sandbox:latest`
    (contexto `template/`), `docker image save` a un tar temporal fuera de
    `/tmp` (en `${XDG_CACHE_HOME:-~/.cache}/agent-sandbox/`, que se borra
    siempre) y `sbx template load`. Comprueba con `sbx template ls --json`
    que existe `docker.io/library/agent-sandbox` con tag `latest`.
  - `setup`, en esta fase: comprueba los requisitos (Linux x86_64,
    `/dev/kvm` con lectura y escritura, `docker` sin sudo, `sbx`) y construye
    la plantilla. Lo demás de `setup` va en la fase 6.
  - Tests unitarios de `template.py` con docker y sbx falsos.
  - Hecho cuando `setup` deja la plantilla en `sbx template ls` y en
    `comportamiento.md` (o en el resumen de la tarea) queda apuntado cuánto
    pesa y cuánto tarda. Dentro de un sandbox con ella, `java -version` (21),
    `mvn -v`, `node -v`, `ng version`, `nest --version`, `opencode --version`,
    `claude --version`, `psql --version`, `uv --version` y
    `google-chrome --version` funcionan.

- [✅] **Validación de `run` y carpeta de resultados inicial.**
  - Opciones: `--output` (obligatoria), `--prompt` o `--prompt-file`
    (exactamente una), `--agent claude|opencode` (`opencode` falla con 2 hasta
    la fase 5), `--model`, `--timeout` (entero > 0), `--project`,
    `--answerer` y `--wait` (se aceptan y se guardan; se usan en la fase 3).
  - Errores de uso con código 2 y sin tocar `--output`: `--output` no vacía,
    prompt que falta o repetido, fichero de prompt que no existe, `--timeout`
    no entero, `--project` que no existe.
  - `--project` por defecto: `git rev-parse --show-toplevel` de la carpeta
    actual o, si no es git, la carpeta actual.
  - Se crea `--output` y se escriben `request.json` y `prompt.md` (el prompt
    tal cual) según el contrato.
  - Tests unitarios de todo lo anterior.

- [✅] **La VM: nombre, montajes, red, CLAUDE.md y `GH_TOKEN`** (`vm.py`).
  - Antes de crear nada, si `sbx secret ls -g --json` tiene `github`: error
    explicando cómo quitarlo (`sbx secret rm github --force`) e `infra_error`.
    Si falta la plantilla: `infra_error` diciendo que se lance `setup`.
  - Nombre según el contrato. `sbx create --name <n> --skills off --pull never
    --no-progress -t docker.io/library/agent-sandbox:latest claude <workspaces…>`
    con estos workspaces, todos en su misma ruta salvo los de `/home/agent`:
    1. el proyecto, con escritura;
    2. si `<proyecto>/.git` es una carpeta, `:ro`. Si es un fichero
       (worktree): ese fichero `:ro` y el `git rev-parse --git-common-dir`
       `:ro`;
    3. `--output`, `:ro`, si está dentro del proyecto;
    4. los destinos (realpath) de los enlaces de `<proyecto>/.claude/skills/*`,
       `<proyecto>/.claude/agents/*`, `~/.claude/skills/*` y
       `~/.claude/agents/*` que estén fuera del proyecto, `:ro`, reducidos a
       las carpetas mínimas (si están en el kit, `<kit>/skills` y
       `<kit>/agents`);
    5. `~/.claude/skills:/home/agent/.claude/skills:ro` y
       `~/.claude/agents:/home/agent/.claude/agents:ro`, si existen.
  - Red, por sandbox: `policy allow network --sandbox <n> "**"` y `policy
    deny network --sandbox <n>` de `10.0.0.0/8, 172.16.0.0/12,
    192.168.0.0/16, 127.0.0.0/8, 169.254.0.0/16, 100.64.0.0/10, fc00::/7,
    fe80::/10, ::1/128, host.docker.internal, gateway.docker.internal,
    localhost`. Si sbx rechaza alguna forma de IPv6, se busca la que acepta y
    se anota.
  - Si existe `~/.claude/CLAUDE.md` en el host, se añade (con una línea en
    blanco y un comentario que diga de dónde viene) al final de
    `/home/agent/.claude/CLAUDE.md` de la VM, por `sbx exec -i … sh -c 'cat >> …'`.
  - Borrado: `sbx rm --force <n>` siempre al acabar, sea cual sea el estado
    (`try/finally`). Antes se quitan sus reglas `--sandbox`, como hace la SF.
  - Tests unitarios con el sbx falso: las órdenes exactas en un proyecto
    normal, en un worktree, con `--output` dentro y fuera, con skills
    enlazados, y con secreto `github`.

- [✅] **Claude en modo SDK y progreso** (`claude.py`, `runner.py`).
  - Se lanza `sbx exec -i -w <proyecto> <n> env -u GH_TOKEN [timeout <s>]
    claude -p --input-format stream-json --output-format stream-json --verbose
    --permission-prompt-tool stdio --dangerously-skip-permissions [--model M]`.
    El prompt se manda como primer mensaje `user` por stdin.
  - Cada línea de stdout se guarda tal cual en `native/claude-stream.jsonl` y
    se convierte en una línea de progreso (formato del contrato), que va a la
    terminal y a `progress.log`.
  - A un `control_request` `can_use_tool`:
    - si es `AskUserQuestion`, en esta fase se responde con
      `behavior:"deny"` y el mensaje de `wait_expired` del contrato;
    - con cualquier otra herramienta, `allow` con su entrada.
  - Con el `result` se cierra stdin y se espera al proceso.
  - `status.json` pasa a `running` al arrancar y se actualiza en cada cambio
    de estado.
  - Tests unitarios con el claude falso del sbx falso: progreso, `allow`,
    `deny` de la pregunta y `result`.

- [✅] **Recoger, estados y `result.json`.**
  - Al acabar (bien, mal, timeout o stop), antes de borrar la VM, se trae
    `~/.claude/projects/` de la VM con `sbx exec <n> tar -C /home/agent/.claude/projects -cf - .`
    y se extrae en `native/claude-projects/` con `tarfile`, usando
    `filter="data"` si existe y, si no, rechazando rutas absolutas, `..` y
    enlaces.
  - `result.json` según el contrato, con lo que ya se sabe en esta fase:
    - estado y códigos (`exit_code`, `agent_exit_code`), `error`, fechas y
      `duration_ms`;
    - del `result` de Claude: `duration_api_ms`, `final_message`, `tokens`
      (`usage` y `output_tokens_details.thinking_tokens` → `reasoning`),
      `cost_usd`, `models` y `models_used` de `modelUsage`, `turns` y
      `session_id`;
    - `agent_version` de `claude --version` en la VM;
    - `host`, `executor_version`, `sbx_version`, `project` y `model_requested`;
    - `waiting_ms` 0, `questions` 0 y `questions_supported: true`.
    - El resto (`tool_calls`, `subagents`, `git_*`, `files_changed`) va a
      `null` hasta la fase 2.
  - Estados:
    - `completed` si `subtype` es `success` y no `is_error`;
    - `quota_exhausted` con la regla de cuota de `tareas.md`;
    - `failed` con cualquier otro resultado del agente;
    - `timeout` con el código 124 o el límite del host;
    - `infra_error` con el código 125, fallos de sbx o cualquier excepción no
      prevista (con `error` diciendo cuál).
  - El límite del host es `--timeout` + 60 s. Si vence, se recoge lo que se
    pueda y se borra la VM.
  - Al final se enseña la respuesta final y un resumen (estado, coste,
    tiempo, modelo) y se sale con `exit_code`.
  - Tests unitarios de cada estado con el sbx falso.

- [✅] **Ctrl+C.** El primer SIGINT (y SIGTERM, que usará `stop` en la fase 4)
  equivale a `stop`: deja de leer al agente, recoge `native/`, escribe
  `result.json` con `stopped` (4) y borra la VM. Un segundo SIGINT durante esa
  recogida borra la VM sin esperar y sale con 4 (con `error` diciendo que no
  se recogió la conversación). Test unitario con señales al proceso.

- [✅] **Tests de integración de la fase** (`tests/it/`, solo con
  `AGENT_SANDBOX_IT=1`, con Haiku y sobre repositorios de juguete creados en
  una carpeta temporal):
  - un `run` que crea un fichero acaba en `completed`, con el fichero en el
    proyecto y `result.json` con coste y tokens;
  - un prompt que pide hacer un commit, una rama y un stash: el repositorio
    del host no cambia (mismo `HEAD`, mismas ramas, sin stash). Lo mismo en un
    worktree, y su fichero `.git` sigue igual;
  - con `--output` dentro del proyecto, el agente no puede escribir en ella;
  - red: el agente lanza `curl` a `https://example.com` (200) y a
    `host.docker.internal` y a la IP de la red local del host (403). La
    prueba levanta un servidor HTTP efímero en el host para comprobarlo;
  - `GH_TOKEN` no está en el entorno del agente;
  - los skills del proyecto (un enlace a una carpeta fuera del proyecto) y
    los globales se ven;
  - `--timeout 20` con un prompt que duerme acaba en `timeout` (3);
  - tras cada prueba no queda ningún sandbox `agent-sandbox-*` en `sbx ls`.

- [✅] **Comprobar que todo funciona.**
  - Tests:
    - `python3 -m unittest discover -s agent-sandbox/tests` pasa;
    - `AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it`
      pasa;
    - `python3 -m unittest bin/test_agent_kit_install.py` sigue pasando.
  - A mano, en un proyecto real (por ejemplo un worktree de este kit):
    - `agent-sandbox/bin/agent-sandbox.sh run --output /tmp/as-r1 --prompt "Lista los ficheros de la raíz y dime cuántos hay" --model haiku`;
    - revisar la carpeta de resultados (todos los ficheros de esta fase con
      el formato del contrato);
    - probar Ctrl+C a mitad de otra ejecución;
    - comprobar con `sbx ls` que no queda nada.
