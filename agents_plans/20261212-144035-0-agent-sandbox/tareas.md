---
description: Seis fases para construir agent-sandbox.sh en Python - run con Claude en una VM de sbx con plantilla propia, cambios y conversación normalizada, preguntas, gestión de ejecuciones, OpenCode y, al final, setup completo, instalador y documentación; con lo comprobado a mano sobre sbx, Claude y OpenCode.
sources:
  - resource: especificacion.md
---

# Tareas · agent-sandbox

Construir `agent-sandbox.sh` tal como lo define la
[especificación](especificacion.md), con los cambios que se han decidido al
planificar (ver «Discrepancias con los planes anteriores»), en seis fases que
dejan cada una algo que funciona y se puede probar.

## Intención

La de la [especificación](especificacion.md): lanzar un prompt a Claude Code u
OpenCode para que trabaje solo, con todos los permisos, en una VM de sbx que
protege el ordenador, y dejar en una carpeta de resultados las métricas, la
conversación completa y lo que cambió.

Este plan salta el `diseno.md` que anunciaba la especificación: las dudas de
diseño se han resuelto aquí, **probándolas con sbx de verdad** cuando no
estaba claro si se podían hacer (ver «Contexto»). El orden de las fases da
valor cuanto antes: primero un `run` con Claude que ya se puede usar, después
lo que lo completa (patch, conversación normalizada, preguntas), la gestión
desde otra terminal, OpenCode y, al final, la instalación.

**Regla para quien aplique el plan.** Las dudas sin importancia, o que se
cambian fácil después (el nombre de un fichero, de un campo auxiliar, de un
módulo o de una función, el texto de un mensaje, un detalle de formato que no
fije el [contrato](tareas/contrato.md)), **las decide el agente solo**, sin
parar: elige lo más coherente con el resto, lo anota en la página de la wiki
que toque (o en el resumen de la tarea) y sigue. Solo se para y pregunta por
lo que cambie de forma importante la especificación o el contrato, o sea
difícil de deshacer.

## Contexto

### Lo que ya hay en el kit

- **Instalador** (`bin/agent-kit-install.py`): las aplicaciones están en
  `APLICACIONES` (l.70); `app_instalada()` (l.403) detecta una instalada por su
  lanzador en `~/.local/bin` que apunta al kit; `enlazar_lanzador()` (l.413);
  `factory_admitida()` (l.464) es la comprobación de Linux x86_64;
  `resolver_aplicaciones()` (l.599-627) decide qué se instala y qué se guarda
  en el config; `instalar_aplicaciones()` (l.630); opciones `--con-*` en
  `crear_parser()` (l.1238-1246); requisitos de sbx que ya avisa la SF en
  l.517-537. Tests en `bin/test_agent_kit_install.py`: `crear_kit()` (l.103,
  lanzadores falsos), `AplicacionesTest` (l.667), `ConfigKitTest` (l.823, con
  `factory_no_admitida` l.998), `WindowsTest` (l.1216).
- **Lanzador con python**: `bin/agent-kit-install.sh` busca `python3`,
  `python` o `py` y hace `exec`. `human-markdown/bin/human-markdown` resuelve
  su ruta con `readlink -f "${BASH_SOURCE[0]}"`.
- **sbx en la SF** (conocimiento, no código): `agents_wiki/software-factory/integraciones/sbx/`
  (`sbx.md`, `comportamiento-de-sbx.md`, `ADR.md`) y
  `agents_wiki/software-factory/managers/sandboxes/`. Lo que más importa aquí:
  - toda orden va con `sbx --no-input`, y las que confirman, con `--force`;
  - matar `sbx exec` no mata lo de dentro: `timeout <s>` dentro y `sbx stop`/`rm` desde fuera;
  - códigos de `exec`: 124 timeout, 137 kill, 127 falta la orden, 125 sbx no la lanza;
  - `curl` contra un host denegado da 403 con código 0;
  - sbx no ve las imágenes de Docker: `docker build` → `docker image save` → `sbx template load`;
  - un `allow` del mismo recurso que un `deny` del mismo sandbox falla;
  - el `/login` de Claude se hace en un sandbox de usar y tirar sobre una carpeta vacía;
  - los formatos de `sbx ls --json`, `policy ls --json` y `secret ls -g --json`
    están grabados en `software-factory/engine/internal/integraciones/sbx/testdata/`.
  - La plantilla de ejemplo es `software-factory/brain/java-angular/plantilla/Dockerfile`.
