---
description: Las tres órdenes de gestión de ejecuciones desde otra terminal - status (reporting.py - el flujo load_status, limpiar la huérfana bajo el cerrojo y releer; qué enseña en marcha, esperando y acabada; códigos y el caso de una ejecución que dice running pero no está en el registro), stop (stopping.py - a quién señala y cuándo, el sondeo de result.json, el segundo SIGTERM, la limpieza como huérfana con stopped y sus códigos) y list (listing.py - la tabla, las que esperan respuesta, las entradas a reintentar y los restos de sandboxes sin falsos positivos).
---

# `status`, `stop` y `list`

Las tres órdenes miran o cambian una ejecución desde **otra terminal**, sin hablar con el proceso que la vigila:
leen el registro ([registro](registro.md)) y la carpeta de resultados ([contrato](../contrato.md)). No hay `status -f`
ni `-d` ([ADR-06](../ADR.md#adr-06--run-siempre-va-en-primer-plano)): `run` va siempre en primer plano y, para
seguirlo, se lanza `status` las veces que haga falta. Los códigos de salida de las tres, junto a los de las demás
órdenes, en [contrato](../contrato.md#códigos-de-salida).

`<dir>` de `status` y `stop` se valida con `status.load_status(<dir>)` (`/agent-sandbox/lib/agent_sandbox/status.py`): tiene
que ser una carpeta que exista con un `status.json` legible, que sea un objeto y traiga `schema_version` y `state`. Si
no, es un `UsageError` y la orden sale con 2 (lo mismo que `answer`). Se vuelve a leer después de coger el cerrojo,
porque la ejecución puede haber cambiado mientras tanto.

## `status`

`/agent-sandbox/lib/agent_sandbox/reporting.py`. Flujo:

1. `load_status(<dir>)`: 2 si no es una ejecución.
2. Bajo el cerrojo del registro: si la ejecución está en él (`find_entry`) y su vigilante no vive (`is_orphan`), se
   limpia en el acto con `finish_entry` (borra su VM, deja `result.json` con `infra_error` y el `status.json` final,
   quita la entrada) y se avisa por stderr. Si el borrado de la VM falla, la entrada se retiene y se dice.
3. **Se releen `status.json` y `result.json` después de tener el cerrojo**, para enseñar lo último aunque la
   ejecución acabe justo ahora (escribe `result.json` y `status.json` antes de quitar su entrada).

Un `result.json` válido (un objeto con un `status` conocido) **manda sobre `status.json`**: si existe, la ejecución ha
acabado con ese estado. Uno ilegible o no válido se avisa por stderr y se enseña lo que diga `status.json`.

**Qué enseña** (stdout; los avisos, por stderr):

- **En marcha o esperando**: `Estado: running (en marcha)` o `waiting_answer (esperando una respuesta)`, agente,
  proyecto, carpeta de resultados, sandbox, `Empezó` con el tiempo transcurrido y `Vigilante: pid N`. Si espera, la
  pregunta pendiente tal como la enseña `answer` (`human.render_header` y `render_question`, sin pedir respuesta) y
  `Para contestar: agent-sandbox.sh answer <dir>`.
- **Acabada**: el resumen de `result.json` (`result.format_summary`: estado, coste, tiempo y modelo), más el código de
  salida, los ficheros cambiados y el `error` si lo hay, y después agente, proyecto, carpeta, sandbox, cuándo empezó
  y cuándo acabó. De un [`exec`](exec.md) (se reconoce porque su `result.json` tiene `command_exit_code`), el código
  de la orden en vez del coste y el modelo, y sin ficheros cambiados. En `status` y en `list` su agente es `exec`.

**Código de salida**: `0` si está en marcha o esperando; el `exit_code` de la ejecución si ha acabado (el del
`result.json`, o el de su estado en `status.json` si no se puede leer, o 5 si no se conoce); `5` también si era
huérfana y se acaba de limpiar (su `result.json` es `infra_error`); `2` si `<dir>` no es una ejecución.

**Una ejecución que dice `running` o `waiting_answer` pero no está en el registro.** Es un caso raro (su entrada se
perdió, otro `XDG_STATE_HOME`, otra máquina). No se miente sobre su estado: se enseña el de `status.json` y se avisa
por stderr. Si el vigilante de `status.json` es de esta máquina (`watcher.host`) y ya no vive, murió sin acabar: se
dice y sale con `5` (así un `status` en un bucle no espera para siempre). Si vive, o es de otra máquina y no se puede
comprobar, sale con `0` con el aviso.

## `stop`

`/agent-sandbox/lib/agent_sandbox/stopping.py`. Hace lo mismo que un Ctrl+C en la terminal del `run`: el vigilante recoge
`native/`, escribe `result.json` con `stopped` y borra la VM ([`Execution`](execution.md#ctrlc-y-las-señales)). Flujo:

1. `load_status(<dir>)`: 2 si no es una ejecución.
2. **Bajo el cerrojo**:
   - Si ya acabó (`result.json` válido, o `status.json` en un estado final): lo dice con su estado y su código y sale
     con 0 sin tocar nada.
   - **A quién se señala.** El pid sale de la entrada del registro, nunca de `status.json` sin comprobar. Sin entrada,
     se usa el de `status.json` solo si su `host` es esta máquina, trae `pid_start` y `watcher_alive` lo confirma.
     Justo antes de mandar nada se comprueba otra vez `watcher_alive(pid, pid_start)` (así no se señala un pid
     reutilizado), y el SIGTERM va **solo a ese pid, no a su grupo** (`os.kill`, sin `killpg`).
   - **Sin vigilante al que señalar** (no vive, es huérfano, es de otra máquina o no se puede confirmar quién es): no
     se manda nada y se limpia como una huérfana pero con `stopped` (`finish_entry`), con este `error`: «Parada con
     «stop» (<motivo>): se ha borrado su VM y se ha cerrado la ejecución sin recoger la conversación. Último estado
     conocido: X.».
3. **Sin el cerrojo** (el vigilante lo necesita para quitar su entrada), con el SIGTERM mandado: se sondea cada
   `POLL_S` (0,5 s) hasta `WAIT_S` (120 s) a que aparezca `result.json`.
   - **Aparece**: el vigilante lo ha hecho todo. Se espera hasta `SETTLE_S` (5 s) a que deje `status.json` final y
     quite su entrada (si murió dejándola, se limpia con `finish_entry`, que no pisa el `result.json`) y se dice el
     estado que quedó.
   - **El vigilante muere sin escribirlo**: se limpia como huérfana con `stopped`.
   - **A los 120 s sigue vivo y sin `result.json`**: no se mata. Se le manda un **segundo SIGTERM**, que en el
     vigilante significa «salta la recogida y borra la VM ya» (la segunda señal de [`Execution`](execution.md#ctrlc-y-las-señales)), y se espera
     `NUDGE_S` (15 s) más. Si sigue sin responder, se borra la VM, se limpia como huérfana con `stopped` y **se quita
     su entrada aunque el vigilante siga vivo**, con el aviso de que sigue vivo ([ADR-11](../ADR.md#adr-11--stop-manda-un-segundo-sigterm-y-si-el-vigilante-no-responde-cierra-la-ejecución-sin-matarlo)).
     Su `error` dice que el vigilante no respondió al SIGTERM en 135 s.

Los tiempos son parámetros de `stop_run` para que los tests no esperen minutos.

**Código de salida**: `0` si la ejecución quedó parada o ya había acabado (cualquiera que fuera su estado; si el
estado que quedó no es `stopped` porque ya iba a acabar, lo dice); `1` si no se pudo señalar al vigilante
(`PermissionError`: es de otro usuario) o se dejó de esperar con Ctrl+C (la parada sigue su curso: se mira con
`status`); `2` si `<dir>` no es una ejecución; `5` si se cerró la ejecución pero no se pudo borrar su VM (su entrada
queda en el registro y se reintentará).

El `result.json` de una ejecución cerrada sin vigilante tiene los mismos campos a `null` que el de una huérfana,
pero con `stopped` y exit 4 ([contrato](../contrato.md#resultjson-de-una-ejecución-huérfana)).

## `list`

`/agent-sandbox/lib/agent_sandbox/listing.py`. Siempre sale con 0: la tabla ya se ha enseñado y los avisos son
informativos.

1. `registry.live_entries()`: bajo el cerrojo limpia las huérfanas y devuelve las vivas.
2. **La tabla** (stdout) con cada ejecución en marcha, con la ruta completa de cada carpeta cambiando la personal por
   `~`:

   ```
   CARPETA                 PROYECTO      AGENTE  ESTADO                           EMPEZÓ
   ~/res/r1                ~/proy        claude  running                          2026-12-12 15:40:36 (hace 3 min 07 s)
   ~/res/r2                ~/proy-wt     claude  waiting_answer ← espera respuesta 2026-12-12 15:52:10 (hace 12 s)
   ```

   El estado sale del `status.json` de cada una (`desconocido` si no se puede leer: la fila sale igual) y la hora
   se enseña en local. Las que esperan respuesta llevan `← espera respuesta` y, debajo, el bloque «Esperan una
   respuesta:» con la pregunta recortada a 100 caracteres y la orden `agent-sandbox.sh answer <dir>`. Sin
   ejecuciones: «No hay ejecuciones en marcha.».
3. **Los avisos** (stderr):
   - **A reintentar**: entradas huérfanas que se han quedado en el registro porque no se pudo borrar su VM. No cuentan
     como en marcha; se reintentan en la próxima orden que limpie.
   - **Restos**: sandboxes `agent-sandbox-*` de `sbx ls --json` que no están en ninguna entrada del registro
     (`load_entries`, no `live_entries`: así la VM de una entrada «a reintentar» no sale como resto). Un sandbox sin ese
     prefijo (los `claude-*` de la persona) nunca es un resto. El aviso dice que
     `setup` los borra: con terminal, pregunta y los borra ([setup](setup.md#los-siete-pasos), paso 6, que usa la misma
     comprobación, `find_leftovers`; `setup --check` le pasa `purge=False` para no tocar el registro). `list` nunca borra
     nada.
   - Si `sbx ls` falla (sbx no instalado, daemon parado), avisa de que no se han podido comprobar los restos y sale
     igual con 0.

**Sin falsos restos de un `run` que arranca o acaba.** `Execution` apunta el nombre de su VM en la entrada **antes**
de `sbx create`, así que un sandbox que existe ya está en el registro. Quedan dos carreras: un `run` que apunta su
VM entre la lectura de `sbx ls` y la del registro, y uno que acaba (borra su VM y quita su entrada) entre las dos.
Por eso `list` lee `sbx ls` **antes** que el registro (una VM que `ls` ve ya estaba apuntada cuando se lee el
registro) y, para los candidatos a resto, vuelve a leer `sbx ls` (una ejecución que acabó entre las dos lecturas ya
habrá borrado su VM).
