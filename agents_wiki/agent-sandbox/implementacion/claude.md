---
description: Cómo se lanza Claude en modo SDK por sbx exec -i (la orden de claude.build_argv, con --json-schema) y qué hace el Runner que lo vigila - prompt por stdin, hilos de lectura, línea de progreso, AskUserQuestion delegada al Asker o rechazada con --no-ask, cierre de stdin tras el result, matar el grupo y el RunOutcome - qué toma result.json del result de Claude y qué pone el Runner a disposición de otro agente (question_origin, deliver_answer, reject_question, shutdown), que redefine OpenCodeRunner.
---

# Claude en modo SDK

`claude.build_argv` da la orden que se lanza con `sbx exec -i -w <proyecto> <n>`:

```
env -u GH_TOKEN AGENT_KIT_SITIO=sandbox CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1 [timeout <s>] claude -p --input-format stream-json --output-format stream-json --verbose
    --permission-prompt-tool stdio --dangerously-skip-permissions [--model M] [--json-schema ESQUEMA]
```

`ESQUEMA` es el **texto** del fichero de `--json-schema`, que `validate_run` lee y comprueba que es JSON; a la VM no
llega ningún fichero.

`AGENT_KIT_SITIO=sandbox` le dice al agente dónde está ([vm](vm.md#la-vm)).

`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1` deja los subagentes y Bash siempre en primer plano
([ADR-24](../ADR.md#adr-24--claude-se-lanza-sin-tareas-en-segundo-plano)).

`run --terminal` no usa este modo ni este `Runner`: abre el TUI con otro vigilante ([terminal](terminal.md)).

El porqué del modo SDK está en el [ADR-03](../ADR.md#adr-03--las-preguntas-de-claude-van-en-modo-sdk-desde-el-host), y lo
que emite, en [comportamiento](../comportamiento.md#el-stream-json). `runner.Runner` lo vigila:

- Manda el prompt como primer mensaje `user` por stdin. Con `--then-prompt` hay un `Runner` por prompt, y el segundo
  (`then=True`) manda el otro texto y lo dice en el progreso ([dos prompts](execution.md#con-dos-prompts)).
- Un hilo lee stdout y otro stderr y los pasan por una cola, así el bucle (cada 0,2 s) nunca se queda bloqueado en
  una lectura y puede mirar el límite del host y las paradas.
- Cada línea de stdout se convierte en líneas de progreso
  (`claude.ProgressFormatter`; formato en [contrato](../contrato.md#progresslog-y-la-terminal)). De stderr se guardan en
  memoria las últimas 50 líneas, para los mensajes de error. Ninguno de los dos se guarda en un fichero. Un evento que no se
  puede interpretar no rompe la ejecución: se anota en el progreso.
- Con `--no-ask`, un `control_request` de `AskUserQuestion` se rechaza al momento (`reject_question`, con la línea
  `! Pregunta rechazada (--no-ask): decide el agente.`) sin pasar por el `Asker`
  ([ADR-20](../ADR.md#adr-20--con---no-ask-toda-pregunta-se-rechaza-y-decide-el-agente)). Sin esa opción,
  un `control_request` `can_use_tool` de `AskUserQuestion` **no se contesta en el momento**: se le pasa al `Asker`
  (`Runner.asker`, [quién contesta](contestar.md)), que deja la pregunta esperando y manda la respuesta a Claude por
  stdin (`Runner.send_control_response`) cuando llega: la de la persona, la del `--answerer` o un fichero
  ([preguntas](preguntas.md)) o, si vence `--wait` o la pregunta no se puede atender, un `deny` con el mensaje «Nadie ha
  contestado a tiempo: decide tú lo que te parezca mejor, dilo en tu respuesta y sigue.». El bucle de lectura no se
  bloquea mientras tanto y el agente sigue en la misma sesión. Cualquier otra herramienta se permite con su entrada
  (con `--dangerously-skip-permissions` no llega ninguna más), y otro tipo de petición recibe un error.
- Con el evento `result` se guarda y se cierra stdin. Si el proceso no sale en 60 s, se mata.
- Al acabar la vigilancia, por lo que sea (`result`, parada, límite del host, el agente muerto), se cierra el
  `Asker`: cancela lo que esperara una respuesta y espera a sus hilos.
- Matar es `SIGTERM` al grupo de procesos de `sbx exec` y, a los 5 s, `SIGKILL`. No mata lo de dentro de la VM: eso
  lo hace `timeout` o borrar la VM.
- `run()` devuelve un `RunOutcome` (por qué se dejó de vigilar: `finished`, `stopped` o `host_timeout`, el
  `result`, el código de `sbx exec`, el evento `init`, de donde salen la versión del agente y el `session_id`) y
  nunca borra la VM.

## Lo que sale del `result`

Todo lo que se sabe del gasto sale de este evento: sin él (un `timeout`, una parada) queda a `null`, porque con Claude en modo
SDK no se recoge la conversación ([la recogida](execution.md#la-recogida)). El `session_id` es el del `result` o, si no llegó,
el del `init`. Si acaba con error y sin texto en `result`, `error` lleva los de su lista `errors`.

Además de los números y la respuesta final, `result.build_result` copia `structured_output` tal cual, sin validarlo
contra el esquema (lo hace quien lanza; puede ser `null` aunque el `subtype` sea `success`,
[comportamiento](../comportamiento.md#la-salida-estructurada---json-schema-en-modo-sdk)), y `claude_result_fields` saca
`permission_denials`, `agent_duration_ms`, `result_subtype` e `is_error`
([contrato](../contrato.md#resultjson)).

## Lo que es de cada agente

`Runner` es también la base del vigilante de OpenCode ([OpenCode](opencode.md): `OpenCodeRunner` hereda su terminal, su
`progress.log`, sus paradas y su límite del host). Lo que el `Asker` necesita de cada agente son tres métodos del `Runner`, que
`OpenCodeRunner` redefine, y el `Asker` no sabe de qué agente es ([quién contesta](contestar.md#el-asker)):

- `question_origin(tool_use_id)`: quién preguntó, `(origen del progreso, id del subagente o None)`. En Claude sale del
  `tool_use_id` de la llamada; en OpenCode, de la sesión del form.
- `deliver_answer(request_id, tool_input, answer)`: cómo se le da al agente la respuesta ya publicada. En Claude, `allow` con
  las `answers` (o el `deny` de `wait_expired`) por stdin con `send_control_response`; en OpenCode, un `POST` al form.
- `reject_question(request_id)`: cómo se le dice «decide tú» si la pregunta no se puede atender. En Claude, un `deny`.

`request_id` es opaco para el `Asker`: en Claude, el de su `control_request`; en OpenCode, un `opencode.FormRef`.
`shutdown()` es lo último que se le pide al agente, tras la recogida y antes de borrar la VM: en Claude no hace nada
(`run()` ya lo dejó todo parado) y en OpenCode para el servidor, que tenía que seguir vivo.