- **Detección de cuota de Claude** (como la SF, `software-factory/engine/internal/protocolos/claude/session.go:53-92`):
  `is_error` y `api_error == "usage_limit_reached"`, o, si falta `api_error`,
  `result` empieza por «You've hit your».

### Lo comprobado al planificar (sbx v0.55.0, Claude Code 2.1.346, OpenCode 2.5.1 dentro de la VM)

Todo con sandboxes de usar y tirar sobre un repositorio de juguete en `/tmp`.

- **Git de solo lectura.** `sbx create … claude <proj> <proj>/.git:ro` deja
  `git log` funcionando y `commit`, `branch`, `stash` y borrar en `.git`
  fallan con «Read-only file system». En un worktree, montando `:ro` el `.git`
  del repositorio principal (`git rev-parse --git-common-dir`) pasa lo mismo
  con `commit` y `switch -c`.
- **Carpeta de resultados dentro del proyecto**: con `<proj>/out:ro`, escribir
  en ella falla.
- **Red.** Por defecto sbx solo deja una lista de hosts (`example.com` daba
  403). Con `sbx policy allow network --sandbox <n> "**"` se llega a todo,
  **incluida la red local y los puertos de la máquina real**
  (`host.docker.internal:3000` respondía 200, es el `localhost:3000` del host).
  Añadiendo `sbx policy deny network --sandbox <n> "10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.0/8,169.254.0.0/16,100.64.0.0/10,host.docker.internal,gateway.docker.internal,localhost"`
  todo eso da 403 y `example.com`, `github.com`, pypi y npm dan 200 (denegar
  `gateway.docker.internal` no rompe el proxy). Las conexiones directas, sin
  proxy, no salen.
- **`GH_TOKEN`.** Está en el entorno del proceso 1 del contenedor (no en
  ningún fichero de `/etc` ni del HOME). Contra `api.github.com/user` da 401,
  con él y sin él: sin secreto `github` en sbx no autentica. `env -u GH_TOKEN`
  lo quita, y `sbx exec -e GH_TOKEN=` lo deja vacío.
- **Preguntas en Claude.**
  - `claude -p` normal **no ofrece** `AskUserQuestion` (no sale en el evento
    `init`), y `--tools default,AskUserQuestion` no lo cambia. Un hook
    `PreToolUse` nunca saltaría.
  - En **modo SDK** sí la ofrece: `claude -p --input-format stream-json
    --output-format stream-json --verbose --permission-prompt-tool stdio`.
    - El prompt entra por stdin: `{"type":"user","message":{"role":"user","content":"…"}}`.
    - Al preguntar llega por stdout `{"type":"control_request","request_id":…,"request":{"subtype":"can_use_tool","tool_name":"AskUserQuestion","input":{"questions":[…]}}}`.
    - Se contesta por stdin con `{"type":"control_response","response":{"subtype":"success","request_id":…,"response":{"behavior":"allow","updatedInput":{…input, "answers":{"<question>":"<respuesta>"}}}}}`.
    - El agente recibe «Your questions have been answered: …» y sigue en la misma sesión.
  - Probado desde el host a través de `sbx exec -i -w <proj> <n> timeout 300 claude …`,
    con `--dangerously-skip-permissions` dentro de la VM y con esperas de
    150 s y de 12 minutos antes de contestar. El login entra por el proxy de
    sbx: no hace falta nada en la VM.
  - Al acabar llega `{"type":"result",…}` y se cierra stdin.
