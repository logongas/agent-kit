---
description: La clase Execution (y su base SignalGuard, que comparte con exec) y el flujo de estados de un run con Claude o con OpenCode (foto inicial, VM, agente, recogida, borrado de la VM, transcript y patch, result.json), qué cambia con --terminal (el TerminalRunner u OpenCodeTerminalRunner elegido por _new_runner, sin result ni init, request_stop para SIGTERM y SIGINT a mano en fase run, cerrar claude antes de recoger, las métricas desde las conversaciones, el estado por el código de salida del agente) y con OpenCode (otro vigilante, el servidor vivo hasta shutdown() tras recoger por la API, la conversación y el error de la sesión para result.json), cómo se clasifica el estado final, la recogida de la conversación de Claude con la extracción segura del tar, la entrada del registro de la máquina (claim) que apunta el nombre de la VM y se quita al acabar, y qué hace cada fase (create, run, collect, destroy, artifacts, finish) ante la primera y la segunda señal (Ctrl+C o SIGTERM, que es lo que manda stop).
---

# La clase `Execution`

`Execution(ctx, claim=claim).execute()` (`/agent-sandbox/lib/agent_sandbox/execution.py`) es lo que ejecuta `run`, ya con
`--output` creada y la ejecución apuntada en el registro de la máquina ([registro](registro.md)). `claim` es la
entrada del registro (`registry.Claim`) y es opcional (sin ella, las pruebas y quien use `Execution` solo no se
apuntan).

**`SignalGuard`.** Es la base de `Execution` y de la ejecución de [`exec`](exec.md): instala los manejadores de SIGINT
y SIGTERM, da las ventanas donde una señal puede cortar lo que se hace y borra la VM pase lo que pase. Cada una pone
su propio `_on_signal`.

