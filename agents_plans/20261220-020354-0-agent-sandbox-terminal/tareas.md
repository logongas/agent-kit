---
description: Opción --terminal de agent-sandbox.sh run para trabajar con el TUI de Claude dentro de la VM, con el prompt opcional, y quitar de la VM los hooks de sbx que fallan.
---

# `run --terminal` en agent-sandbox

Añadir a `agent-sandbox.sh run` la opción `--terminal`: el agente sigue en una VM de usar y tirar, pero la persona
trabaja con el TUI de Claude Code en su terminal, con teclado y pantalla, en modo texto. Además, en los dos modos de
`run`, quitar de la VM los hooks que deja sbx y que fallan.

## Intención

Ahora `run` lanza Claude en modo SDK (`claude -p --input-format stream-json …` por las tuberías de `sbx exec -i`): el
agente trabaja solo, el host lee sus eventos (progreso, preguntas, coste) y la persona solo ve una línea de progreso y
contesta las preguntas numeradas. Eso es lo que necesita la Software Factory, pero a veces una persona quiere
**trabajar con el agente de forma interactiva**, con el aislamiento de la VM (red sin la red local, sin `GH_TOKEN`, git de
solo lectura salvo `--git rw`) y con todo lo que deja `run` al acabar (`changes.patch`, `transcript.jsonl`,
`result.json`).

Al acabar:

- `run` sin `--terminal` sigue como ahora.
- `run --terminal` abre el TUI de Claude en la terminal de la persona. El prompt es opcional: si se da, es el primer
  mensaje; si no, la persona empieza a escribir. Al salir (`/exit` o doble Ctrl+C) se recoge todo como en un `run`
  normal y se borra la VM.
- En los dos modos, el TUI (y el modo SDK, donde ahora fallan sin que se vea) ya no lanza los hooks
  `sbx-claude-hook` de sbx.

## Contexto

### Lo medido con sbx 0.55 y la plantilla `agent-sandbox:latest` (2026-12-20)

Pruebas hechas a mano en una VM creada como la de `run` (`sbx create --name … --skills off --pull never --no-progress
-t docker.io/library/agent-sandbox:latest claude <carpeta>`), manejando la terminal con un pty de Python
(`pty.openpty`, `TIOCSWINSZ` sobre el maestro para redimensionar, `TIOCSCTTY` en el hijo, escribir en el maestro para
teclear):

- `sbx exec -it` da un pty de verdad: dentro, `TERM=xterm-256color`, `COLORTERM=truecolor`, `tput colors` = 256 y
  `stty size` = el tamaño del pty del host. **Redimensionar el pty del host llega a la VM** (SIGWINCH y el tamaño nuevo).
- `sbx --no-input exec -it …` funciona igual que sin `--no-input`.
- `sbx exec -it -w <proyecto> <vm> env -u GH_TOKEN claude --dangerously-skip-permissions --model haiku "Responde solo:
  HOLA"`: el TUI se pinta bien (color verdadero), el prompt del argumento entra como primer mensaje y se contesta, lo
  tecleado después (texto + `\r`) también. Sin el argumento, el TUI arranca vacío esperando. En modo bypass no pide
  confirmación (la VM ya trae `bypassPermissionsModeAccepted` y `skipDangerousModePermissionPrompt`).
- `/exit` + Intro sale con 0. Ctrl+C (`\x03`) **le llega a Claude**, no al host (raw mode): dos seguidos (0,3 s) salen con
  0; con 1 s entre ellos no sale («ctrl+c again to exit»).
- Matar el `sbx exec` del host deja el `claude` vivo dentro de la VM (como ya decía `comportamiento.md`); da igual, porque
  la VM se borra.
- La conversación queda en `~/.claude/projects/<proyecto>/<session_id>.jsonl` como en modo SDK. Los mensajes del
  prompt inicial y los tecleados llevan `origin: {"kind": "human"}`, así que el transcript actual (`HUMAN_ORIGINS`) los
  recoge sin cambios.
- **Hooks de sbx**: el kit de sbx escribe al crear la VM `~/.claude/settings.json` con `hooks` (`Stop`, `StopFailure`,
  `UserPromptSubmit`, `Notification`) y `statusLine` que llaman a `/usr/local/bin/sbx-claude-hook`, que **no existe**
  en la plantilla. En el TUI salen «UserPromptSubmit hook failed … sbx-claude-hook: not found» tras cada mensaje. Quitando
  esas dos claves del fichero (con `python3` por `sbx exec`, tras crear la VM) desaparecen. El resto del fichero
  (`permissions.defaultMode: bypassPermissions`, `bypassPermissionsModeAccepted`, `skipDangerousModePermissionPrompt`,
  `themeId`, `alwaysThinkingEnabled`) se deja.