- **Preguntas en OpenCode.** OpenCode tiene una herramienta `question`.
  - `opencode run` la **cancela** sola, también con `--server`: «This
    non-interactive run cannot ask the user questions…», y el agente decide.
  - Con `opencode serve --hostname 127.0.0.1 --port 4096` dentro de la VM sí
    funciona:
    - El servidor escribe su contraseña en el log («server password …») y la
      autenticación es básica, con usuario `opencode`.
    - Se crea la sesión con `POST /api/session` y `{"model":{"id":"big-pickle","providerID":"opencode"},"location":{"directory":"<proj>"}}`,
      y se manda el prompt con `POST /api/session/<id>/prompt` y `{"text":"…"}`.
    - La pregunta aparece en `GET /api/session/<id>/form` como un *form* con
      `metadata.kind:"question"` y `fields[{key:"q0", title, description, options[{value,label,description}], custom:true}]`.
    - Se contesta con `POST /api/session/<id>/form/<formID>/reply` y `{"answer":{"q0":"Azul"}}`.
    - Los mensajes están en `GET /api/session/<id>/message` (con `type:"idle"` y `outcome` al acabar).
    - La sesión trae `cost` y `tokens`. El esquema completo sale de `GET /openapi.json`,
      donde también están `/api/event` (eventos) y `/api/experimental/session/<id>/export`.
  - La versión del host (2.0.32) es otra: vale la de la VM.
- **Credenciales de OpenCode.** El kit `opencode` de sbx pone en el entorno
  claves de relleno (`OPENROUTER_API_KEY`, `OPENAI_API_KEY`…) y
  `OPENCODE_CONFIG_CONTENT={"permission":{"*":"allow"}}`. Los secretos de
  servicio de sbx (`sbx secret set <servicio>`, servicios: anthropic, copilot,
  cursor, devin, droid, github, google, groq, mistral, nebius, openai,
  openrouter, xai) los pone su proxy. Los modelos `opencode/*` gratis
  funcionaron sin clave.
- **Skills.** Con `--skills off` y los workspaces
  `<kit>/skills:ro <kit>/agents:ro ~/.claude/skills:/home/agent/.claude/skills:ro ~/.claude/agents:/home/agent/.claude/agents:ro`,
  `claude -p` lista en `init` los skills globales, los del proyecto (un enlace
  `.claude/skills/nestjs` → kit) y los agentes globales. `touch` en ellos
  falla. El kit de sbx deja en la VM su `~/.claude/CLAUDE.md` (451 líneas de
  instrucciones del sandbox: red, proxy, paquetes, git) y su
  `~/.claude/settings.json` con hooks `sbx-claude-hook`.
- **Conversación de Claude** en la VM: `~/.claude/projects/<ruta con guiones>/<session_id>.jsonl`
  y los subagentes en `<session_id>/subagents/agent-<id>.jsonl` (+ `.meta.json`).
- **Foto para `changes.patch`** sin escribir en el `.git` del proyecto:
  - un repositorio `git init --bare` fuera del proyecto, con
    `objects/info/alternates` apuntando a `<proj>/.git/objects`;
  - `GIT_DIR=<snap> GIT_WORK_TREE=<proj> GIT_INDEX_FILE=<idx> git add -A -- . ':(exclude)<output relativo>'`
    y después `git write-tree`, al principio y al final;
  - `git diff <árbol0> <árbol1>` da los cambios, los ficheros nuevos y los
    borrados, sin un solo objeto nuevo en el proyecto;
  - sin `alternates` vale igual para una carpeta sin git.
- **Plantilla.** `docker/sandbox-templates:claude-code` (Ubuntu 26.04) ya trae
  OpenJDK 25, Node 22, npm, Docker, gh, jq, curl, git y python3. Con `-t` esa
  imagen y `sbx create opencode`, **no hay `opencode`**: el agente sale de la
  imagen, así que la plantilla propia lo instala. Dentro de la VM hay un
  Docker propio (29.10.2) que baja imágenes.
- `tarfile.data_filter` existe en el python del host (3.12). En 3.10/3.11
  depende del parche.

### Estructura propuesta

