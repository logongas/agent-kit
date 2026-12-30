---
description: La clase Execution (y su base SignalGuard, que comparte con exec) y el flujo de estados de un run con Claude o con OpenCode (rama y commit del proyecto, VM, agente, recogida, borrado de la VM, result.json), qué cambia con --terminal (otro vigilante, sin result ni init, cerrar claude antes de recoger, las métricas desde las conversaciones, el estado por el código de salida del agente) y con OpenCode (otro vigilante, el servidor vivo hasta shutdown() tras recoger por la API, la conversación y el error de la sesión para result.json), cómo se lanza el segundo prompt de --then-prompt en la misma VM, cómo se clasifica el estado final, la recogida del gasto en una carpeta temporal que se borra siempre (con la extracción segura del tar), lo que se lee del git del proyecto, la entrada del registro de la máquina (claim) que apunta el nombre de la VM y se quita al acabar, y qué hace cada fase (create, run, collect, destroy, finish) ante la primera y la segunda señal (Ctrl+C, el SIGTERM de stop o el SIGHUP de cerrar la ventana, que nunca es la segunda), también con la terminal ya cerrada.
---

# La clase `Execution`

`Execution(ctx, claim=claim).execute()` (`/agent-sandbox/lib/agent_sandbox/execution.py`) es lo que ejecuta `run`, ya con
`--output` creada y la ejecución apuntada en el registro de la máquina ([registro](registro.md)). `claim` es la
entrada del registro (`registry.Claim`) y es opcional (sin ella, las pruebas y quien use `Execution` solo no se
apuntan).

**`SignalGuard`.** Es la base de `Execution` y de la ejecución de [`exec`](exec.md): instala los manejadores de
`STOP_SIGNALS` (SIGINT, SIGTERM y SIGHUP), da las ventanas donde una señal puede cortar lo que se hace y borra la VM pase
lo que pase. Cada una pone su propio `_on_signal`.