- **MCP**: sbx pone en `~/.claude.json` un MCP `mcp-gateway` (`http://mcp-gateway.docker.internal/mcp`). En la primera
  prueba el TUI dijo «1 MCP server needs authentication · run /mcp»; en la segunda, no. Se deja (ver Decisiones).

### El código afectado (`agent-sandbox/lib/agent_sandbox/`)

- `cli.py:35-70`: opciones de `run` (argparse). `prepare.validate_run` (`prepare.py:233-295`) valida;
  `prepare._read_prompt` (`124-153`) exige uno y solo uno de `--prompt`/`--prompt-file` y rechaza el vacío. Los errores
  de uso son `UsageError` → código 2 (`cli.py:198-200`); el modelo de opciones incompatibles es `--no-ask` con
  `--answerer`/`--wait` (`prepare.py:260-262`).
- `RunContext` (`prepare.py:24-50`), `build_request` (`298-319`, escribe `prompt_source` y `prompt_file`, no el texto) y
  `create_run` (`322-333`, escribe `prompt.md` con `out.write_prompt`). Solo leen el prompt `runner.py:311` y
  `opencode_runner.py:279`; ni `status`, ni `list`, ni el registro, ni la huérfana, ni el transcript.
- `execution.py`: `_run_all` (`274-314`) crea la VM, `_new_runner` (`316-327`) elige `Runner` u `OpenCodeRunner`,
  `runner.run()` devuelve un `RunOutcome` (`runner.py:61-108`); luego `collect()`, `agent_runner.shutdown()`, borrado,
  `_write_artifacts()` y `finish()`. Las señales (`_on_signal`, `331-367`) en fase `RUN` llaman a
  `self.runner.request_stop(name)`. `_read_agent_version` (`527-542`) ya cae a `claude --version` sin evento `init`.
  `show_summary` (`613-620`) imprime `final_message` y `format_summary`.
- `result.py`: `classify` (`77-115`) — hoy, sin evento `result`, un código 0 acaba en `failed` («acabó sin dar
  resultado», línea 115); `build_result` (`266-335`) deja a `null` lo que sale del `result`.
- `collect.collect_native` (`collect.py:115-147`) trae todo `~/.claude/projects/` con `tar`, sin depender del
  `session_id`; `transcript.find_session` (`transcript.py:111-137`) con `session_id=None` usa el `.jsonl` más reciente.
- `sbx.py`: todo va con `--no-input`, stdin `/dev/null` y `start_new_session=True`; `exec()` (`162-191`) solo sabe `-i`.
  `sbx.run_interactive` (`313-332`, el login de `setup`) es el precedente de una orden que hereda la terminal: sin
  sesión nueva e ignorando SIGINT mientras espera.
- `claude.build_argv` (`claude.py:58-75`) arma la orden SDK con `timeout`, `NO_BACKGROUND_ENV` y `vm.without_gh_token`
  (`vm.py:107-109`).
- Tests (`agent-sandbox/tests/`, `python3 -m unittest discover -s agent-sandbox/tests`): sbx falso en `fakes/sbx` y
  `fakesbx.py` (registra cada llamada en `calls.jsonl` con `stdin_kind` `devnull|pipe|tty|other`; ya parsea `-i`/`-t`;
  `agent_call()` solo reconoce `claude … -p`). Ficheros: `test_prepare.py` (errores de uso), `test_cli.py`,
  `test_runner.py`, `test_result.py` (`RunBase.lanzar`), `test_artifacts.py`, `test_signals.py`, `test_sbx.py`,
  `test_vm.py`. Integración con sbx real en `tests/it/` con `AGENT_SANDBOX_IT=1`.

### Wiki

`agents_wiki/agent-sandbox/`: `ADR.md` (el último es ADR-24), `contrato.md`, `comportamiento.md` e
`implementacion/` (`claude.md`, `vm.md`, `execution.md`, `pruebas.md`…). Doc de quien lo usa: `docs/AGENT-SANDBOX.md`.