```
agent-sandbox/
├── bin/agent-sandbox.sh       lanzador bash: busca python 3.10+ y lanza el paquete
├── agent_sandbox/             paquete Python, solo biblioteca estándar
│   ├── cli.py                 subórdenes y opciones (argparse)
│   ├── sbx.py                 cliente de sbx (crear, exec, políticas, secretos, borrar)
│   ├── vm.py                  montajes, red, CLAUDE.md, ciclo de vida de la VM
│   ├── runner.py              el vigilante de una ejecución (estados, timeout, señales)
│   ├── claude.py / opencode.py  cómo se lanza y se lee cada agente
│   ├── questions.py           preguntas, respuestas, answerer, wait
│   ├── output.py              carpeta de resultados y JSON del contrato
│   ├── snapshot.py            fotos y changes.patch
│   ├── transcript.py          normalización
│   ├── registry.py            registro, busy, huérfanas
│   └── setup.py, template.py  setup y plantilla
├── template/Dockerfile        la plantilla propia
├── tests/                     unittest; tests/fakes/sbx (sbx falso); tests/it/ (sbx de verdad)
└── README.md                  cómo se desarrolla y se prueba
```

Es orientativa: los nombres de los módulos los puede cambiar quien aplique el
plan (ver la regla de la Intención).

## Fases

1. [Fase 1 · run con Claude en primer plano](tareas-001.md): esqueleto,
   plantilla propia (con un `setup` mínimo que la construye), VM con
   montajes, git de solo lectura, red y skills, Claude en modo SDK,
   `--timeout`, Ctrl+C, `request.json`, `prompt.md`, `status.json`,
   `progress.log`, `native/` y un `result.json` con estado y métricas.
2. [Fase 2 · Cambios y conversación normalizada](tareas-002.md):
   `changes.patch` con la foto inicial, `transcript.jsonl` con subagentes y
   `result.json` completo.
3. [Fase 3 · Preguntas](tareas-003.md): `questions/`, la terminal, `answer`,
   `--answerer`, `--wait` y `waiting_answer`.
4. [Fase 4 · Gestión de ejecuciones](tareas-004.md): registro, `busy`,
   `status`, `stop`, `list` y ejecuciones huérfanas.
5. [Fase 5 · OpenCode](tareas-005.md): `--agent opencode` con `opencode
   serve` y su API, métricas, conversación y preguntas.
6. [Fase 6 · setup, instalador y documentación](tareas-006.md): `setup`
   completo (requisitos, secretos, logins, restos), `--con-agent-sandbox` en
   el instalador y la documentación de uso.

Para probar antes de la fase 6, se lanza
`<kit>/agent-sandbox/bin/agent-sandbox.sh` directamente.

## Decisiones

Las de la especificación siguen valiendo, salvo las que cambian en
«Discrepancias». Las nuevas:

- **Las dudas menores las decide quien aplica el plan** (ver la regla de la
  Intención). Así no se para por nombres o detalles que se cambian fácil.
- **Sin `diseno.md`: el diseño está en este plan**, probado con sbx de verdad.
- **Preguntas de Claude en modo SDK desde el host**, por las tuberías de `sbx
  exec -i`. Se descartó el hook `PreToolUse`, porque en `-p` no se ofrece
  `AskUserQuestion` (probado), y también una herramienta MCP propia (más
  piezas, sin probar). Además, así no hace falta nada dentro de la VM.
  **Candidata a ADR** (`agents_wiki/agent-sandbox/ADR.md`).
- **OpenCode con `opencode serve` dentro de la VM y su API**, porque
  `opencode run` cancela las preguntas (probado). Si la API de preguntas no
  responde como se espera, `questions_supported=false` y decide el agente.
  **Candidata a ADR.**
- **Red: `allow **` + `deny` de las redes privadas y de los alias del host**
  (IPv4 probadas, más `fc00::/7`, `fe80::/10` y `::1`). `allow **` solo deja
  llegar a la red local y a los puertos de la máquina real (probado).
  **Candidata a ADR.**
- **`GH_TOKEN` se quita con `env -u`** al lanzar el agente, y `run` exige que
  no haya secreto `github` en sbx (especificación).
