---
description: Lo medido de verdad sobre sbx 0.55, Claude Code 2.1.346 y OpenCode 2.5.1 para agent-sandbox - nombres y creación de sandboxes, códigos y salidas de exec, las plantillas, montajes de solo lectura (y que con sudo se quitan los de dentro de una carpeta con escritura), sbx exec con stdout y stderr por separado, la VM sin identidad de git, red y GH_TOKEN, borrado de sandboxes (con el estado de sbx en XDG_STATE_HOME, la regla de red fantasma de un sandbox borrado al arrancar y la parada de la VM a los 30 s sin sesiones exec, y lo que usa setup de sbx (servicios de secret set, subcomandos del daemon y aviso de reinicio)), el stream-json de Claude (preguntas, subagentes, result, la salida estructurada de --json-schema, /<skill> <fichero> y cómo cortar AskUserQuestion), cómo pregunta Haiku en las pruebas reales (qué escribe, cuánto tarda y cuesta, qué hace al contestarle o con wait_expired) y la terminal de run en un pty real, `sbx exec -it` y su pty (tamaño, redimensionado, TERM y --no-input), el TUI de Claude en la VM (prompt por argumento, /exit, doble Ctrl+C y su intervalo, origin human de lo tecleado), los hooks sbx-claude-hook de sbx que fallan porque el binario no está en la plantilla y el aviso del MCP mcp-gateway, el formato de su conversación nativa (sesión, subagentes, tipos de línea, tool_result, segundo plano, error de la API), lo que deja al salir del TUI (cuándo hay cost-state y sus campos, /clear, /resume y el orden de las sesiones, message.usage por message.id y un prompt que empieza por guion), los subagentes en segundo plano en modo SDK (el sleep del principal, un result por turno y CLAUDE_CODE_DISABLE_BACKGROUND_TASKS), la plantilla (tamaño, tiempos y versiones), los skills, exec y las opciones de run para quien lo lanza desde un programa (--git rw en un worktree, --no-user-config con --skills, --mount, --no-ask, --json-schema y --then-prompt), la zona horaria de la VM, y OpenCode (su servidor y su contraseña, los permisos, la API de sesiones, mensajes, export y eventos SSE, las preguntas como forms y su respuesta, el fin de la sesión con subagentes, los errores y la cuota, y los tokens y el coste) y el TUI de OpenCode 2.6.4 conectado a opencode serve (la orden, --prompt, cómo se sale y para, las sesiones principales, copias e hijas y de dónde salen tokens y coste).
---

# Lo medido sobre sbx, Claude y OpenCode

Lo comprobado con sbx v0.55.0, Claude Code 2.1.346 y OpenCode 2.5.1 (los de dentro de la VM; donde se dice, otros), con sandboxes de
usar y tirar sobre repositorios de juguete en `/tmp` y con las pruebas de integración. Lo que se hace con ello
está en [agent-sandbox por dentro](implementacion/TEMA.md), y por qué, en [las decisiones](ADR.md).

## sbx

### Nombres y creación

- El nombre de un sandbox tiene 63 caracteres como máximo (`create` con 64 falla al momento con código 1, «sandbox
  name cannot exceed 63 characters»). La ayuda de `--name` dice además que cada parte entre puntos empieza y acaba en
  letra o número, así que no puede acabar en `-`, y que `default` está reservado.
- `sbx create … claude` avisa de que «claude now ships as a kit» (el kit usa `docker.io/sbx/claude:latest`), aunque se
  le pase `-t <imagen>`. El sandbox lleva la regla de red del kit, que desaparece sola con `sbx rm`.
- `sbx ls --json` da un array de objetos con `name`, `id`, `agent`, `status` (`running` o `stopped`), `last_used_at`,
  `mounts`, `workspaces` y `created_at`.

### `sbx exec -it` y el pty