Al hacer el plan había cambios sin commitear ajenos a él en `agent-sandbox/lib/template/Dockerfile`,
`agents_wiki/agent-sandbox/comportamiento.md` y `agents_wiki/agent-sandbox/implementacion/plantilla.md`: no se tocan
ni se revierten; si una tarea tiene que editar uno de esos ficheros, se edita sobre lo que haya.

## Tareas

- [✅] **Quitar los hooks de sbx de la VM (los dos modos).** En `vm.py`, tras crear la VM (junto a la identidad de git y
  el `CLAUDE.md`, dentro de lo que se deshace si falla la creación), quitar las claves `hooks` y `statusLine` de
  `/home/agent/.claude/settings.json` de la VM con `sbx.exec_capture` y `python3 -c` (leer el JSON, `pop` de las dos
  claves, escribir), sin shell. Si el fichero no existe, no hacer nada; si falla, es una `SbxError` como cualquier otro
  paso de la creación. Vale para Claude y para OpenCode (la plantilla es la misma; no hace daño). No tocar
  `~/.claude.json` (`mcp-gateway` se queda). Tests en `test_vm.py` con el sbx falso: se lanza la orden tras `create`,
  con el usuario y los argumentos esperados. Hecho cuando pasan los tests de `agent-sandbox/tests`.
- [✅] **Opción `--terminal` y validación.** En `cli.py`, `--terminal` (booleana) en `run`. En `RunContext`, campo
  `terminal: bool`. En `prepare.validate_run`:
  - con `--terminal`, el prompt es opcional (ninguno o uno de `--prompt`/`--prompt-file`; los dos sigue siendo error;
    un prompt vacío sigue siendo error). Sin `--terminal`, como ahora;
  - con `--terminal` son error de uso (`UsageError`, código 2), con un mensaje que nombre la opción: `--agent opencode`,
    `--answerer`, `--wait`, `--no-ask`, `--json-schema` y `--timeout`;
  - con `--terminal`, si `sys.stdin` o `sys.stdout` no son un tty (`isatty()`), error de uso: «`--terminal` necesita una
    terminal». Todo antes de `busy`, como los demás errores de uso.

  `ctx.prompt` es `None` sin prompt. En `build_request`, campo nuevo `"terminal": true|false` siempre, y sin prompt
  `prompt_source` y `prompt_file` a `null`. En `create_run`, sin prompt **no se escribe `prompt.md`**. Repasar que nada
  de `lib/` (salvo los dos runners, que no corren en este modo) dé por hecho `ctx.prompt` no nulo. Tests en
  `test_prepare.py` y `test_cli.py` (cada combinación nueva válida e inválida, `request.json` y la ausencia de
  `prompt.md`); el tty se simula parcheando `isatty`.
- [✅] **`sbx.exec_terminal`.** Función nueva en `sbx.py`, con `run_interactive` como modelo:
  `["sbx", "--no-input", "exec", "-it", "-w", <workdir>, <vm>, *argv]`, **heredando** stdin, stdout y stderr y **sin**
  `start_new_session` (el `sbx exec` tiene que tener la terminal de control). Devuelve el `Popen` (para que quien la usa
  pueda esperar y terminar el proceso) o una forma equivalente de esperar y parar; `FileNotFoundError`/`OSError` →
  `SbxError`, y el código 125 de sbx → `SbxError` como en `exec`. Tests en `test_sbx.py` (argumentos y que no hay
  sesión nueva ni tuberías: en el sbx falso, `stdin_kind` no es `pipe` ni `devnull`).
- [✅] **`TerminalRunner`.** Módulo nuevo (por ejemplo `terminal_runner.py`) con la interfaz que usa `Execution` del
  `Runner`: `run() -> RunOutcome`, `request_stop(name)`, `shutdown()`, `asker = None`. `run()`:
  - pone `status.json` en `running`, escribe en `progress.log` una línea al empezar y otra al acabar (con el código),
    y avisa en la terminal antes de abrir el TUI de que se sale con `/exit` o doble Ctrl+C;
  - lanza con `sbx.exec_terminal`, en el proyecto, `env -u GH_TOKEN claude --dangerously-skip-permissions [--model
    <m>] [<prompt>]` (con `vm.without_gh_token`; **sin** `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` ni `timeout`), el
    prompt como un único argumento;
  - mientras espera, ignora SIGINT en el host como `run_interactive` (el Ctrl+C de la persona va a Claude por el pty)
    sin romper los manejadores de `Execution` para SIGTERM;
  - devuelve un `RunOutcome` con `stop=FINISHED`, `result=None`, `init=None` y `exit_code` el de `sbx exec`, o
    `stop=STOPPED` si se pidió parar.

  `request_stop` termina el `sbx exec` hijo (`terminate()` y, a los 5 s, `kill()`; **no** `killpg`, que mataría también
  al vigilante, que está en el mismo grupo) y hace que `run()` devuelva `STOPPED`. En `execution._new_runner`, con
  `ctx.terminal`, usar `TerminalRunner`. Comprobar que `_on_signal` en fase `RUN` le llega (SIGTERM de `stop` y SIGINT
  mandado a mano) y que la recogida, el transcript (con `session_id=None`) y `changes.patch` siguen igual. Tests con el
  sbx falso (añadir al falso un guion para un `claude` sin `-p` que solo escriba ficheros y salga con un código, y a
  `fakesbx.py` un helper como `agent_call()` para esta orden): orden lanzada, con y sin prompt, con y sin `--model`;
  `stop` y SIGTERM dan `stopped` (en `test_signals.py`).