- **Plantilla propia `agent-sandbox:latest`**: parte de
  `docker/sandbox-templates:claude-code` y añade:
  - OpenCode (última versión);
  - OpenJDK 21 como `java` por defecto (el 25 sigue instalado);
  - Maven y la caché de `~/.m2` con un proyecto Spring Boot de la última
    versión (web, JPA, validación, H2, PostgreSQL, test) compilado al
    construir;
  - Node LTS vigente, en lugar del 22;
  - Angular CLI y NestJS CLI globales;
  - Google Chrome y los navegadores de Playwright;
  - clientes `psql` y `mysql`;
  - pip, venv y uv;
  - Claude Code actualizado.

  La construye `setup` (`docker build --pull --no-cache` + `docker image
  save` + `sbx template load`, como la SF) y se vuelve a lanzar para
  actualizarla. Si falta, `run` falla con `infra_error` diciendo que se lance
  `setup`. **Candidata a ADR.**
- **`run` siempre en primer plano**: quien lanza (persona o SF) sigue el
  progreso y contesta. Se quitan `-d` y `status -f`. **Candidata a ADR.**
- **Sin `--json`**: quien quiera el resultado lee `<output>/result.json`.
- **Ctrl+C equivale a `stop`**: recoge la conversación, escribe
  `result.json` con `stopped` y borra la VM. Una segunda Ctrl+C borra la VM
  sin recoger nada.
- **`--answerer` con un límite fijo de 5 minutos**. Pasado ese tiempo, cuenta
  como fallo y la pregunta queda para los siguientes.
- **`changes.patch` también sin git**, con la misma foto sin `alternates`.
  La foto va en un repositorio aparte, fuera del proyecto, y nunca escribe en
  su `.git`. **Candidata a ADR.**
- **`~/.claude/CLAUDE.md` de la persona**: si existe, se añade al final del
  `CLAUDE.md` del kit de sbx en la VM. Se copia, no se monta: el agente ve los
  dos, y lo que cambie se pierde con la VM.
- **Credenciales de OpenCode solo como secretos de sbx**: ninguna clave entra
  en la VM. Un proveedor que sbx no tiene no se puede usar.
- **La orden se llama `agent-sandbox.sh`**, como en la especificación.
- **agent-sandbox es de la máquina**: `--con-agent-sandbox` lo instala, pero
  no se guarda en `agents.config.json`. Si alguien lo pone a mano en
  `aplicaciones`, se instala y se quita del config, con un aviso. Se actualiza
  sola como las otras: su lanzador en `~/.local/bin` apunta al kit. Solo en
  Linux x86_64.
- **Códigos de las otras órdenes**:
  - `status`: 0 en marcha o esperando, y el código de la ejecución si ya acabó;
  - `answer`: 0 si contesta, 1 si no hay pregunta pendiente o ya estaba contestada;
  - `stop`: 0, también si ya había acabado (y lo dice);
  - `list`: 0;
  - `setup`: 0 si todo está listo, 1 si falta algo;
  - todas: 2 con argumentos mal o una carpeta que no es una ejecución.
- **Respuestas publicadas sin pisar** (`os.link` o `mv -n`), no con
  `rename`, para que «gana la primera» también valga en el disco
  ([contrato](tareas/contrato.md)).
- **El fichero `.git` de un worktree también va `:ro`**, junto al `.git` del
  repositorio principal: si el agente lo cambiara, rompería el worktree en el
  host.
- **Restos**: los sandboxes `agent-sandbox-*` que no están en el registro los
  enseña `list` y los borra `setup`.
- **`setup` ayuda con los logins**:
  - Claude: si falta el secreto `anthropic`, lanza el `/login` en un sandbox
    de usar y tirar sobre una carpeta vacía.
  - OpenCode: enseña los secretos de proveedor que tiene sbx y la orden para
    añadir uno.
- **Python 3.10+, sin dependencias.**
- **Tests**:
  - `unittest` con un `sbx` falso en el PATH;
  - integración con sbx de verdad, Haiku y un modelo gratis de OpenCode, solo
    con `AGENT_SANDBOX_IT=1`.
- **Los formatos JSON se fijan en [tareas/contrato.md](tareas/contrato.md)**
  y pasan a la wiki al aplicarlos.