**El registro.** El constructor genera el nombre de la VM y se lo dice a la entrada (`claim.set_sandbox(vm.name)`)
antes de crear nada en sbx, así que una VM que existe siempre está en el registro y, si el vigilante muere, quien
limpie la huérfana sabe qué borrar. `execute()` quita la entrada (`claim.release()`, idempotente y sin lanzar) en el
`finally`, **en cualquier estado final y también con Ctrl+C o una excepción**, justo después de borrar la foto. Orden de
`cmd_run`: `validate_run` → `claim` → `create_run` → `Execution(claim=…)`. Si algo falla entre el `claim` y
`execute()`, lo quita el `with` de `cmd_run`, y un SIGTERM en ese tramo se trata como un Ctrl+C
(`registry.sigterm_as_interrupt`, [registro](registro.md#cómo-se-apunta-un-run)).

Flujo de `execute()`:

1. `status.json` pasa a `running`.
2. **La foto inicial del proyecto** ([foto](foto.md)), antes de crear la VM y dentro de la misma ventana
   interrumpible que la creación. Si falla, la ejecución sigue **sin patch**: se avisa y se anota en `error`; con
   `--git rw`, además, la rama y el commit de partida se leen en ese momento, porque el agente puede mover `HEAD`.
3. Se crea la VM.
4. El vigilante lanza al agente y lo vigila: el `Runner` ([Claude en modo SDK](claude.md)) o, con `--agent opencode`, el
   `OpenCodeRunner` ([OpenCode](opencode.md)); `_new_runner` elige. Si el agente pregunta, el vigilante se queda esperando la
   respuesta sin dejar de vigilar ([quién contesta](contestar.md)): `--timeout`, `stop` y Ctrl+C siguen valiendo, y
   `Execution` guarda el `Asker` (`self.asker`), que sigue ahí cuando acaba el vigilante.
5. **Antes de borrar la VM, pase lo que pase** (bien, mal, `timeout`, stop o una excepción), `collect()` trae la
   conversación de la VM a `native/` y lee la versión del agente (la de `system/init` o, si no llegó, `claude
   --version` en la VM; con OpenCode, la de `GET /api/info` o, si no, `opencode --version`). Nunca lanza: un fallo se apunta
   en las notas y **no cambia el estado**. Con OpenCode, justo después (también si la recogida falla o la corta una señal) se
   llama a `agent_runner.shutdown()`, que para el servidor: tenía que seguir vivo para recoger.
6. Se borra la VM; si no se puede, tampoco cambia el estado: se anota y se avisa para que se borre a mano
   (`sbx rm --force <n>`).
7. **Los ficheros del proyecto y de la conversación** (fase `ARTIFACTS`, ya sin la VM), en este orden:
   `transcript.jsonl` ([transcript](transcript.md), con los eventos `question`, `answer` y `question_not_supported` del
   `Asker` como `extra_events`; con OpenCode, `write_opencode_transcript` con la conversación leída de `native/`) y
   `changes.patch` ([foto](foto.md)). Cada uno solo si se
   pudo: sin conversación recogida no hay transcript y sin foto no hay patch; el patch se hace en cualquier
   estado, también en `infra_error` sin VM. Un fallo se anota y **no cambia el estado**. La carpeta de la foto se
   borra siempre al acabar `execute()`, también con Ctrl+C o si falla escribir `result.json`.
8. `finish()` clasifica, escribe `result.json` (el último fichero que se escribe, porque quien lo lee da por
   hecho que lo demás ya está) y el `status.json` final (con `pending_question` a `null`), enseña la respuesta
   final y el resumen y devuelve el código. Si ni siquiera se puede escribir en la carpeta de resultados, sale con
   5.

El orden en la carpeta de resultados es, por tanto, `native/` → `transcript.jsonl` → `changes.patch` →
`result.json` ([contrato](../contrato.md)).

De lo que dejan los pasos anteriores, `result.json` toma `tool_calls` y `subagents` del transcript, `git_branch`,
`git_commit` y `files_changed` de la foto, `questions`, `questions_supported` y `waiting_ms` del `Asker` (0, `true` y 0 si no
hubo `Runner`), y `session_id` del agente o, si no llegó, el de la conversación recogida. Con `--git rw`, `_git_end`
añade `git_commit_end` (`HEAD` al acabar) y `commits` ([foto](foto.md#los-commits-de---git-rw)). Cuándo cada uno vale `null`, en
[contrato](../contrato.md#resultjson).

## Con OpenCode

El flujo es el mismo con otro vigilante y la VM creada con `opencode` ([vm](vm.md)). Cambia en cuatro sitios:

- **El servidor sigue vivo** al acabar `runner.run()` y no se para hasta `shutdown()` (paso 5): la recogida usa la API
  (`self.agent_runner.api`). `agent_runner` es el último vigilante, que sigue ahí tras `run()` (`self.runner` pasa a `None`).
- **`collect()` llama a `_collect_opencode`**, que trae a `native/` el export y los mensajes de la sesión y de sus hijas
  ([opencode-resultado](opencode-resultado.md)). Sin sesión creada no hay nada que recoger y la recogida queda sin error.
- **La conversación se lee una vez** de `native/` (`_opencode_conversation`, `load_conversation`) y de ahí salen el
  transcript y los números de `result.json` (`build_result(conversation=…)`: `final_message`, `turns`, `duration_api_ms`,
  `models` y la suma de `tokens` y `cost_usd` de la principal y las hijas). Con Claude esos números salen del `result` del agente (con `--terminal`, de la conversación).
- **El error de una sesión `failed`** que no llegó por los eventos (`session.execution.failed`) se toma del `idle` de la
  conversación recogida (`_complete_opencode_error`), para poder decir por qué y saber si fue de cuota.

## Con `--terminal`

Con `ctx.terminal` ([terminal](terminal.md)) el flujo es el mismo con otro vigilante: `_new_runner` elige `TerminalRunner`
(Claude) u `OpenCodeTerminalRunner` ([OpenCode](terminal.md#opencode)), que abre el TUI del agente en la terminal de la
persona y espera a que salga. Con OpenCode, además, se recogen todas las sesiones y `_read_opencode_terminal_metrics`
llena `terminal_metrics` con `result.opencode_terminal_numbers`
([opencode-resultado](opencode-resultado.md#con---terminal-todas-las-sesiones)). Con Claude cambia en cinco sitios:

- **No hay `result` ni `init`**: `RunOutcome.result` e `init` son `None` y `ctx.prompt` puede ser `None`. La versión del
  agente sale de `claude --version` (`_read_agent_version`) y el `session_id`, de la conversación recogida.
- **Las señales en fase `RUN` llegan igual**: `_on_signal` llama a `self.runner.request_stop(...)` tanto para SIGTERM (el de
  `stop`) como para un SIGINT que llegue al vigilante (mandado a mano; el Ctrl+C de la persona va a Claude por el pty). El runner
  sale con `stopped` al momento: termina el `sbx exec` con `terminate()` y, a los 5 s, `kill()`, sin `killpg`. A partir de ahí,
  `collect`, `destroy`, `artifacts` y `finish` y sus segundas señales son los de la tabla de abajo. No hay `Asker`
  (`self.asker` es `None`).
- **La recogida es la de siempre**, cerrando antes con SIGTERM el `claude` que siga vivo (`_close_claude`): `collect()` trae `~/.claude/projects/` entero, sin depender del `session_id`, y el
  transcript lleva todas las conversaciones (`write_transcript(every_session=True)`,
  [transcript](transcript.md#qué-sesión-se-lee)); `changes.patch` se saca igual.
- **Las métricas salen del transcript**: tras escribirlo, `_read_terminal_metrics` pasa sus conversaciones a
  `claude_metrics.read_metrics` y guarda `terminal_metrics` y `terminal_final_message`, que `finish()` da a
  `build_result`. Un fallo al leerlas se anota en `error`, las deja a `null` y no cambia el estado
  ([terminal](terminal.md#las-métricas)).
- **El estado sale del código del agente** ([La clasificación del estado](#la-clasificación-del-estado)) y `show_summary` no
  enseña `final_message` (el resumen lleva el coste, o `?` si no se sabe).

## La clasificación del estado

`result.classify` mira, por este orden:

1. una excepción: `infra_error`; `error` dice si fue de sbx o interna de agent-sandbox (un fallo no previsto es
   siempre `infra_error`, nunca `failed`);
2. que se pidió parar: `stopped`;
3. que se pasó el límite del host: `timeout`;
4. el `result` de Claude, si llegó: `quota_exhausted`, `completed` o `failed`. Con OpenCode, el `outcome` de la sesión, si
   acabó: `succeeded` es `completed`; `failed` es `quota_exhausted` si su error es de cuota ([ADR-14](../ADR.md#adr-14--la-cuota-agotada-de-opencode-se-reconoce-por-reglas-sobre-su-error))
   y `failed` si no; `interrupted` sin que nadie lo pidiera es `failed` ([opencode-resultado](opencode-resultado.md#cómo-se-clasifica-el-estado));
5. con `--terminal`, sin `result`, el código del proceso por `classify_terminal`: 0 `completed`, 125 `infra_error`, otro
   `failed` (también 124, que sin `timeout` no es un límite) ([terminal](terminal.md#el-runoutcome-y-el-estado));
6. el código del proceso: 124 es `timeout`, 125 es `infra_error`, y cualquier otra cosa (incluido que se tuviera que
   matar) es `failed`: el agente acabó sin dar `result`. Con OpenCode es el del servidor, y solo vale si murió por su cuenta.

`error` junta el texto de la clasificación con las notas de la foto, la recogida, el transcript, el patch y el
borrado.

## La recogida y la extracción segura del tar

`/agent-sandbox/lib/agent_sandbox/collect.py` trae la conversación con `sbx exec <n> tar -C
/home/agent/.claude/projects -cf - .` y la extrae en `native/claude-projects/`. **El tar sale de la VM y no se
fía**: el agente podría haber puesto lo que quisiera en ella. `safe_extract` valida cada miembro a mano y solo deja
pasar ficheros y carpetas normales cuya ruta, relativa y sin `..`, cae dentro de la carpeta de destino; rutas
absolutas, `..`, enlaces duros o simbólicos, dispositivos y fifos se saltan y se cuentan (y se avisa en `error`). Si
el python tiene `tarfile.data_filter` (3.12 y los parches de 3.10 y 3.11), extrae además con `filter="data"`. Un tar
que pasa de 2 GiB en total se rechaza entero. La recogida espera como mucho 5 minutos.

## Ctrl+C y las señales

`execute()` instala manejadores de SIGINT y SIGTERM (este último es el que manda `stop`, [gestion](gestion.md#stop)) mientras dura y los deja
como estaban. Un manejador no hace nada delicado: según la fase (`self.phase`) y cuántas señales han llegado,
apunta lo que pasa o corta lo que se esté haciendo. Solo se instalan en el hilo principal. Como el Ctrl+C real va al
grupo de procesos, todas las órdenes de sbx se lanzan en su propia sesión.

| Fase | La primera señal | La segunda |
|---|---|---|
| `create` (la foto inicial y crear la VM) | Corta lo que se esté haciendo (`StopRequested`, un `KeyboardInterrupt`) si está dentro de la ventana interrumpible; si no, queda pendiente y se atiende al salir. Se borra la carpeta de la foto y lo creado de la VM, y la ejecución acaba en `stopped` sin lanzar el agente | — |
| `run` (agente en marcha) | `runner.request_stop`: el runner sale con `stopped` en ~0,2 s y sigue el flujo normal (recoge, transcript y patch, `stopped`, borra). También si espera una respuesta: el `Asker` se cierra, mata al answerer y despierta a la terminal; la pregunta queda sin respuesta. Con OpenCode hace antes un `interrupt` de la sesión ([opencode](opencode.md#parar-y-el-límite-del-host)) | Pide saltarse la recogida y, con ella, el transcript y el patch |
| `collect` (recoger) | Solo avisa: si la ejecución ya había acabado sola, no cambia su estado | Corta la recogida, deja la nota «No se recogió la conversación» y el borrado va directo |
| `destroy` (borrar la VM) | Corta el borrado normal y hace el rápido (`destroy(clear_rules=False)`), que ya no se interrumpe: no se deja una VM viva por impaciencia | Solo avisa |
| `artifacts` (transcript y patch) | Solo avisa | Corta lo que se esté escribiendo y salta lo que quede, con la nota «No se escribió …» (los ficheros se escriben de forma atómica, así que no queda ninguno a medias). Con la señal que ya pidió saltarse la recogida, no se escribe ninguno |
| `finish` (`result.json`) | Solo avisa: no se puede dejar sin resultado | Solo avisa |

En todos los casos, `result.json` se escribe y la foto se borra. Un Ctrl+C sin manejador (en otro hilo, o fuera de
una ejecución) también acaba en `stopped`. SIGHUP (cerrar la terminal) no se trata: la ejecución queda huérfana,
con su entrada en el registro, y la limpia la próxima orden que la vea ([registro](registro.md#huérfanas)).

La segunda señal es también lo que `stop` manda cuando el vigilante tarda más de 2 minutos en responder al primer
SIGTERM: salta la recogida y borra la VM ya.