- [✅] **Estado y resumen en modo terminal.** En `result.classify`, con `ctx.terminal` (o un campo del `RunOutcome` que
  lo diga) y sin `result`: código 0 → `completed`; 124 → `timeout` no aplica (no hay `timeout`), 125 → `infra_error`;
  cualquier otro → `failed` con el código en `error`. `stopped` y las excepciones, como ahora. En `result.json` lo que
  sale del evento `result` queda a `null` (coste, `final_message`, `structured_output`, `turns`, `tokens`…);
  `agent_version` sale de `claude --version` y `session_id` del transcript, como ya hace `Execution`. Añadir a
  `result.json` el mismo `"terminal": true|false` que `request.json`. `show_summary` en modo terminal no imprime
  `final_message` (no lo hay), solo la línea de `format_summary` (con `?` en el coste). Tests en `test_result.py` y
  `test_artifacts.py`: `completed` con 0, `failed` con 1, campos a `null`, transcript con los mensajes de la persona.
- [✅] **Test de integración con el TUI real.** En `agent-sandbox/tests/it/` (solo con `AGENT_SANDBOX_IT=1`, como los
  demás), un test que lanza `agent-sandbox.sh run --terminal --model haiku --prompt "Responde solo: HOLA" --output
  <tmp> --project <tmp>` en un pty de Python (`pty.openpty`, `TIOCSWINSZ` para el tamaño y un redimensionado a mitad,
  `TIOCSCTTY` en el hijo, `TERM=xterm-256color`), espera a ver `HOLA` en la salida (quitando las secuencias de
  escape), teclea `Ahora responde solo: ADIOS` + `\r`, espera `ADIOS`, teclea `/exit` + `\r` y comprueba: código 0,
  `result.json` con `completed` y `terminal: true`, `transcript.jsonl` con los dos mensajes de la persona y las dos
  respuestas, sin `hook failed` en la salida, y que no queda la VM (`sbx ls`). Un segundo test, sin `--prompt`, que sale
  con doble Ctrl+C (`\x03` dos veces con 0,3 s entre ellas) y comprueba que no hay `prompt.md` y el estado
  `completed`. Con tiempos de espera generosos (el TUI tarda unos 10 s en arrancar).
- [✅] **Documentación de quien lo usa.** En `docs/AGENT-SANDBOX.md`: `--terminal` en la tabla de opciones (qué hace,
  que solo va con Claude, que el prompt es opcional, con qué opciones no va y que necesita una terminal), un ejemplo
  (`agent-sandbox.sh run --output /tmp/r7 --terminal`), cómo se sale (`/exit` o doble Ctrl+C; desde otra terminal,
  `agent-sandbox.sh stop`) y, en el árbol de la carpeta de resultados, que `prompt.md` solo existe si se dio prompt y
  qué falta en modo terminal (`native/claude-stream.jsonl`, la mayor parte de `progress.log`, las métricas del
  `result`). Cambiar la línea «Hay que dar uno y solo uno» del prompt.
- [✅] **Comprobar que todo funciona.** `python3 -m unittest discover -s agent-sandbox/tests` en verde y
  `AGENT_SANDBOX_IT=1 python3 -m unittest discover -s agent-sandbox/tests/it` en verde (al menos los tests nuevos de
  `--terminal` y los de `run` con Claude, por los hooks). A mano: `agent-sandbox.sh run --output /tmp/<dir> --terminal`
  en una terminal real, escribir algo, cambiar el tamaño de la ventana, salir con `/exit`, y mirar `result.json`,
  `transcript.jsonl` y que no queda la VM (`sbx ls`). Y un `run` normal con `--prompt` sigue como antes.