- **Documentación en `agents_wiki/agent-sandbox/`** y `AGENT-SANDBOX.md` en
  la raíz.

## Documentación

Al acabar cada fase (lo hace `/do-plan-aplicar`):

- **Fase 1**:
  - **Nueva `agents_wiki/agent-sandbox/agent-sandbox.md`**: qué es; la
    estructura del código; cómo se lanza un `run`; los montajes, la red, la
    plantilla y el modo SDK de Claude; cómo se prueba (unitarios, sbx falso,
    `AGENT_SANDBOX_IT=1`).
  - **Nueva `agents_wiki/agent-sandbox/comportamiento.md`**: lo medido de
    sbx, Claude y OpenCode (la sección «Lo comprobado al planificar» de este
    plan, más lo que se mida al implementar).
  - **Nueva `agents_wiki/agent-sandbox/contrato.md`**: lo del
    [anexo](tareas/contrato.md) que ya se escribe en esta fase.
  - **Nueva `agents_wiki/agent-sandbox/ADR.md`**, con estos ADR:
    - *Pieza independiente de la Software Factory*: agent-sandbox vive en
      `agent-sandbox/`, sin código del Engine, y se usa sola desde cualquier
      sitio. La SF la usará después. Se descartó reutilizar `agentrunner` del
      Engine.
    - *Git estricto de solo lectura, impuesto en la VM*: `.git` (y en un
      worktree, su fichero `.git` y el `.git` del repositorio principal) se
      montan `:ro`. El agente no hace commits ni cambia de rama; eso lo decide
      quien lanza. Se descartó pedírselo solo al agente.
    - *Preguntas de Claude en modo SDK*: `claude -p` con `--input-format
      stream-json --output-format stream-json --permission-prompt-tool stdio`,
      desde el host por `sbx exec -i`. Se descartó el hook `PreToolUse`
      (`AskUserQuestion` no se ofrece en `-p`) y un MCP propio.
    - *Red: todo internet menos la red local*: `allow **` y `deny` de las
      redes privadas y de `host.docker.internal`/`gateway.docker.internal`/`localhost`
      por sandbox. Se descartó `allow **` solo, porque llega a los puertos de
      la máquina real.
    - *Plantilla propia construida por setup*: con lo que lleva y cómo se
      actualiza. Se descartaron los kits de serie (faltan herramientas y
      OpenCode no va en la imagen de Claude).
    - *Siempre en primer plano*: quien lanza sigue y contesta. Se descartaron
      `-d` y `--json`.
  - **`agents_wiki/index.md`**: nueva sección «agent-sandbox» con las cuatro
    páginas, y una mención en el párrafo inicial.
- **Fase 2**:
  - `contrato.md`: `changes.patch` y `transcript.jsonl`.
  - `agent-sandbox.md`: la foto y la normalización.
  - Nuevo ADR en `ADR.md`, *La foto de changes.patch en un repositorio
    aparte*: un `git init --bare` fuera del proyecto con `alternates` y un
    índice propio, para no escribir en el `.git` del proyecto. Vale también
    sin git. Se descartó partir de `HEAD` y escribir objetos en el proyecto.
- **Fase 3**:
  - `contrato.md`: preguntas, respuestas y su escritura sin pisar.
  - `agent-sandbox.md`: quién contesta y en qué orden.
  - Nuevo ADR en `ADR.md`, *Preguntas como ficheros, gana la primera*:
    cualquiera puede contestar escribiendo `NNN.answer.json` (temporal y
    `link`/`mv -n`, nunca `rename`). El `--answerer` va primero (5 min) y
    después la persona. Se descartó terminar la ejecución al preguntar.
- **Fase 4**:
  - `agent-sandbox.md`: el registro, `busy`, las huérfanas y los restos.
  - Nuevo ADR en `ADR.md`, *Registro de ejecuciones en la máquina*: un
    fichero por ejecución en `~/.local/state/agent-sandbox/runs/` con
    `flock`, y huérfana si su vigilante (pid + inicio) ya no vive.