Medido con sbx 0.55 y la plantilla `agent-sandbox:latest`, en una VM creada como la de `run` y con un pty de Python
(`pty.openpty`, `TIOCSWINSZ` sobre el maestro para redimensionar, `TIOCSCTTY` en el hijo, escribir en el maestro para
teclear). Es lo que usa `run --terminal` ([ADR-25](ADR.md#adr-25--run---terminal-abre-el-tui-del-agente-y-deja-los-mismos-resultados)):

- `sbx exec -it` da un pty de verdad: dentro, `TERM=xterm-256color`, `COLORTERM=truecolor`, `tput colors` = 256 y
  `stty size` = el tamaño del pty del host. **Redimensionar el pty del host llega a la VM** (SIGWINCH y el tamaño nuevo).
- `sbx --no-input exec -it …` funciona igual que sin `--no-input`.
- Con la terminal en modo raw, el Ctrl+C (`\x03`) de la persona es un byte que va a lo que corra dentro: no genera SIGINT
  en el host.
- Matar el `sbx exec` del host deja el `claude` vivo dentro de la VM (como con `SIGTERM`, arriba) y no restaura el
  modo raw de la terminal. Da igual con la VM, que se borra, y el vigilante restaura la terminal con `termios`.

### Los códigos y las salidas de `exec`

- 124 es el `timeout` de dentro; 137, un `kill -9` dentro, también a través de `timeout` (no es un timeout); 127, que
  falta la orden; 125, que sbx no ha podido lanzarla (por ejemplo, «error: sandbox '<n>' not found»).
- `sbx exec` no mete nada suyo en stdout: lo que sale por él es solo lo de la orden, así que se puede comparar byte a
  byte. Sus avisos van a stderr.
- Con `SIGTERM` a un `sbx exec` del host, sbx sale con 1 («context canceled») y la orden **sigue viva dentro** hasta
  `sbx stop`. Por eso el límite va dentro, con `timeout`.
- Dentro de la VM, `java -version` escribe antes en stderr «Picked up JAVA_TOOL_OPTIONS:
  -Dhttp.proxyHost=gateway.docker.internal …»: Java va por el proxy de sbx.

### Montajes de solo lectura

- `sbx create … claude <proyecto> <proyecto>/.git:ro` deja `git log` funcionando, y `commit`, `branch`, `switch
  -c`, `stash` y borrar dentro de `.git` fallan con «Read-only file system».
- En un worktree, montar `:ro` el `.git` del repositorio principal (`git rev-parse --git-common-dir`) da lo
  mismo con `commit` y `switch -c`.
- Montar `:ro` un fichero suelto (el `.git` de un worktree) funciona y bloquea `git commit`.
- Una carpeta de resultados dentro del proyecto montada `:ro` (`<proyecto>/out:ro`) no se puede escribir.
- El `.git` se ve dentro de la VM: un `ls` de un subagente lo lista (visible, solo lectura).
- **Un `:ro` anidado dentro de una carpeta con escritura solo lo impone la VM.** El usuario del agente tiene `sudo`:
  con `sudo umount` o `sudo mount -o remount,rw` lo quita y escribe en el host. Medido en una VM real, también con el
  `<proyecto>/.git:ro` de un `run` sin opciones. Lo que se monta `:ro` fuera de toda carpeta con escritura lo impone
  el host y el agente no puede escribirlo.
- **Un fichero montado `:ro` que el host reemplaza deja de estar protegido.** `git config` reescribe así
  `.git/config`: después la VM puede escribirlo.
- Qué se hace con esto, en [ADR-21](ADR.md#adr-21--el-solo-lectura-dentro-de-una-carpeta-con-escritura-es-una-barrera-contra-accidentes-no-de-seguridad).

### `sbx exec` entrega stdout y stderr por separado

Las dos salidas llegan por tuberías distintas y en el host se pierde el orden entre ellas. Para tenerlo hay que
unirlas dentro de la VM (`sh -c 'exec "$@" 2>&1' sh …`), que es lo que hace [`exec`](implementacion/exec.md).

### La identidad de git

La VM no trae identidad de git, así que `git commit` falla aunque el `.git` se pueda escribir. Por eso con
`--git rw` agent-sandbox pone en ella `user.name` y `user.email` ([la VM](implementacion/vm.md#con---git-rw)). Lo que
se ponga así vale para el autor y para quien commitea: las `GIT_COMMITTER_*` del host no llegan a la VM.

### Red

- Por defecto sbx solo deja salir a una lista de hosts (`example.com` daba 403).
- `sbx policy allow network --sandbox <n> "**"` llega a todo, **incluida la red local y los puertos de la
  máquina real**: `host.docker.internal:3000` respondía 200, y es el `localhost:3000` del host.
- Con un `deny` del mismo sandbox de `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `127.0.0.0/8`,
  `169.254.0.0/16`, `100.64.0.0/10`, `fc00::/7`, `fe80::/10`, `::1/128`, `host.docker.internal`,
  `gateway.docker.internal` y `localhost`, todo eso da 403 y `example.com`, `github.com`, pypi y npm dan 200.
  Denegar `gateway.docker.internal` no rompe el proxy.
- sbx acepta `fc00::/7`, `fe80::/10` y `::1/128` tal cual en el `deny`, y `policy ls` muestra una regla
  `deny` por recurso.
- Dentro de la VM, `gateway.docker.internal` no resuelve (código curl 000, no 403). `host.docker.internal:PORT`
  y la IP de la red local del host dan 403, y el servidor HTTP del host no recibe nada. `example.com` da 200.
- Las conexiones directas, sin pasar por el proxy, no salen.
- Un `deny` del sandbox gana a su `allow **` y a los `allow` globales de sbx, que dejan pasar `github.com` y
  `**.github.com`.
- Lo denegado lo responde el proxy con `403 Forbidden` y «Blocked by local rule for api.github.com:443», pero
  `curl -sS` sale con 0: se reconoce por el texto o con `-w '%{http_code}'`, no por el código.
- Un `allow` del mismo recurso que un `deny` del mismo sandbox falla con código 1, y una regla repetida sale con 0
  («Already covered») y no se duplica.
- sbx guarda los hosts en minúsculas y un host inválido falla al momento. El `allow` se guarda con `[tcp]` y el `deny`
  con `[tcp,udp]`.
- `policy allow --sandbox <n>` falla si `<n>` no existe, y `policy rm` con `--no-input` y sin `--force` falla
  pidiendo `--force`. La regla del kit tiene `editable: false`.

### `GH_TOKEN` y el secreto `github`

- `GH_TOKEN` está en el entorno del proceso 1 del contenedor (no en ningún fichero de `/etc` ni del HOME). Su
  valor es un relleno del proxy (`gho_sbxproxymanaged000…`), no una credencial: contra `api.github.com/user`
  da 401 con él y sin él, mientras no haya secreto `github` en sbx.
- `env -u GH_TOKEN` lo quita del agente (`sbx exec -e GH_TOKEN=` lo dejaría vacío).
- Si sbx tiene un secreto global `github`, su proxy lo pone en las peticiones de **todos** los sandboxes.

### Borrar sandboxes

- `sbx rm --force <n>` de un sandbox que no existe sale con código 1 y `error: sandbox '<n>' not found` por
  stderr, igual que un fallo de verdad. `Sbx.rm` solo toma por «no existe» ese texto
  (`/agent-sandbox/lib/agent_sandbox/sbx.py`).
- `sbx stop` y `sbx policy ls <n>` de un sandbox que no existe fallan igual, con código 1. `sbx policy rm network
  --sandbox <n> --id <id>` no mira si existe: busca la regla en las de `<n>`.
- `sbx rm` directo borra también las reglas de red del sandbox (confirmado). Por eso la segunda señal usa `rm`
  sin `policy rm`.

### La VM se para sola

sbx **para el sandbox 30 s después de que se desconecte la última sesión `sbx exec`** («session disconnected, deferring
auto-stop … delay 30s» y luego «auto-stopped runtime»). Un `nohup … &` lanzado dentro muere con la VM. Un `sbx exec`
posterior la vuelve a arrancar: conserva el disco, pierde los procesos e imprime `✓ sandbox <n> — started` por stderr.
Un servidor que tiene que vivir toda la ejecución va, por tanto, en primer plano dentro de un `sbx exec` largo
(medido con `opencode serve`, que aguantó 50 s sin otra sesión; si se mata el `sbx exec` del host, el servidor de dentro
sigue). Matar el `sbx exec` del host tampoco mata un `curl -N` de dentro: lleva un `timeout` dentro de la VM.

### El estado de sbx

sbx guarda su estado (el login, la plantilla cargada y los sandboxes) en `$XDG_STATE_HOME/sandboxes`
(`~/.local/state/sandboxes` por defecto). Con un `XDG_STATE_HOME` vacío, `sbx ls` sale vacío y deja de ver los
sandboxes y el login. Por eso, para tener un registro propio sin perder sbx, las pruebas de integración de
[la gestión de ejecuciones](implementacion/pruebas.md) usan un `XDG_STATE_HOME` temporal que enlaza simbólicamente todo
lo del estado real salvo `agent-sandbox`.

### La regla fantasma de un sandbox borrado al arrancar

Si se hace `sbx rm` justo cuando el sandbox aparece como `running` y el agente aún no ha empezado a trabajar, sbx deja
una regla de red de origen kit que `sbx policy rm` rechaza:

- `policy ls` la muestra como `kit:agent-sandbox-X`, con `applies_to` `sandbox:agent-sandbox-X` y `editable: false`.
- `sbx policy rm` dice «is managed by a kit and is recreated at sandbox create; it cannot be removed».
- Se quita creando otra vez un sandbox con el mismo nombre (`sbx create claude --name <mismo nombre> <carpeta>`) y
  borrándolo con `sbx rm --force <nombre>`.
- Con un `stop` normal, con el agente ya ejecutando, no pasa. Las pruebas de integración de `stop` y de las
  huérfanas esperan a que el agente haya lanzado su orden antes de parar o matar.

### Lo que usa `setup` de sbx

Las formas de sbx 0.55 de las que depende [`setup`](implementacion/setup.md), observadas a mano:

- **`sbx version`** da la versión del cliente y no consulta el daemon, así que el daemon se comprueba
  con `sbx ls --json`.
- **`sbx daemon`** tiene los subcomandos `log-level`, `logs`, `restart`, `start`, `status` y `stop`.
- **`sbx secret ls -g --json`** da un objeto con `secrets`, una lista de `{scope, type, name, secret}`: de ahí sale la
  lista de nombres (`anthropic`, `github`...). El campo `secret` (el estado o la clave) no se lee.
- **`sbx secret set --help`** lista los servicios que admite en una línea «Available services: anthropic, copilot, cursor,
  devin, droid, github, google, groq, mistral, nebius, openai, openrouter, xai». De esa línea sale la lista que enseña
  `setup`; si algún día no se entiende, usa esa misma lista escrita en `sbx.KNOWN_SERVICES`.
- **El aviso de reinicio del daemon** («Docker Sandboxes has been updated and needs to restart…» o, con `--no-input`,
  «daemon restart declined by user; run sbx daemon restart») no se ha podido provocar (haría falta actualizar sbx): `setup`
  se fía de dos marcas sacadas de los textos del binario de sbx 0.55 (`needs to restart` y `sbx daemon restart`), sin
  saber por cuál de las dos salidas sale.
- **Sin la sesión de Docker** (sbx 0.57), `sbx ls --json` sale con 1 y «error: not signed in to Docker / try: sbx login» en
  stderr, también con `--no-input`; `sbx secret ls -g --json` contesta igual. `sbx login` da una dirección y un código para
  el navegador y espera; con Ctrl+C sale con 1.
- **El proxy cambia las credenciales de la VM por las de sbx**: con un token falso o un `expiresAt` pasado en el
  `~/.claude/.credentials.json` de la VM, Claude contesta igual. Lo que hay en la VM no dice si el login ha caducado:
  solo lo dice una petición a Claude. Sin ese fichero no la hace («Not logged in · Please run /login»).
- **Un token rechazado** (visto en el host, con uno falso) hace que `claude -p --output-format json` salga con 1,
  `is_error` y `api_error_status` 401. Sin red reintenta durante minutos: por eso el «hola» de `setup` lleva `timeout`.
- **Sin comprobar con sbx de verdad:** el login de Claude de `setup` (`sbx run claude --name agent-sandbox-login --rm` con
  la terminal de la persona, sin `--no-input`), el borrado de restos y el reinicio del daemon. Solo están en los tests,
  con el sbx falso.

### Skills

- Con `--skills off` y los workspaces `<kit>/skills:ro`, `<kit>/agents:ro`,
  `~/.claude/skills:/home/agent/.claude/skills:ro` y `~/.claude/agents:/home/agent/.claude/agents:ro`,
  `claude -p` lista en `init` los skills globales, los del proyecto (un enlace `.claude/skills/nestjs` → kit)
  y los agentes globales. `touch` en ellos falla.
- Sin `--skills off` (por defecto es `readonly`), sbx monta un almacén de skills compartido de solo lectura en
  `/home/agent/.claude/skills`, con los skills de la persona: `touch` da «Read-only file system» y `rm -rf`, «busy».
- El kit de sbx deja en la VM su `~/.claude/CLAUDE.md` (unos 21 KB de instrucciones del sandbox: red, proxy,
  paquetes, git) y su `~/.claude/settings.json` con `hooks` (`Stop`, `StopFailure`, `UserPromptSubmit`,
  `Notification`) y `statusLine` que llaman a `/usr/local/bin/sbx-claude-hook`. **Ese binario no está en la
  plantilla**, así que los hooks fallan siempre (en modo SDK sin que se vea; en el TUI, «hook failed» tras cada
  mensaje): agent-sandbox quita esas dos claves al crear la VM ([los hooks de sbx](#los-hooks-de-sbx-de-la-vm)).

### Las plantillas

- sbx no ve las imágenes del Docker del host: hay que hacer `docker image save` y `sbx template load`.
- `sbx template ls --json` da un array de objetos con `id`, `repository`, `tag`, `digest`, `flavor`, `created_at`
  (RFC 3339, UTC) y `size`. El nombre se guarda normalizado (`x:v1` sale con `repository` `docker.io/library/x` y
  `tag` `v1`), `created_at` es la fecha de creación de la imagen, no la de la carga, y su `id` no es el de Docker.
- `sbx template inspect` solo funciona con `--cloud`: no sirve para las plantillas locales. `sbx template rm` pide
  confirmación: sin terminal va con `-f`.
- Al crear el primer sandbox con una plantilla, sbx le añade el kit de claude y deja una segunda etiqueta
  `docker.io/library/sandbox-kit-assembled:<hex>` sobre la misma imagen. Solo guarda la última: las anteriores
  desaparecen sin que nadie las borre. No hay que tocarlas.
- `docker build --pull` trae la base de Docker Hub si hay una más nueva y entonces mueve la etiqueta local de Docker.
  La plantilla de sbx con ese nombre no cambia.

## Claude Code

### Preguntas

- `claude -p` normal **no ofrece** `AskUserQuestion` (no sale en el evento `init`), y `--tools
  default,AskUserQuestion` no lo cambia: un hook `PreToolUse` nunca saltaría.
- En **modo SDK** sí la ofrece: `claude -p --input-format stream-json --output-format stream-json --verbose
  --permission-prompt-tool stdio`.
  - El prompt entra por stdin: `{"type":"user","message":{"role":"user","content":"…"}}`.
  - Al preguntar llega por stdout `{"type":"control_request","request_id":…,"request":{"subtype":"can_use_tool",
    "tool_name":"AskUserQuestion","input":{"questions":[…]}}}`.
  - Se contesta por stdin con `{"type":"control_response","response":{"subtype":"success","request_id":…,
    "response":{"behavior":"allow","updatedInput":{…input, "answers":{"<pregunta>":"<respuesta>"}}}}}`. El
    agente recibe «Your questions have been answered: …» y sigue en la misma sesión.
  - Probado desde el host a través de `sbx exec -i -w <proyecto> <n> timeout 300 claude …`, con
    `--dangerously-skip-permissions` dentro de la VM y con esperas de 150 s y de 12 minutos antes de
    contestar. El login entra por el proxy de sbx: no hace falta nada en la VM.
  - Con `--dangerously-skip-permissions` **solo llega `control_request` para `AskUserQuestion`**: ni para
    `Write`, `Bash` ni `Agent`.
  - Denegar `AskUserQuestion` con `behavior: "deny"` y un mensaje da un `tool_result` con `is_error: true` y
    ese mensaje, y el agente sigue.

### Cómo pregunta Haiku

Medido con Haiku en las pruebas de integración de las preguntas y a mano, con un prompt que empieza «Use the
AskUserQuestion tool to ask me …» y dos opciones de nombre inventado:

- Usa la herramienta a la primera, con **una sola pregunta de selección** con las dos opciones (`multiSelect`
  `false`). Por su cuenta añade un `header` (por ejemplo «Animal») y pone en la `description` de cada opción el mismo
  texto que la etiqueta.
- Hasta que le contestan no hace nada más. Cuando le contestan, **respeta la respuesta**: contesta con la opción
  elegida, y solo esa.
- Con `wait_expired` (el `deny` de «decide tú») elige una opción y lo dice en su respuesta final; en la prueba eligió
  la primera.
- La pregunta aparece unos 2 s después de arrancar Claude. Con `--wait 5` y nadie que conteste, `waiting_ms` salió
  en torno a 5012.
- Una ejecución con una pregunta tarda 18-25 s y cuesta unos 0,006 USD.

### La terminal real (un pty)

Comprobado a mano con un pty (no hay prueba automática de la terminal de las preguntas, ver [pruebas](implementacion/pruebas.md)):

- La terminal de `run` en un pty enseña la pregunta numerada (`Pregunta 001 (main) del agente:`, y las opciones
  `1) …`, `2) …`) y espera.
- Si otra vía contesta antes (`answer` lanzado en otro pty, o un fichero escrito con un temporal y `mv -n`), la
  terminal de `run` dice que la pregunta ya está contestada y quién lo hizo, y no escribe nada. La respuesta que se
  queda es la primera.

### El TUI de Claude en la VM

Medido a mano con el pty de [arriba](#sbx-exec--it-y-el-pty) y Claude Haiku. Es lo que lanza `run --terminal`
(`sbx exec -it -w <proyecto> <vm> env -u GH_TOKEN claude --dangerously-skip-permissions --model haiku "Responde solo: HOLA"`):

- El TUI se pinta bien (color verdadero). El prompt del argumento entra como primer mensaje y se contesta; lo tecleado
  después (texto y `\r`) también. Sin el argumento, el TUI arranca vacío esperando. En modo bypass no pide
  confirmación: la VM ya trae `bypassPermissionsModeAccepted` y `skipDangerousModePermissionPrompt`. Arranca en unos 10 s.
- `/exit` + Intro sale con 0. Ctrl+C **le llega a Claude**, no al host: dos seguidos con 0,3 s entre ellos salen con 0;
  con 1 s entre ellos no sale («ctrl+c again to exit»).
- La conversación queda en `~/.claude/projects/<proyecto>/<session_id>.jsonl` como en modo SDK. Los mensajes del
  prompt inicial y los tecleados llevan `origin: {"kind": "human"}`.

### Los hooks de sbx de la VM

El kit de sbx escribe al crear la VM `~/.claude/settings.json` con `hooks` (`Stop`, `StopFailure`, `UserPromptSubmit`,
`Notification`) y `statusLine` que llaman a `/usr/local/bin/sbx-claude-hook`, que **no existe** en la plantilla. En el TUI
salen «UserPromptSubmit hook failed … sbx-claude-hook: not found» tras cada mensaje; en modo SDK fallan sin que se vea.
Quitando esas dos claves del fichero desaparecen. El resto del fichero (`permissions.defaultMode: bypassPermissions`,
`bypassPermissionsModeAccepted`, `skipDangerousModePermissionPrompt`, `themeId`, `alwaysThinkingEnabled`) se deja, y
los hooks del `.claude/settings.json` del proyecto siguen funcionando. Es lo que hace agent-sandbox
([ADR-26](ADR.md#adr-26--la-vm-se-crea-sin-los-hooks-de-sbx), [la VM](implementacion/vm.md)).

### El MCP `mcp-gateway`

sbx pone en `~/.claude.json` de la VM un MCP `mcp-gateway` (`http://mcp-gateway.docker.internal/mcp`), la pasarela de
`sbx mcp`. En una primera prueba el TUI dijo «1 MCP server needs authentication · run /mcp» y en la segunda no: el aviso
sale solo a veces y no impide trabajar. Se deja (ADR-26).

### El stream-json

- Cada bloque de una respuesta (`thinking`, `text`, `tool_use`) llega como un evento `assistant` separado con el
  mismo `message.id`. El `thinking` llega vacío, con una `signature`.
- Los eventos de subagentes (`assistant` y `user`) llevan `parent_tool_use_id` (el `tool_use` que los lanzó),
  `agent_id` (el `agentId` de `subagents/agent-<id>.jsonl`), `subagent_type` y `task_description`. La
  herramienta que los lanza se llama `Agent` (el `init` lista también `Task`).
- Hay eventos `system` `task_started`, `task_progress`, `task_updated` y `task_notification`, con `task_id`
  igual que el `agent_id`, `tool_use_id` y `subagent_type`. También `rate_limit_event` y `system`
  `commands_changed` y `thinking_tokens`: agent-sandbox los ignora.
- `system/init` trae `claude_code_version`, `model`, `session_id`, `skills` y `agents`.
- El `result` real trae `subtype`, `is_error`, `result`, `duration_ms`, `duration_api_ms`, `num_turns`,
  `total_cost_usd`, `usage` (con `output_tokens_details.thinking_tokens`), `modelUsage` (por modelo:
  `inputTokens`, `outputTokens`, `cacheReadInputTokens`, `cacheCreationInputTokens`, `costUSD`,
  `thinkingTokens`), `permission_denials`, `subagent_stats`, `api_error_status`, `session_id`, `stop_reason`
  y `terminal_reason`.
- Tras el `result` hay que cerrar stdin: `claude` sale entonces con 0.

### La salida estructurada (`--json-schema`) en modo SDK

Medido con Haiku, en una VM de agent-sandbox, con la orden de `claude.build_argv` más `--json-schema '<esquema>'`:

- El evento `{"type":"result"}` **trae `structured_output`** (el objeto, por ejemplo `{"suma":5,"palabra":"hola"}`), y su
  `result` es ese mismo objeto como texto JSON.
- El agente lo entrega con una herramienta `StructuredOutput` (sale en `tools` del `init` y como un `tool_use` más en el
  stream). No genera `control_request`.
- **`subtype: "success"` e `is_error: false` no garantizan que haya `structured_output`.** Si el agente acaba sin llamar a
  la herramienta, Claude le insiste con un mensaje `user` «[structured-output-enforce] You MUST call the StructuredOutput
  tool…»; si aun así no la llama, el `result` llega con `structured_output: null`. Quien lo use tiene que mirar el campo.
  Cómo lo pasa `run --json-schema`, en [Claude en modo SDK](implementacion/claude.md).

### `/<skill> <fichero>` en modo SDK

Un primer mensaje `user` `/<skill> <fichero>` por stdin **se expande igual que con `claude -p "/<skill> <fichero>"`**,
también con un skill de `~/.claude/skills` de la VM que lleva `disable-model-invocation: true`. En los dos, la
conversación nativa empieza con una línea `user` con `<command-name>/<skill></command-name>` y
`<command-args><fichero></command-args>`, y otra con `isMeta` con el cuerpo del `SKILL.md` (`Base directory for this
skill: …` y `$ARGUMENTS` ya sustituido), sin pasar por la herramienta `Skill`.

### Cortar `AskUserQuestion` en modo SDK

Medido con un prompt que pide usar `AskUserQuestion`, con `--json-schema`:

- **Rechazarla al llegar el `control_request`** (`behavior: "deny"` con `claude.WAIT_EXPIRED_MESSAGE`): el agente
  decide él y acaba con su `structured_output`. La pregunta rechazada **aparece en `permission_denials`** del `result`
  (con `tool_name`, `tool_use_id` y `tool_input`), así que ese recuento incluye las preguntas rechazadas.
- **`--disallowedTools AskUserQuestion`**: la herramienta no sale en `tools` del `init` y no llega ningún
  `control_request`, con `permission_denials` vacío. Pero Haiku la buscó con `ToolSearch`, no decidió por su cuenta:
  hizo la pregunta como texto, se negó a rellenar la salida y el `result` acabó con `subtype: "success"` y
  `structured_output: null` (una sola ejecución).

Por eso `--no-ask` la rechaza en el `control_request`
([ADR-20](ADR.md#adr-20--con---no-ask-toda-pregunta-se-rechaza-y-decide-el-agente)).

### La conversación nativa de Claude

Medida con Claude Code 2.1.346 (Haiku), tal como queda en la VM. agent-sandbox solo la lee
con `--terminal` ([las métricas](implementacion/TEMA.md)):

- **Dónde**: `~/.claude/projects/-<ruta del proyecto con guiones>/<session_id>.jsonl` en la VM, y `memory/`
  (también un directorio `memory` vacío del home del host, montado). `tar -C /home/agent/.claude/projects -cf - .`
  por `sbx exec` lo devuelve todo. Tras un `timeout` (código 124) la conversación sigue en la VM y se puede
  recoger.
- **Subagentes**: `<session_id>/subagents/agent-<agentId>.jsonl` y `agent-<agentId>.meta.json`, con `agentType`,
  `description`, `toolUseId`, `spawnDepth`, `requestShape` (`"background"`), `model` y `finished`. La primera línea
  del subagente es un `user` con el prompt que le escribió el principal (`isSidechain: true`, con su `agentId`).
- **Tamaño**: unas 50 líneas por ejecución como mínimo, con unos 20 campos de contabilidad en cada línea.
- **Tipos de línea que son ruido**: `attachment` (lleva el `CLAUDE.md`, los skills y los `system-reminder`),
  `queue-operation`, `session-owner` (con `accountUuid` y `organizationUuid`: datos personales), `api-request`,
  `api-request-blob`, `api-request-route`, `api-request-shape`, `data-flow-records`, `atis-latch`, `last-prompt`,
  `tools-used`, `cost-state` y `system` (`stop_hook_summary`). Los que cuentan son `user` y `assistant`.
- **`user` de la persona**: `message.content` es un texto y la línea lleva `promptSource: "sdk"`.
- **`assistant`**: un bloque (`text`, `thinking` o `tool_use`) por línea, todas con el mismo `message.id`. El
  `thinking` llega siempre vacío, con una `signature` larguísima.
- **`tool_result`**: va en una línea `user`, con `message.content` como lista de bloques, y su `content` es un texto
  o una lista `[{type: "text", text}]`. Los errores llevan `is_error: true` y, en `Bash`, el texto empieza por
  `Exit code N`; otros resultados vienen sin `is_error` o con `false`. El `tool_result` principal de la herramienta
  `Agent` trae texto añadido por Claude.
- **Subagente en segundo plano** (lo que hace Claude por defecto, con `Explore` en Haiku): el `tool_result` de
  `Agent` es «Async agent launched successfully…» con el `agentId`, y el subagente escribe su fichero mientras el
  principal sigue. Al acabar, Claude mete en la sesión principal una línea `user` con `isMeta` y un
  `system-reminder` y otra con `origin.kind: "task-notification"`: no son de la persona. Pidiendo `run_in_background
  false` y esperar, el subagente `Explore` fue en primer plano las 4 veces que se probó.
- **Error de la API**: una línea `assistant` sintética, con `message.model: "<synthetic>"`, `isApiErrorMessage:
  true`, `error: "model_not_found"` y `apiErrorStatus: 404` (probado con un modelo que no existe). El `result` de
  `stream-json` la da como `subtype` `success` con `is_error` y `terminal_reason: "api_error"`. No se pudo
  provocar un error de cuota.

### Lo que queda al salir del TUI (`cost-state` y ficheros de sesión)

Medido con Claude Code 2.1.357 y Haiku, con `run --terminal --no-user-config` sobre un proyecto mínimo y, para las
señales y `/resume`, con una VM creada a mano.

**Cuándo hay `cost-state`.** Claude escribe la línea al **cerrar una sesión** dentro del proceso, no durante la
conversación ni al acabar un turno:

| Cómo se cierra | `cost-state` |
|---|---|
| `/exit` (código 0) | Sí |
| Ctrl+C dos veces (código 0) | Sí |
| `/clear` y `/resume <id>` | Sí, en el fichero de la sesión que se deja, en el momento |
| `kill` de `claude` dentro de la VM con `SIGTERM` (143), `SIGHUP` (129) o `SIGINT` (0) | Sí |
| `agent-sandbox.sh stop` (`stopped`, código 4) | Sí: matar el `sbx exec` del host no lo cierra, pero agent-sandbox manda SIGTERM a `claude` antes de recoger |

Tampoco la tiene la sesión abierta mientras se trabaja. No se ha probado qué deja un `SIGKILL` ni `/compact`.

**La línea** no lleva `timestamp` ni `uuid`:

```json
{"type": "cost-state", "sessionId": "<uuid>", "totalCostUSD": 0.01141429, "totalAPIDuration": 7862,
 "totalAPIDurationWithoutRetries": 7851, "totalToolDuration": 5, "totalLinesAdded": 0, "totalLinesRemoved": 0,
 "totalDuration": 24679, "startTime": 1798048778312,
 "modelUsage": {"claude-haiku-5-5": {"inputTokens": 2880, "outputTokens": 416, "thinkingTokens": 256,
   "cacheReadInputTokens": 267954, "cacheCreationInputTokens": 51744, "cacheCreationEphemeral5mInputTokens": 28134,
   "cacheCreationEphemeral1hInputTokens": 23610, "webSearchRequests": 0, "costUSD": 0.01141429}},
 "hasUnknownModelCost": false}
```

Las duraciones van en milisegundos y `startTime`, en milisegundos desde 1970.

- **Es el total de la sesión, no un incremento.** En un fichero puede haber varias: al salir salen dos seguidas
  (solo cambia `totalDuration`) y una sesión reanudada tiene la de cada cierre, la última con lo anterior sumado.
  **Vale la última de cada fichero, y se suman las de los ficheros.**
- **Incluye a los subagentes** (`cacheCreationEphemeral5mInputTokens` coincidía con la escritura de caché del
  subagente). No tienen `cost-state` propio.
- **Incluye peticiones que no quedan como mensajes** (el título y otras que Claude hace por su cuenta), así que da
  bastante más que la suma de `message.usage`. En la ejecución del ejemplo, con las líneas de los mensajes salían 12
  de entrada, 274 de salida y 140910 de caché leída, frente a 2880, 416 y 267954.
- Una sesión sin ninguna petición (`/clear` y `/exit` seguidos) la tiene con `totalCostUSD` 0 y `modelUsage` `{}`.
- **Al reanudar una sesión cuyo último cierre no dejó `cost-state`** (un `SIGKILL`), la última línea del fichero es la
  del cierre anterior y se queda corta (deducido de lo de arriba, no probado).

**`/clear` abre otro fichero** `<sesión nueva>.jsonl`, y su `cost-state` **empieza de cero**: no arrastra lo anterior.
`/resume <id>` sigue escribiendo en el fichero de esa sesión y su `cost-state` parte del que tenía (no suma el de la
sesión desde la que se reanuda). Así que sumar la última de cada fichero no cuenta nada dos veces. Lo demás del
fichero nuevo:

- Una línea `{"type": "derived-from", "v": 1, "sessionId": "<esta>", "sessions": [{"type": "claude_code_session",
  "id": "<la anterior>", "via": "clear"}]}`, con `via: "resume"` en la reanudada.
- El `/clear` queda como dos líneas `user` sin `origin`: un `<local-command-caveat>` con `isMeta` y
  `<command-name>/clear</command-name>…` sin él.
- Puede tener `<sesión nueva>/subagents/agent-<id>.meta.json` copiado de la anterior **sin su `.jsonl`**: los
  subagentes se cuentan por los `agent-*.jsonl`.

**Nombres y orden.** El fichero es `<session_id>.jsonl`, un UUID al azar: el nombre no ordena. Se ordena por el
`timestamp` de sus líneas (las primeras, como `mode`, no lo llevan), pero con `/resume` las sesiones se intercalan:
la última conversación es la del mensaje `assistant` más reciente, no la del fichero que empezó más tarde ni la del
`mtime` más nuevo (tras `/clear` y `/exit` es una sesión sin respuesta).

**Sin `cost-state`** solo queda `message.usage` de cada línea `assistant`: `input_tokens`, `output_tokens`,
`cache_read_input_tokens`, `cache_creation_input_tokens`, `output_tokens_details.thinking_tokens`,
`cache_creation.ephemeral_5m_input_tokens` y `ephemeral_1h_input_tokens`, entre otros; el modelo, en `message.model`.
Un mensaje va en una línea por bloque y **todas repiten el mismo `usage` entero**: se cuenta una vez por
`message.id`. Hay que sumar también los ficheros de los subagentes. No hay coste, y las líneas `api-request` no
llevan tokens.

**Un prompt que empiece por `-`** lo toma `claude` por una opción (`error: unknown option '-hola'`, código 1),
también si después del guion hay un espacio. Con `--` delante (`claude … -- "-hola"`) entra como prompt, en el TUI y
con `-p`.

### Subagentes en segundo plano en modo SDK

Medido con Claude Code 2.1.353 y Sonnet, en una VM, lanzando `claude` como el `Runner` (stream-json por stdin, que
se cierra con el primer `result`) con subagentes que tardan 60-90 s:

- **Es el modelo quien decide.** Con prompts que piden las tareas una detrás de otra (también con el `do-plan-aplicar`
  real y un plan de dos checks), pidió `run_in_background: false` las 6 veces, y todo fue seguido (≈200 s para dos
  subagentes de 90 s). En un plan real de tres fases llamó a `Agent` sin el parámetro: el subagente fue en segundo
  plano (`Async agent launched successfully…`) y el principal esperó con `sleep 600; echo ok`, `sleep 420`... El
  `sleep` compuesto no lo bloquea el hook de los `sleep` sueltos, y el aviso del subagente no llega hasta que vence:
  se perdían de 4 a 8 minutos por tarea.
- **Si el principal acaba su turno** con subagentes en segundo plano (lo hizo al pedírselo en el prompt), emite un
  `result` a los pocos segundos («siguen trabajando»). Claude sigue vivo aunque se cierre stdin: cada aviso de un
  subagente lo despierta y emite otro `result` (con tres subagentes en paralelo, cuatro `result`). El `Runner` cierra
  stdin con el primero y mata a Claude a los `EXIT_GRACE_S` (60 s): con subagentes más largos, la ejecución acaba como
  `completed` con el trabajo a medias.
- **Con `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`** la herramienta `Agent` no ofrece `run_in_background`: el modelo
  nunca lo pasó, y cuando el prompt pedía `run_in_background: true`, el subagente fue igualmente en primer plano y hubo
  un único `result` (68 s). Tres `Agent` en un mismo mensaje fueron en paralelo (69 s, igual que sin la variable), y
  el principal recibió los tres resultados juntos al acabar el último.
- **Con `--append-system-prompt`** pidiendo subagentes en primer plano y nunca `sleep`, el modelo pidió
  `run_in_background: false` todas las veces, también contra un prompt que pedía segundo plano.

Por eso se lanza con la variable ([ADR-24](ADR.md#adr-24--claude-se-lanza-sin-tareas-en-segundo-plano)).

### Tiempos

- Un run trivial con Haiku ha tardado unos 12 s, según el prompt (la cifra de 19-25 s del final es de otra medida).
- Un run largo (un prompt que pide ejecutar `python3 -c 'import time; time.sleep(120)'`) está `running` y con el
  agente ya lanzando el `sleep` a los 10-15 s. Un `stop` normal sobre él tarda 5-8 s: parar al agente, escribir
  `result.json` y borrar la VM.
- Tras un SIGKILL al vigilante, el lanzador (`agent-sandbox.sh`) sale con 137. El `sbx exec` del agente, que va en su
  propia sesión, puede seguir vivo, y la VM sigue viva: los borra la limpieza de la ejecución huérfana ([registro](implementacion/registro.md)).
- En el resumen de una ejecución parada con `stop` sale `Coste: ?`: no llegó el `result` de Claude, que es de donde
  sale el coste.
- Un `sleep` suelto lo bloquea un hook de Claude (Haiku lo relanza en segundo plano): en los prompts de prueba se
  usa `python3 -c 'import time; time.sleep(N)'`.
- Una ejecución mínima con Haiku tarda 19-25 s de pared y cuesta 0,006-0,008 USD; con una pregunta, 18-25 s y unos
  0,006 USD ([cómo pregunta Haiku](#cómo-pregunta-haiku)).

## Las opciones para quien lo lanza desde un programa

Comprobado de punta a punta, con sbx de verdad y Claude Haiku
([pruebas](implementacion/pruebas.md#integración-testsit)):

- **`exec`**: una orden que acaba con 0 da 0 y `completed`; con `exit 3`, 1, `failed` y `command_exit_code` 3; con
  `--timeout 5` y un `sleep 60`, 3 y `timeout`. `exec.log` recoge stdout y stderr, también lo escrito antes de vencer
  el límite.
- **`run --git rw` sobre un worktree**: el commit queda en la rama del worktree en el host y `main` no se mueve. Con
  la identidad en `GIT_AUTHOR_NAME` y `GIT_AUTHOR_EMAIL`, es la del autor y la de quien commitea. `result.json` da
  `git_branch`, `git_commit`, `git_commit_end` y `commits`.
- **`--no-user-config --skills <dir>`**: `/<skill> <args>` se expande, el skill de `<dir>` sale en el `init` y no se
  ve ninguno de `~/.claude/skills`.
- **`--mount`** (una carpeta de fuera del proyecto): se lee por su ruta del host; sobrescribir, crear y borrar en
  ella fallan.
- **`--no-ask`**: con un prompt que pide preguntar, Haiku pregunta, `progress.log` lleva «Pregunta rechazada
  (--no-ask)» y acaba en `completed`, sin `questions/` y con `questions` y `waiting_ms` a 0.
- **`--json-schema`**: `structured_output` llega y cumple el esquema.
- **`--then-prompt`**: el segundo prompt lee un fichero que el primero dejó en `/tmp` de la VM, no sabe lo que se habló en
  el primero y ve `AGENT_KIT_SITIO=sandbox`. Cada uno trae su gasto, y el de arriba es la suma.

**La VM está en UTC**, no en la zona del ordenador: la hora que escribe un programa de dentro lleva `+00:00`.

## La plantilla

`agent-sandbox:latest`, medida con `setup` en una máquina real:

- **Tamaño**: 5.610.074.595 bytes en sbx (5,2 GiB) y 5.529.048.279 en Docker.
- **Tiempo**: 3 min 32 s: construir 2 min 10 s, guardar el tar 59 s y cargarlo en sbx 24 s.
- **Qué pesa**: la caché de Maven (Spring Boot 4.2.0, con Hibernate 7) son 102 MB y los navegadores de
  Playwright, 719 MB.
- La base (`docker/sandbox-templates:claude-code-docker`, Ubuntu 26.04) ya trae uv y pip, OpenJDK 25, Node 22, npm,
  Docker con su motor ([cómo va](#docker-dentro-de-la-vm)), gh, jq, curl, git y python3. Con `-t` esa imagen y
  `sbx create opencode`, no hay `opencode`.
- **Node LTS** es el 26 («Lithium») a 12-12-2026: se baja el tar de nodejs.org con la versión que marca
  `index.json` y se instala en `/usr/local`, que va antes que `/usr/bin` en el PATH.
- Los navegadores de Playwright (chromium) van en `/opt/ms-playwright` (`PLAYWRIGHT_BROWSERS_PATH`), que es
  del usuario `agent`: si el `@playwright/test` de un proyecto pide otro chromium, `pnpm exec playwright install
  chromium` lo baja allí. Con la carpeta solo de lectura fallaba, y los proyectos acababan cambiando
  `PLAYWRIGHT_BROWSERS_PATH` en sus scripts.
- Java 25 es el de por defecto y el 21 también está instalado.
- **Versiones medidas**: Maven 3.9.12, Angular CLI 22.3.1, Nest CLI 12.0.15, OpenCode v2.5.1, Claude 2.1.346,
  cliente de PostgreSQL 18.7, mysql 8.4.13, uv 0.13.4 y Chrome 159.
- `https://opencode.ai/install` solo instala OpenCode 1 (1.19.6): OpenCode 2 se instala con
  `https://opencode.ai/v2/install`.
- Al reconstruir, `setup` borra la imagen anterior de Docker, que se queda sin etiqueta.

### Docker dentro de la VM

Medido con sbx 0.57 y la plantilla sobre `claude-code-docker`:

- La variante `claude-code-docker` lleva `docker-ce`, `containerd.io` y la etiqueta `com.docker.sandboxes.start-docker=true`,
  que hereda la plantilla. Con ella sbx arranca `dockerd` (29.9.2) al crear la VM. La variante `claude-code` solo trae el
  cliente: no existe `/var/run/docker.sock`.
- `mariadb:11` arranca, responde, publica su puerto en la VM y aguanta un `docker stop` y un `docker start`.
- **La red de los contenedores es la de la VM**, también con `--privileged --network host`: internet da 200; por el proxy,
  `host.docker.internal`, `localhost` y la red local dan 403, y las conexiones directas a esas direcciones no llegan.
- El agente tiene todos los permisos (`CapEff` `1ffffffffff`; con `claude-code`, `a82425fb`). Aun así, lo montado `:ro`
  fuera de toda carpeta con escritura no se puede escribir, ni como root ni volviéndolo a montar. Lo que está
  dentro de una, sí, [igual que con `claude-code`](#montajes-de-solo-lectura).

## OpenCode

Medido con OpenCode 2.5.1 dentro de la VM, con el modelo gratis `opencode/big-pickle` y a mano con `curl` por `sbx exec`.
Cómo lo usa agent-sandbox, en [OpenCode por dentro](implementacion/opencode.md); por qué se lanza así, en
[ADR-12](ADR.md#adr-12--opencode-se-lanza-con-opencode-serve-y-se-le-habla-por-su-api-http).

### El servidor

- `opencode` está en `/home/agent/.opencode/bin/opencode`; `opencode --version` da `opencode v2.5.1`. La versión de
  OpenCode del host (2.0.32) es otra: vale la de la VM.
- `sbx create opencode -t docker.io/library/agent-sandbox:latest …` tarda unos 5 s y da por stderr un aviso inocuo («no
  OpenAI credentials available; opencode will start logged-out…»).
- `opencode run` **cancela** la herramienta `question` («This non-interactive run cannot ask the user questions…»), también
  con `--server`: el agente decide. Con `opencode serve` sí se puede preguntar.
- `opencode serve` acepta `--hostname`, `--port`, `--cors`, `--service` y `--stdio`, y respeta host y puerto. Está listo
  en 300-550 ms.
- **Contraseña.** Autenticación básica con usuario `opencode`. Se acepta por `OPENCODE_SERVER_PASSWORD`, y con la variable
  puesta el servidor no imprime nada. Sin ella, imprime por stdout `server password <43 caracteres base64url>` después de
  `server listening on http://127.0.0.1:4096` (no va al log de OpenCode).
- **Salud.** `GET /api/info` con la contraseña da 200 con `{"version":"2.5.1","pid":…,"hostname":…,"urls":[…],
  "paths":{…},"capabilities":{…}}`. `GET /` y las rutas que no son `/api/*` dan 200 `text/html` **sin** contraseña, así que
  no sirven de comprobación. Cualquier `/api/*` sin contraseña o con una mala da 401 `{"_tag":"UnauthorizedError",…}`.
- **Parada.** SIGTERM lo para en menos de 300 ms y cierra los SSE. `timeout 3 opencode serve` sale con 124. Con el puerto
  ocupado sale con 1 (`ServeError`). Un segundo `opencode serve` deja suelto un proceso `opencode serve --service`
  (inocuo: la VM se borra).
- Su log (`~/.local/share/opencode/log/opencode.log`) es texto (`timestamp=… level=INFO … message="…"`), una línea por
  petición HTTP y sin la contraseña.
- Cada `sbx exec` cuesta unos 0,45 s (425-540 ms), también con `-i` y cuerpo por stdin.
- Con `.git:ro`, `git commit` falla («Unable to create '…/.git/index.lock': Read-only file system», código 128) y OpenCode
  no se queja del `.git` de solo lectura (su snapshot va a un git aparte).

### Entorno de la VM y permisos

- El kit de sbx pone en el entorno claves de relleno (`OPENAI_API_KEY`, `OPENROUTER_API_KEY`… con valor
  `proxy-managed…`), `GH_TOKEN=gho_sbxp…` y variables de proxy. Los secretos de servicio de sbx (`sbx secret set
  <servicio>`: anthropic, copilot, cursor, devin, droid, github, google, groq, mistral, nebius, openai, openrouter, xai) los
  pone su proxy.
- **`OPENCODE_CONFIG_CONTENT` solo lo pone el kit en `sbx run`, no en `sbx exec`.** Sin permisos explícitos, un `read` de
  `*.env` o `*.env.*` genera `permission.asked` y la sesión se queda colgada sin `outcome`. Funcionan las dos vías: lanzar
  `serve` con `OPENCODE_CONFIG_CONTENT={"permission":{"*":"allow"}}` y crear la sesión con `"permissions":[{"action":"*",
  "resource":"*","effect":"allow"}]`.
- OpenCode **no lee `~/.claude/agents`**, solo `~/.claude/skills` (por `GET /api/skill`). En su VM no existe
  `~/.claude/CLAUDE.md`: las instrucciones del kit de sbx están en `/home/agent/.config/opencode/AGENTS.md` (unos 17 KB,
  escribible por `agent`), que OpenCode carga como `agents_global`.
- **El secreto `anthropic` de sbx no sirve para OpenCode** (`anthropic/*` da `provider.auth` 401). Con el login de la
  máquina solo van los modelos gratis `opencode/*` (`big-pickle`, `deepseek-v4.1-flash-free`, `flint-v1.1-free`,
  `hy4-flash-free`, `iceman-free`, `mimo-v2.6-flash-free`, `muse-ember-1.1-free`, `nemotron-3.5-lightning-free`,
  `nemotron-3.5-super-vl-free`, `subq-savant-1.4-free`, `tidepool-alpha-free`); los de pago necesitan un secreto propio de
  su proveedor (`sbx secret set openai|openrouter|…`). `opencode models` lista también `anthropic/*`, `google/*`… que no
  funcionan sin credencial.

### Cómo se habla con la API

`sbx --no-input exec [-i] <n> curl -s --noproxy '*' -u opencode:<pw> http://127.0.0.1:4096/…`, con el cuerpo JSON por stdin
(`-i … --data-binary @-` y `-H 'content-type: application/json'`). El OpenAPI sale de `GET /openapi.json` (571 KB,
«opencode HttpApi» v0.0.1, unas 190 rutas). Las respuestas vienen envueltas en `{"data": …}` y los errores son
`{"_tag":"…Error","message":…}`.

- **`POST /api/session`** con `{"model":{"id":"big-pickle","providerID":"opencode"},"location":{"directory":"<proyecto>"},
  "permissions":[…]}` (opcionales: `id`, `parentID`, `title`, `agent`, `metadata`). Da 200 con la sesión: `id` (`ses_…`),
  `model`, `cost`, `tokens` y `time`.
  - **El modelo no se valida al crear**: uno que no existe da 200 y falla al mandar el prompt. Sin `model`, en 2.5.1 `GET /api/model/
    default` daba `data: null` y el prompt se resolvía a `opencode/big-pickle`; lo que pasa en 2.6.4, en
    [el TUI](#el-tui-de-opencode-en-la-vm).
  - `proveedor/modelo` se parte en el **primer** `/` (`openrouter/openai/gpt-6.3-astra` es `providerID` `openrouter` e `id`
    `openai/gpt-6.3-astra`). `GET /api/model` (481 modelos) trae `id`, `modelID`, `providerID`, `enabled`, `cost[]` y
    `limit`; hay modelos `-fast` cuyo `id` difiere de `modelID` (va el `id`).
- **`POST /api/session/<id>/prompt`** con `{"text":"…"}`. Contesta 200 en unos 0,45 s con el mensaje `user` y el agente trabaja
  después (asíncrono). Errores: 404 `SessionNotFoundError`, 409 `ConflictError`, 400.
- **`GET /api/session/<id>`**: la sesión con `cost`, `tokens` (`{input, output, reasoning, cache:{read, write}}`), `time`
  (`created`, `updated`, `busy`, `idle`), `title` y `outcome` (`succeeded`, `failed` o `interrupted`). `outcome` solo existe
  cuando está inactiva; mientras corre hay `time.busy` y no `time.idle`. Las hijas llevan `parentID`.
- **`GET /api/session/<id>/message`**: por defecto del más **nuevo** al más viejo; `?order=asc` los da en orden. Va paginado
  (`cursor.next` y `previous`, opacos, también en la última página). **La página siguiente se pide solo con `?cursor=`**:
  con `order` a la vez da 400 `InvalidCursorError`, porque el cursor ya lleva el orden.
- **`GET /api/experimental/session/<id>/export`**: `{"data":{"info":{<la sesión>},"messages":[…]}}` en orden cronológico,
  con el `idle` final (`['user','assistant','assistant','idle']`). 404 `SessionNotFoundError` y 500 `UnknownError`. Es la
  fuente más cómoda de la conversación entera.
- `GET /api/session` lista todas las sesiones (cada una con su `parentID` si es hija); `GET /api/session/active` da
  `{"data":{"ses_…":{"type":"running"}}}` (o `{}`), hijas incluidas; `GET /api/agent` (`build, general, explore, compaction,
  title, summary, plan`), `/api/skill`, `/api/model`, `/api/provider` y `/api/config`.
- **`POST /api/session/<id>/interrupt`** da 200 `{"interrupted":true}` en unos 0,4 s: la sesión queda con `idle.outcome` =
  `interrupted` y el mensaje del asistente con `error {type:"aborted", message:"Step interrupted"}`.
- `POST /api/experimental/session/<id>/wait` se queda esperando y da 204 cuando la sesión, con su trabajo en segundo plano,
  queda inactiva (8,3 s en una prueba con un subagente). Necesita un `timeout` dentro de la VM.
- `GET /api/permission/request` y `POST /api/session/<id>/permission/<requestID>/reply` con `{decision: once|always|reject}`
  (204).

**Los mensajes** (`type`): `agent-switched`, `model-switched`, `location-switched`, `user`, `synthetic`, `system`, `skill`,
`shell`, `assistant`, `compaction` e `idle`.

- `user`: `{id, time:{created}, type, text, files?, agents?, skills?}`.
- `assistant`: `{id, time:{created, firstToken?, streamed?, completed?}, type, agent, model:{id, providerID, variant},
  content[], finish?, rawFinish?, cost?, tokens?, error?, retry?, snapshot?}`. `finish` es `stop`, `length`, `tool-calls`,
  `content-filter`, `error` o `unknown`.
- Partes de `content`: `{"type":"text","text"}`; `{"type":"reasoning","text","native":{<blob cifrado grande>},"time":…}` (a
  veces con `text` vacío y solo el blob); y `{"type":"tool","id","name","executed","state","time":{created, ran, completed}}`,
  con `state` en `{status:"streaming", input:<string>}`, `{status:"running", input, metadata}`, `{status:"completed", input,
  content:[{type:"text", text}|{type:"file", uri, mime, name}], metadata}` o `{status:"error", input, error:{type, message…},
  content?, metadata?}`.
- Herramientas vistas: `write` (`input {path, content}`), `shell` (**no `bash`**: `input {command, workdir?}`, el resultado
  es la salida y `metadata.exit` el código), `read` (`input {path}`), `question` y `subagent`.
- `idle`: `{id, time, type:"idle", outcome, error?:{type, message, status?, response?:{body}, retryAfterMs?}}`.
- `synthetic`: `{id, time, type, text, description, metadata}` (el resultado de un subagente, ver abajo).

### Los eventos (SSE)

`GET /api/event` (por `curl -N` en un `sbx exec`, con `timeout <s>` dentro de la VM): líneas `data: {json}` y una en blanco,
**sin línea `event:`**, con `: heartbeat` al conectar y cada 15 s. El primero es `{"id":"evt_…","type":"server.connected",
"data":{"stream":"<uuid>"}}`; los demás, `{id, created (ms), type, location?, data, durable?, metadata?}`.

- `?types=a&types=b` filtra (con comas da 400). En vivo a través de `sbx exec` el retraso es de unos 30 ms (27-56), sin búfer.
- **`Last-Event-ID` no reenvía lo perdido** (solo da `server.connected`): lo perdido se relee con `GET …/message` o el export.
  Matar el `sbx exec` del host no mata el `curl -N` de dentro.
- Los tipos que importan (hay 107): `session.created {sessionID, slug, projectID, location, parentID?, title?, agent?, model?}`;
  `session.execution.started|succeeded|failed {error}|interrupted {reason}`; `session.step.started|first-token|streamed|ended
  {finish, tokens, cost}|failed`; `session.text.started|delta|ended {ordinal, text}`; `session.reasoning.*`;
  `session.tool.input.started {id, name}`, `.input.delta`, `.input.ended`, `session.tool.called {id, input, executed}`,
  `.progress`, `.success {id, content, metadata}`, `.failed {id, error}`; `session.usage.updated {cost, tokens}`;
  `session.renamed {title}`; `session.retry.scheduled {attempt, at, error}`; `session.status` (idle, busy, retry);
  `form.created {form}`, `form.replied`, `form.cancelled`; `permission.asked` y `permission.replied`.
- Para el progreso bastan `session.tool.called` (nombre e input: `shell` da `command`, `write` y `read` dan `path`) y
  `session.text.ended` (el texto del agente).

### Las preguntas (forms)

- La herramienta `question` existe en el agente `build`. Los subagentes (`general`, `explore`) tienen `question` y `subagent`
  denegadas (no anidan): las preguntas son siempre de la sesión principal.
- `session.tool.called` de la pregunta: `input {"questions":[{"question","header","options":[{label, description}],
  "multiple"?:true}]}`.
- La pregunta es un **form**. Aparece en `form.created`, en `GET /api/form` (los pendientes de todas las sesiones) y en
  `GET /api/session/<id>/form`: `{"id":"frm_…","sessionID":"ses_…","title":"Questions","metadata":{"kind":"question","tool":
  {…}},"fields":[{"key":"q0","title":…,"description":…,"type":"string","options":[{"value","label","description"}],
  "custom":true}]}`.
- Cada pregunta es un campo `qN`. La de selección única es `type: "string"`; con `multiple: true`, `type: "multiselect"`
  (con `options`, `custom: true`, `minItems`, `maxItems` y `default`). `custom` es `true` siempre: se puede contestar con
  texto libre.
- Mientras espera, la sesión no tiene `outcome`, `GET /api/session/active` la da como `running` y la herramienta `question`
  del mensaje del asistente tiene `state.status: "running"`.
- **Contestar**: `POST /api/session/<id>/form/<formID>/reply` con `{"answer":{"q0":"Azul"}}` da 204 sin cuerpo.
  - El texto libre vale (`{"q0":"Rust"}`).
  - En un multiselect el valor es un **array** de strings (`["Spring","Angular"]`); un string suelto da 400
    `FormInvalidAnswerError` («Expected string array for form field: q1»). Una clave desconocida o un tipo erróneo, 400.
  - Un campo sin contestar no es error: el agente recibe «Unanswered».
  - Contestar dos veces da **409** `FormAlreadySettledError` («Form already settled: frm_…»).
- El agente recibe `User has answered your questions: "¿Cuál es tu color favorito?"="Azul". You can now continue with the
  user's answers in mind.` (con `metadata.answers:[["Azul"]]`).
- **Cancelar un form** (`DELETE /api/session/<id>/form/<formID>`) **termina todo el turno** (`outcome: interrupted`): no sirve
  para «que decida el agente».

### Fin de la sesión, errores y cuota

- Fin normal: el último mensaje es `{"type":"idle","outcome":"succeeded"}` y por los eventos llega
  `session.execution.succeeded`; unos 2 s después, `session.usage.updated` y `session.renamed` (el título).
- **Con subagentes, «el principal está inactivo» no significa «ha acabado»**: el principal lanza el `subagent` y su turno
  acaba (`execution.succeeded`, `idle succeeded`) mientras el hijo sigue; cuando el hijo acaba, al principal le llega un
  `synthetic` y rearranca (`execution.started`), con un segundo `idle` (en otra prueba el principal esperó y solo hubo uno).
  Entre que acaba el hijo y rearranca el padre hay un hueco de unos 6 ms.
- Modelo inexistente (`opencode/no-existe`): la sesión se crea; al mandar el prompt el `idle` es `outcome: "failed"` con
  `error {"type":"provider.no-route","message":"Model unavailable: opencode/no-existe"}`, con `session.execution.failed` y sin
  mensaje del asistente.
- Proveedor sin credencial válida (`openai/…`, `anthropic/…`): el mensaje del asistente trae `finish: "error"` y `error
  {type:"provider.auth", message:"Incorrect API key…", status:401, response:{body}}`; luego `idle outcome: "failed"` con el mismo
  `error`, con `session.step.failed` y `session.execution.failed`.
- `error.type` es un texto libre. Vistos: `provider.no-route`, `provider.auth`, `aborted` y `tool.execution`.
- **Cuota: no se pudo provocar.** Por el binario, los tipos de cuota son `provider.free-limit`, `provider.go-limit`,
  `provider.budget-limit`, `provider.model-budget-limit`, `provider.quota` (insufficient_quota, billing_error,
  creditlimitexceeded…), `provider.chatgpt-limit` y `provider.chatgpt-workspace-limit`. `provider.rate-limit` es transitorio:
  OpenCode reintenta (`session.retry.scheduled`, `session.status retry`, `retry` en el mensaje) y solo es un fallo si se agota.
  Cómo lo reconoce agent-sandbox, en [ADR-14](ADR.md#adr-14--la-cuota-agotada-de-opencode-se-reconoce-por-reglas-sobre-su-error).
- Parada: `POST …/interrupt` y `idle outcome: "interrupted"`.

### Subagentes

- La herramienta es `subagent` (no `task`), asíncrona, con `input {"agent":"explore","description":"…","prompt":"…"}` (agentes
  `general` y `explore`). El resultado inmediato en el padre dice «The subagent is working in the background (sessionID: ses_…)»
  y su `metadata.sessionID` es el hijo.
- **Cada subagente es una sesión hija** (`session.created {parentID, agent, title}`) con sus propios `session.execution.*`,
  pasos y herramientas.
- Al acabar, el padre recibe un mensaje `synthetic`: `{"type":"synthetic","metadata":{"source":"subagent","childID":"ses_…",
  "agent":"Explore","state":"completed"},"text":"<background-result kind=\"subagent\" sessionID=… state=\"completed\" …>…",
  "description":"…"}`.
- **El export y los mensajes de la sesión principal no incluyen a los subagentes**: hay que descubrir las hijas (`GET
  /api/session` filtrando por `parentID`, o `session.created` en los eventos) y exportar cada una.

### Tokens, coste y tiempos

- Los `tokens` y el `cost` de la sesión **incluyen la generación del título** (el agente `title`, que llega unos 2 s después
  de `execution.succeeded` con `session.usage.updated` y `session.renamed`) y **no incluyen a los subagentes**. El `reasoning`
  de la sesión puede no coincidir con la suma por mensaje: viene así de OpenCode.
- Cada mensaje del asistente trae `tokens` y `cost`, con `time.created`, `firstToken`, `streamed` y `completed`. `streamed −
  created` por mensaje suma 3,6 s donde `idle − busy` de la sesión dio 3,7 s.
- Con modelos gratis `opencode/*` el coste es 0.

### El TUI de OpenCode en la VM

Medido con OpenCode 2.6.4 (el de la plantilla reconstruida), modelos gratis `opencode/big-pickle` y
`opencode/mimo-v2.6-flash-free`, con un pty de Python (120x40) sobre `sbx exec -it`.

**La vía elegida** es el TUI conectado al mismo `opencode serve` que ya levanta [`opencode_runner.py`](implementacion/opencode.md#el-servidor)
(con su `OPENCODE_CONFIG_CONTENT` y su contraseña). `--standalone` no se ha probado porque no hace falta. El servidor va en
su `sbx exec` largo, la sesión se crea con `POST /api/session` (modelo, carpeta y permisos) y el TUI se lanza en otro:

```
sbx --no-input exec -it -w <proyecto> <vm> env -u GH_TOKEN OPENCODE_PASSWORD=<pw>
    opencode --server http://127.0.0.1:4096 --session <ses_…> [--prompt=<texto>]
```

- **La contraseña del cliente es `OPENCODE_PASSWORD`**, no `OPENCODE_SERVER_PASSWORD` (la del servidor). Sin ella sale con 1
  y «Server at http://127.0.0.1:4096 requires a password; set OPENCODE_PASSWORD».
- **`--model` no existe** en el TUI. Respeta el de la sesión creada por la API, y las sesiones que la persona abre después
  (`/new`, `/clear`) siguen con ese modelo.
- **Sin modelo en la sesión**, 2.6.4 elige `openrouter/anthropic/claude-opus-5.6` (también en `GET /api/model/default`) y falla
  con `provider.auth` 401, porque la VM solo tiene una clave de relleno de OpenRouter. Pasa con `run --agent opencode` sin
  `--model`, con prompt o con `--terminal`, al menos en la máquina donde se midió. Con `--model` no pasa.
- **Permisos**: **no hace falta `--auto`**. El `allow` de `OPENCODE_CONFIG_CONTENT` del servidor vale también para las
  sesiones abiertas dentro del TUI, que no llevan `permissions`: leyeron un `.env` sin preguntar.
- **`--prompt`** se envía solo al abrir, como primer mensaje. **Tiene que ir pegado, `--prompt=<texto>`**: con
  `--prompt "-hola …"` en dos argumentos, el TUI escribe su ayuda y sale con 0, sin abrirse. Con `=` entra tal cual.
- **Preguntas** (`question`): el TUI las pinta y las contesta la persona (flechas, Intro, texto libre o Esc). Mientras, salen
  en `GET /api/form`, y al contestar desaparecen. No hay que vigilarlas.

**Cómo se sale y qué deja:**

| Cómo | Código | La terminal |
|---|---|---|
| `/exit`, Ctrl+D o Ctrl+C con la entrada vacía (una vez) | 0 | Bien |
| Ctrl+C con texto escrito | No sale: el primero vacía la entrada | |
| `SIGTERM` o `SIGHUP` al TUI dentro de la VM | 143 | Bien |
| `SIGINT` al TUI dentro de la VM | 130 | Bien |
| `terminate()` del `sbx exec` del host | 1 | **Mal**: se queda en la pantalla alternativa, con el ratón y el pegado activados |

- Al salir escribe «Session <título>» y «Continue opencode -s <id>».
- Matar el `sbx exec` del host deja el TUI vivo dentro de la VM (los atributos `termios` sí se restauran). **Para parar**,
  primero `sbx exec <vm> pkill -TERM -f '^opencode --server'`, y el `sbx exec -it` sale solo. Si hubiera que matarlo, hay que
  escribir después `\x1b[?1049l \x1b[?1000l \x1b[?1002l \x1b[?1003l \x1b[?1006l \x1b[?2004l \x1b[?1004l \x1b[?2031l
  \x1b[?2027l \x1b[>4;0m \x1b[?25h` (sin los espacios).
- **El servidor sigue vivo** al salir o matar el TUI, y la API de sesiones y el export responden.
- **Salir no para al agente**: con un `sleep 90` en marcha, Ctrl+C salió con 0 y la sesión siguió `running`. Antes de
  recoger hay que mirar `GET /api/session/active` y mandar `POST /api/session/<id>/interrupt` a cada una, que además mata sus
  órdenes.

**Las sesiones.** `GET /api/session` da las de todas las carpetas y proyectos de la VM, de la más nueva a la más vieja, paginadas
(`?limit=`, y la página siguiente con `?cursor=<cursor.next>`). La VM es nueva en cada ejecución, así que **todas las que
hay son de esta ejecución**.

| Sesión | Cómo se reconoce | `permissions` |
|---|---|---|
| La creada por la API | sin `parentID` ni `fork` | sí |
| Abierta por la persona (`/new`, `/clear`) | sin `parentID` ni `fork` | no |
| Copia (`/fork`) | `fork: {sessionID, boundary: {type, messageID}}`, sin `parentID` | |
| De un subagente | `parentID` (y `agent`, por ejemplo `explore`) | |

- **Principales** son las que no tienen `parentID` (las copias también) e **hijas**, las que lo tienen.
- Una sesión puede no tener ningún mensaje (la creada por la API, si la persona hace `/new` antes de escribir). Sin mensajes
  tampoco tiene `title`, y puede no tener `model`, `agent` ni `outcome`.
- La última conversación se reconoce por el `time.created` del mensaje `assistant` más reciente, no por la lista.

**Tokens y coste** (el coste es 0 con estos modelos):

- **El total sale de `tokens` y `cost` de cada sesión** (`GET /api/session` o `info` del export), sumando principales,
  copias e hijas. Incluye el título, `/btw` y `/compact`.
- `/btw` no deja mensajes: solo sube los de la sesión.
- `/compact` deja un mensaje `{type: "compaction", model, cost, tokens}`, que no es `assistant`: para el reparto por modelo
  hay que contarlo aparte.
- **El export y los mensajes de una copia repiten los del original**, con sus `tokens`, su `cost` y su `time.created`, y con
  otros ids. Los `tokens` de la sesión copia solo cuentan lo suyo. Para no contarlos dos veces se descartan los mensajes de una copia con `time.created` anterior al `time.created` de su sesión; lo propio
  empieza por un `synthetic` `<fork-notice>`.

Sin medir en el TUI: `/undo`, cambiar de modelo o de carpeta desde dentro, el redimensionado, un prompt de varias líneas o que
empiece por `/`, y salir con un subagente en marcha.

### Lo que no se ha comprobado

La cuota real, los reintentos de `rate-limit`, un coste distinto de 0 y `cache.write` (no hay credenciales de pago) y un
multiselect contestado de punta a punta con valores válidos.