- [✅] **Actualizar la wiki** de `agents_wiki/agent-sandbox/` según la sección Documentación de este plan (cargar antes
  el skill `k-wiki`).

## Decisiones

Todas tomadas con el usuario el 2026-12-20.

- **Solo Claude.** `--terminal --agent opencode` es error de uso; OpenCode va por `opencode serve` y su API (ADR-12) y su
  TUI sería otra forma de lanzarlo, sin probar.
- **El prompt es opcional con `--terminal`.** Lo normal es abrir la sesión y empezar a escribir. Sin prompt no hay
  `prompt.md` (un fichero vacío no se distingue de un prompt vacío) y `prompt_source` es `null`. `request.json` y
  `result.json` llevan siempre `"terminal": true|false`.
- **`--timeout` es error de uso con `--terminal`**, igual que `--answerer`, `--wait`, `--no-ask` y `--json-schema`: no
  tienen sentido con una persona delante.
- **Sin tty, error de uso**: `--terminal` necesita que stdin y stdout sean una terminal.
- **Estado según el código de `claude`**: 0 → `completed`; otro → `failed`; `stop` o una señal → `stopped`.
- **Tareas en segundo plano permitidas en `--terminal`**: ADR-24 solo vale para el modo SDK (un solo `result` y stdin
  cerrado); en el TUI la persona ve las tareas y espera.
- **Los hooks de sbx se quitan en los dos modos, y solo esos**: se borran `hooks` y `statusLine` del
  `~/.claude/settings.json` de la VM al crearla. Los hooks del `.claude/settings.json` del proyecto siguen funcionando.
- **`mcp-gateway` se deja**: es la pasarela de `sbx mcp` y el aviso, cuando sale, no impide trabajar.
- **Pruebas**: unitarias con el sbx falso y de integración con el TUI real por un pty.
- **El nombre es `--terminal`.**
- Candidatas a ADR, en `agents_wiki/agent-sandbox/ADR.md`: la de `--terminal` (ADR-25) y la de los hooks (ADR-26). Texto
  en Documentación.

## Documentación

Al acabar, en `agents_wiki/agent-sandbox/`:

- `ADR.md`: añadir ADR-25 y ADR-26 (abajo). En ADR-24, una línea en Consecuencias: con `--terminal` no se aplica
  (ADR-25). En ADR-03, una línea: con `--terminal` no hay modo SDK (ADR-25).
- `contrato.md`: `request.json` y `result.json` con `terminal`; `prompt_source`/`prompt_file` a `null` sin prompt;
  `prompt.md` solo si se dio prompt; en modo terminal, qué tiene `progress.log` (la línea de inicio y la de fin), que no
  hay `native/claude-stream.jsonl` ni `claude-stderr.log` ni `questions/`, y qué campos de `result.json` quedan a
  `null`; cómo se clasifica el estado.
- `comportamiento.md`: lo medido en este plan (sección «Lo medido» del Contexto): `sbx exec -it` y el pty (tamaño,
  redimensionado, `TERM`, `--no-input`), el TUI de Claude en la VM (prompt por argumento, `/exit`, doble Ctrl+C y su
  intervalo, `origin.kind: human` de lo tecleado), los hooks `sbx-claude-hook` que fallan y el aviso de `mcp-gateway`.
  Ampliar la línea 163 («su `~/.claude/settings.json` con hooks `sbx-claude-hook`»): el binario no está en la
  plantilla y agent-sandbox los quita.
- `implementacion/vm.md`: el paso nuevo de la creación que quita los hooks.
- `implementacion/claude.md` (o una página nueva `implementacion/terminal.md`, enlazada desde `TEMA.md`): el
  `TerminalRunner`, la orden que lanza, las señales y el `RunOutcome`.
- `implementacion/execution.md`: la elección del runner con `--terminal` y las señales en fase `RUN` en ese modo.
- `implementacion/pruebas.md`: los tests nuevos, el guion del sbx falso para `claude` sin `-p` y el test con pty de
  `tests/it`.
- `implementacion/TEMA.md`: enlazar la página nueva si se crea.

ADR propuestos:

```markdown
## ADR-25 · `run --terminal` abre el TUI de Claude en la terminal y renuncia al modo SDK

**Contexto:** a veces una persona quiere trabajar con el agente de forma interactiva, con el aislamiento de la VM y lo
que deja `run` al acabar (`changes.patch`, `transcript.jsonl`, `result.json`). El modo SDK
([ADR-03](#adr-03--las-preguntas-de-claude-van-en-modo-sdk-desde-el-host)) va por tuberías y no tiene pantalla.
**Decisión:** con `--terminal`, `run` lanza `sbx --no-input exec -it -w <proyecto> <vm> env -u GH_TOKEN claude
--dangerously-skip-permissions [--model <m>] [<prompt>]` heredando la terminal de la persona, sin sesión nueva. El
prompt es opcional (sin él no hay `prompt.md`). Solo con Claude, y exige que stdin y stdout sean una terminal. Son error
de uso `--agent opencode`, `--answerer`, `--wait`, `--no-ask`, `--json-schema` y `--timeout`. Sin
`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` ([ADR-24](#adr-24--claude-se-lanza-sin-tareas-en-segundo-plano) es del modo
SDK). El estado sale del código de `claude` (0 → `completed`, otro → `failed`) y `stop` termina el `sbx exec` hijo.
La recogida, el transcript, `changes.patch`, el registro y el borrado de la VM son los de siempre.
**Alternativas descartadas:** un timeout por defecto (cortaría a la persona a mitad); `prompt.md` vacío sin prompt (no
se distingue de un prompt vacío); OpenCode en modo terminal (va por su API, ADR-12; se deja para cuando haga falta).
**Consecuencias:** sin evento `result` no hay coste, `final_message`, `structured_output`, turnos ni tokens del
`result` en `result.json` (quedan a `null`), ni `native/claude-stream.jsonl`, ni preguntas en `questions/`, y
`progress.log` solo tiene el inicio y el fin. El Ctrl+C de la persona va a Claude por el pty, no al vigilante: se sale
con `/exit` o doble Ctrl+C, y se para desde otra terminal con `stop`. La Software Factory no lo usa.

## ADR-26 · La VM se crea sin los hooks de sbx

**Contexto:** al crear la VM, el kit de sbx escribe `~/.claude/settings.json` con `hooks` y `statusLine` que llaman a
`/usr/local/bin/sbx-claude-hook`, que no existe en la plantilla. En modo SDK fallan sin que se vea; en el TUI
([ADR-25](#adr-25--run---terminal-abre-el-tui-de-claude-en-la-terminal-y-renuncia-al-modo-sdk)) sale «hook failed»
tras cada mensaje.
**Decisión:** tras crear la VM se quitan esas dos claves del fichero, en los dos modos. El resto del fichero y el MCP
`mcp-gateway` de `~/.claude.json` se dejan.
**Alternativas descartadas:** `--settings '{"disableAllHooks":true}'` (desactiva también los hooks del proyecto);
`--strict-mcp-config` para quitar `mcp-gateway` (ningún MCP de `sbx mcp` llegaría al agente, y su aviso de
autenticación sale solo a veces y no impide trabajar).
**Consecuencias:** si una versión de sbx cambia esos hooks o el binario aparece en la imagen base, hay que revisar
esta decisión.
```

## Dudas pendientes

Nada.

## Descartado

- `disableAllHooks` para quitar los hooks de sbx: desactiva también los del proyecto.
- `--strict-mcp-config`: quita los MCP de `sbx mcp`, y el aviso de `mcp-gateway` sale solo a veces.
- `prompt.md` vacío cuando no hay prompt: no se distingue de un prompt vacío.
- Un timeout por defecto en `--terminal`, o aplicar el de siempre: cortaría a la persona a mitad.
- Quitar las tareas en segundo plano también en `--terminal`: el motivo de ADR-24 es del modo SDK.
- Lanzar `--terminal` sin tty: sbx daría su propio error o el TUI se vería mal.
- El nombre `--interactive`: se confunde con el `-i` que ya usa el modo SDK.
- Matar el `sbx exec` con `killpg` en modo terminal: sin sesión nueva comparte grupo con el vigilante.

## Fuera de alcance

- OpenCode en modo terminal.
- Recuperar en modo terminal el coste u otras métricas del evento `result` por otra vía.
- Los cambios sin commitear que había al hacer el plan en `agent-sandbox/lib/template/Dockerfile`,
  `agents_wiki/agent-sandbox/comportamiento.md` y `agents_wiki/agent-sandbox/implementacion/plantilla.md`.