**El registro.** El constructor genera el nombre de la VM y se lo dice a la entrada (`claim.set_sandbox(vm.name)`)
antes de crear nada en sbx, así que una VM que existe siempre está en el registro y, si el vigilante muere, quien
limpie la huérfana sabe qué borrar. `execute()` quita la entrada (`claim.release()`, idempotente y sin lanzar) en el
`finally`, **en cualquier estado final y también con Ctrl+C o una excepción**. Orden de
`cmd_run`: `validate_run` → `claim` → `create_run` → `Execution(claim=…)`. Si algo falla entre el `claim` y
`execute()`, lo quita el `with` de `cmd_run`, y un SIGTERM o un SIGHUP en ese tramo se trata como un Ctrl+C
(`registry.stop_signals_as_interrupt`, [registro](registro.md#cómo-se-apunta-un-run)).

Flujo de `execute()`:

1. `status.json` pasa a `running` (fase `CREATE`).
2. Se leen la rama y el commit del proyecto ([abajo](#el-git-del-proyecto)) y se crea la VM, las dos cosas dentro de la
   misma ventana interrumpible. Va antes de lanzar el agente porque con `--git rw` puede mover `HEAD`.
3. El vigilante lanza al agente y lo vigila (fase `RUN`): el `Runner` ([Claude en modo SDK](claude.md)) o, con `--agent opencode`, el
   `OpenCodeRunner` ([OpenCode](opencode.md)); `_new_runner` elige. Si el agente pregunta, el vigilante se queda esperando la
   respuesta sin dejar de vigilar ([quién contesta](contestar.md)): `--timeout`, `stop` y Ctrl+C siguen valiendo, y
   `Execution` guarda el `Asker` (`self.asker`), que sigue ahí cuando acaba el vigilante. Con `--then-prompt`, este paso se
   repite ([abajo](#con-dos-prompts)).
4. **Antes de borrar la VM, pase lo que pase** (bien, mal, `timeout`, stop o una excepción), `collect()` (fase `COLLECT`)
   saca el gasto de la conversación si hace falta ([la recogida](#la-recogida)) y lee la versión del agente (la de
   `system/init` o, si no llegó, `claude --version` en la VM; con OpenCode, la de `GET /api/info` o, si no, `opencode
   --version`). Nunca lanza: un fallo se apunta en las notas y **no cambia el estado**. Con OpenCode, justo después
   (también si la recogida falla o la corta una señal) se llama a `agent_runner.shutdown()`, que para el servidor: tenía
   que seguir vivo para recoger.
5. Se borra la VM (fase `DESTROY`); si no se puede, tampoco cambia el estado: se anota y se avisa para que se borre a mano
   (`sbx rm --force <n>`).
6. `finish()` (fase `FINISH`) clasifica, escribe `result.json` (el último fichero que se escribe, porque quien lo lee da por
   hecho que lo demás ya está) y el `status.json` final (con `pending_question` a `null`), enseña la respuesta
   final y el resumen y devuelve el código. Si ni siquiera se puede escribir en la carpeta de resultados, sale con
   5.

De lo que dejan los pasos anteriores, `result.json` toma `git_branch` y `git_commit` del paso 2, `questions`,
`questions_supported` y `waiting_ms` del `Asker` (0, `true` y 0 si no hubo `Runner`; con dos prompts, la suma de los dos), y `session_id` del agente (su
`result` o su `init`) o, si no llegó, el de la conversación recogida. Cuándo cada uno vale `null`, en
[contrato](../contrato.md#resultjson).

## La recogida

De la conversación solo interesa lo que cuesta. Con Claude y sin `--terminal` no se trae nada: el gasto, los turnos y la
respuesta final vienen en su evento `result`, y sin él quedan a `null`. Con OpenCode o con `--terminal`
(`_must_collect`) no hay ese evento, y `collect()`:

1. crea una carpeta temporal del host (`agent-sandbox-*`), fuera de la de resultados;
2. trae a ella la conversación (`_collect_conversation`): con Claude, por `tar`; con OpenCode, por la API
   ([opencode-resultado](opencode-resultado.md));
3. la lee (`_read_usage`): el gasto, los turnos, la respuesta final y el id de la sesión. Con OpenCode queda además en
   `self.conversation`, de donde sale el error de la sesión;
4. borra la carpeta **siempre**, también si la lectura falla o la corta una señal
   ([ADR-27](../ADR.md#adr-27--solo-se-guarda-el-gasto-y-lo-que-hace-falta-para-funcionar)).

Un fallo de la recogida o de la lectura se avisa por stderr, se anota en `error` y deja a `null` lo que no se sepa.

**La extracción segura del tar.** `/agent-sandbox/lib/agent_sandbox/collect.py` trae la conversación de Claude con `sbx exec
<n> tar -C /home/agent/.claude/projects -cf - .`. **El tar sale de la VM y no se
fía**: el agente podría haber puesto lo que quisiera en ella. `safe_extract` valida cada miembro a mano y solo deja
pasar ficheros y carpetas normales cuya ruta, relativa y sin `..`, cae dentro de la carpeta de destino; rutas
absolutas, `..`, enlaces duros o simbólicos, dispositivos y fifos se saltan y se cuentan (y se avisa en `error`). Si
el python tiene `tarfile.data_filter` (3.12 y los parches de 3.10 y 3.11), extrae además con `filter="data"`. Un tar
que pasa de 2 GiB en total se rechaza entero. La recogida espera como mucho 5 minutos.

## El git del proyecto

`/agent-sandbox/lib/agent_sandbox/project_git.py` es lo que se le pregunta al git del proyecto desde el host, sin escribir
nada en él. Las órdenes van sin las variables `GIT_*` heredadas (un `GIT_DIR` de fuera cambiaría de repositorio), con
`LC_ALL=C` y un límite de 60 s. No lanza: lo que git no sepa decir es `None`.

- `git_info(proyecto)` da la rama y el commit de `HEAD`. La rama es `None` con `HEAD` separado; los dos, si la carpeta no
  es git, no hay git o falla.
- Con `--git rw`, `_git_end` añade al acabar `git_commit_end` (`HEAD` entonces) y `commits`, de `git_commits(proyecto,
  inicio, fin)`: los de `git log inicio..fin`, del más antiguo al más nuevo. Se ejecuta en el host sobre un repositorio en
  el que el agente ha podido escribir, así que lleva `--no-show-signature` (para no ejecutar un `gpg.program` configurado)
  y `--no-replace-objects` (para que una referencia `replace` no esconda commits).

## Con dos prompts

`_run_prompt()` lanza el agente con `self.runner`, espera a que acabe y apunta el prompt en `self.prompts` (un
`result.PromptRun` con su `RunOutcome` y lo que tardó), aunque lo corte una excepción; si el proceso no llegó a lanzarse, no
lo apunta. Con `--then-prompt`, si el primero se clasifica como `completed`, `_run_then()` lanza el segundo sin salir de la
fase `RUN`:

1. Si el primero dio su `result` pero hubo que matar su `sbx exec` porque no acababa, su `claude` puede seguir vivo en la VM.
   Se cierra con `KILL_CLAUDE_ARGV`: SIGTERM y, si a los 10 s sigue ahí, SIGKILL. Si no se puede, el segundo no se lanza
   (`infra_error`): habría dos agentes a la vez en el proyecto.
2. Crea otro `Runner` con `then=True`: manda `ctx.then_prompt`, con una conversación nueva, y su `timeout` es lo que queda de
   `--timeout`. Cada `Runner` tiene su `Asker`; `self.askers` los guarda todos.
3. **Una señal que llega entre los dos** le toca al runner del primero, que ya había acabado. Por eso, con el nuevo ya puesto,
   se mira si al anterior se le pidió parar: entonces el segundo no se lanza y la ejecución acaba en `stopped`.
4. `_run_prompt()` otra vez.

`outcome`, `runner` y `asker` son siempre los del último. `finish()` pone a cada prompt su estado y `build_result` suma el
gasto ([contrato](../contrato.md#run---then-prompt)).

## Con OpenCode

El flujo es el mismo con otro vigilante y la VM creada con `opencode` ([vm](vm.md)). Cambia en cuatro sitios:

- **El servidor sigue vivo** al acabar `runner.run()` y no se para hasta `shutdown()` (paso 4): la recogida usa la API
  (`self.agent_runner.api`). `agent_runner` es el último vigilante, que sigue ahí tras `run()` (`self.runner` pasa a `None`).
- **`_collect_opencode`** trae a la carpeta temporal el export y los mensajes de la sesión y de sus hijas
  ([opencode-resultado](opencode-resultado.md)). Sin sesión creada no hay nada que recoger y la recogida queda sin error.
- **Los números de `result.json`** salen de esa conversación (`build_result(conversation=…)`: `final_message`, `turns`,
  `duration_api_ms`, `models` y la suma de `tokens` y `cost_usd` de la principal y las hijas).
- **El error de una sesión `failed`** que no llegó por los eventos (`session.execution.failed`) se toma del `idle` de la
  conversación recogida (`_complete_opencode_error`), para poder decir por qué y saber si fue de cuota.

## Con `--terminal`

Con `ctx.terminal` ([terminal](terminal.md)) el flujo es el mismo con otro vigilante: `_new_runner` elige `TerminalRunner`
(Claude) u `OpenCodeTerminalRunner` ([OpenCode](terminal.md#opencode)), que abre el TUI del agente en la terminal de la
persona y espera a que salga. Con OpenCode, además, se recogen todas las sesiones y sus números van como los de Claude
(`terminal_metrics`, con `result.opencode_terminal_numbers`,
[opencode-resultado](opencode-resultado.md#con---terminal-todas-las-sesiones)). Con Claude cambia en cinco sitios:

- **No hay `result` ni `init`**: `RunOutcome.result` e `init` son `None` y `ctx.prompt` puede ser `None`. La versión del
  agente sale de `claude --version` (`_read_agent_version`) y el `session_id`, de la conversación recogida.
- **Las señales en fase `RUN` llegan igual**: `_on_signal` llama a `self.runner.request_stop(...)` con SIGTERM (el de
  `stop`), con SIGHUP (se cierra la ventana) y con un SIGINT que llegue al vigilante (mandado a mano; el Ctrl+C de la persona va a Claude por el pty). El runner
  sale con `stopped` al momento: termina el `sbx exec` con `terminate()` y, a los 5 s, `kill()`, sin `killpg`. A partir de ahí,
  `collect`, `destroy` y `finish` y sus segundas señales son los de la tabla de abajo. No hay `Asker`
  (`self.asker` es `None`).
- **Se recoge la conversación**, cerrando antes con SIGTERM el `claude` que siga vivo (`_close_claude`): se trae
  `~/.claude/projects/` entero, sin depender del `session_id`.
- **Las métricas salen de todas las conversaciones** (`_read_claude_usage`, [terminal](terminal.md#las-métricas)):
  `terminal_metrics` y `terminal_final_message`, que `finish()` da a `build_result`.
- **El estado sale del código del agente** ([La clasificación del estado](#la-clasificación-del-estado)) y `show_summary` no
  enseña `final_message` (el resumen lleva el coste, o `?` si no se sabe).

## La clasificación del estado

`result.classify` mira, por este orden:

1. una excepción: `infra_error`; `error` dice si fue de sbx o interna de agent-sandbox (un fallo no previsto es
   siempre `infra_error`, nunca `failed`);
2. que se pidió parar: `stopped`;
3. que se pasó el límite del host: `timeout`;
4. el `result` de Claude, si llegó: `quota_exhausted`, `completed` o `failed`. El texto de un `failed` es su `result` o,
   si no lo trae (`error_during_execution`), los de su lista `errors`. Con OpenCode, el `outcome` de la sesión, si
   acabó: `succeeded` es `completed`; `failed` es `quota_exhausted` si su error es de cuota ([ADR-14](../ADR.md#adr-14--la-cuota-agotada-de-opencode-se-reconoce-por-reglas-sobre-su-error))
   y `failed` si no; `interrupted` sin que nadie lo pidiera es `failed` ([opencode-resultado](opencode-resultado.md#cómo-se-clasifica-el-estado));
5. con `--terminal`, sin `result`, el código del proceso por `classify_terminal`: 0 `completed`, 125 `infra_error`, otro
   `failed` (también 124, que sin `timeout` no es un límite) ([terminal](terminal.md#el-runoutcome-y-el-estado));
6. el código del proceso: 124 es `timeout`, 125 es `infra_error`, y cualquier otra cosa (incluido que se tuviera que
   matar) es `failed`: el agente acabó sin dar `result`. Con OpenCode es el del servidor, y solo vale si murió por su cuenta.
   Con el 125 y sin `result`, `error` cita las últimas líneas de stderr.

`error` junta el texto de la clasificación con las notas de la recogida y el borrado.

## Ctrl+C y las señales

`execute()` instala manejadores de SIGINT, SIGTERM (el que manda `stop`, [gestion](gestion.md#stop)) y SIGHUP (el de cerrar
la ventana) mientras dura y los deja
como estaban. Un manejador no hace nada delicado: según la fase (`self.phase`) y cuántas señales han llegado,
apunta lo que pasa o corta lo que se esté haciendo. Solo se instalan en el hilo principal. Como el Ctrl+C real va al
grupo de procesos, todas las órdenes de sbx (salvo el `sbx exec -it` de `--terminal`) se lanzan en su propia sesión.

| Fase | La primera señal | La segunda |
|---|---|---|
| `create` (leer el git del proyecto y crear la VM) | Corta lo que se esté haciendo (`StopRequested`, un `KeyboardInterrupt`) si está dentro de la ventana interrumpible; si no, queda pendiente y se atiende al salir. Se borra lo creado de la VM y la ejecución acaba en `stopped` sin lanzar el agente | — |
| `run` (agente en marcha) | `runner.request_stop`: el runner sale con `stopped` en ~0,2 s y sigue el flujo normal (recoge, borra, `result.json`). También si espera una respuesta: el `Asker` se cierra, mata al answerer y despierta a la terminal; la pregunta queda sin respuesta. Con OpenCode hace antes un `interrupt` de la sesión ([opencode](opencode.md#parar-y-el-límite-del-host)) | Pide saltarse la recogida |
| `collect` (recoger el gasto) | Solo avisa: si la ejecución ya había acabado sola, no cambia su estado | Corta la recogida, deja la nota «No se recogió la conversación» (si había algo que recoger) y el borrado va directo |
| `destroy` (borrar la VM) | Corta el borrado normal y hace el rápido (`destroy(clear_rules=False)`), que ya no se interrumpe: no se deja una VM viva por impaciencia | Solo avisa |
| `finish` (`result.json`) | Solo avisa: no se puede dejar sin resultado | Solo avisa |

En todos los casos `result.json` se escribe. Un Ctrl+C sin manejador (en otro hilo, o fuera de
una ejecución) también acaba en `stopped`.

**Cerrar la ventana** es la primera señal ([ADR-06](../ADR.md#adr-06--run-siempre-va-en-primer-plano)): `stopped` (4), con
`Parado (SIGHUP).` en `error` si el agente ya trabajaba («Interrumpido (Ctrl+C) antes de acabar.» si aún no se había lanzado).

- **Nunca cuenta como segunda señal** (`_note_signal`): puede llegar repetido, y no es una persona con prisa. Un SIGHUP con
  otra señal ya recibida no se tiene en cuenta.
- Un SIGHUP que ya se ignoraba al empezar se sigue ignorando: con `nohup`, cerrar la terminal no para nada. Donde no
  existe `signal.SIGHUP`, no se captura.
- **Desde que llega, la terminal puede no existir**, y escribir en ella falla (`EIO`). Todo lo que se dice a la persona va
  por `console.say` (`/agent-sandbox/lib/agent_sandbox/console.py`), por `write_terminal` de los vigilantes o, desde el
  manejador, por `_tell`: ninguno lanza. `console.discard` manda además a `/dev/null` la salida que ya no se puede
  escribir, porque si no Python lo reintenta al salir y cambia el código de salida por 120. Un `print` a secas en el
  camino de una ejecución volvería a cortar la limpieza.

La segunda señal es también lo que `stop` manda cuando el vigilante tarda más de 2 minutos en responder al primer
SIGTERM: salta la recogida y borra la VM ya.