- **Fase 5**:
  - `agent-sandbox.md`: OpenCode.
  - `comportamiento.md`: lo medido de su API.
  - Nuevo ADR en `ADR.md`, *OpenCode con `opencode serve`*: `run` cancela las
    preguntas, así que se usa el servidor dentro de la VM y su API. Si no
    responde como se espera, `questions_supported=false`.
- **Fase 6**:
  - **Nueva `AGENT-SANDBOX.md`** en la raíz, para quien usa el kit.
  - **`AGENTS.md`**: estructura (`agent-sandbox/`, `AGENT-SANDBOX.md`), un
    punto «agent-sandbox» en la lista y `--con-agent-sandbox` en «Uso». Que no
    va en `aplicaciones`. «Qué no funciona» en Windows.
  - **`INSTALACION.md`**: lo mismo.
  - **`agents_wiki/agent-sandbox/agent-sandbox.md`**: `setup` y la
    instalación.
  - **`agents_wiki/index.md`**: el párrafo inicial.

## Dudas pendientes

- **La API de OpenCode puede cambiar entre versiones** (parte de ella está en
  `/api/experimental/…`). La fase 5 empieza comprobándola con la versión que
  instale la plantilla.
- **Tamaño de la plantilla**: con Chrome, Playwright, dos JDK y la caché de
  Maven puede pasar de 5 GB en Docker y otro tanto en sbx. Se mide en la
  fase 1 y se anota.

### Discrepancias con los planes anteriores

Todas afectan a [especificacion.md](especificacion.md), que no se toca:

- **Sin `-d`**: `run` va siempre en primer plano. Tampoco hay `status -f`. Se
  mantienen el registro, `status`, `stop`, `list` y las huérfanas (por
  ejemplo, si se cierra la terminal).
- **Sin `--json`.**
- **`~/.claude/CLAUDE.md` global**: el agente lo ve, añadido al del kit de
  sbx.
- **agent-sandbox no se guarda en `aplicaciones`** del `agents.config.json`
  (la especificación decía que sí).
- **Plantilla propia** en lugar de las imágenes de serie de sbx. `setup` la
  construye.
- **Respuestas con `link`/`mv -n`**, no con «se renombra».
- **Sin `diseno.md`**: el diseño está en este plan.

## Descartado

- **Hook `PreToolUse` sobre `AskUserQuestion`**: en `claude -p` la
  herramienta no se ofrece (probado).
- **`--tools default,AskUserQuestion`**: tampoco la ofrece (probado).
- **Herramienta MCP propia para preguntar**: más piezas, y el modo SDK ya
  funciona.
- **`opencode run` para OpenCode**: cancela las preguntas (probado).
- **`allow **` sin `deny`**: llega a la red local y a la máquina real
  (probado).
- **Kits de serie de sbx sin plantilla**: el usuario quiere todas las
  herramientas, y OpenCode no viene en la imagen de Claude (probado).
- **Plantilla mínima (solo lo básico)**: el usuario prefiere «cuanto más
  mejor».
- **`-d`, `status -f` y `--json`**: no tienen sentido si quien lanza siempre
  sigue la ejecución.
- **Vigilante con `systemd-run`**: sin `-d` no hace falta.
- **Montar `~/.claude/CLAUDE.md` encima del del kit**: taparía las
  instrucciones del sandbox.
- **Claves de proveedores dentro de la VM**: solo secretos de sbx.
- **Guardar agent-sandbox en `aplicaciones`**: es de la máquina.
- **`--answerer-timeout` o que solo lo limite `--wait`**: un límite fijo de
  5 min basta.
- **Sin patch fuera de git**: la foto vale igual.
- **`rename` para las respuestas**: pisaría la primera.
- **La documentación dentro de `agents_wiki/software-factory/`**: tiene
  carpeta propia.
- **Python 3.8 o dependencias con venv**: se exige 3.10+ y nada más.

## Fuera de alcance

- Que la Software Factory use agent-sandbox (otro plan).
- Windows y macOS.
- Elegir CPU y memoria, coste máximo y notificaciones (especificación).
- Publicar puertos de la VM al host.
