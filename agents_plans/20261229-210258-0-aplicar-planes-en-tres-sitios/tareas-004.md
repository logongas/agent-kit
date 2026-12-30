---
description: Fase 4 - agent-sandbox deja de guardar la conversación, el parche y los datos en bruto, conserva el gasto con --terminal y con OpenCode, y para limpio al cerrar la ventana.
---

# Fase 4 · Limpiar agent-sandbox

Al acabar, agent-sandbox hace lo mismo que antes con menos código: guarda el estado,
las preguntas, el mensaje final y el gasto, y nada de la conversación.

El código está en `agent-sandbox/lib/agent_sandbox/` y los tests, en
`agent-sandbox/tests/`. En todas las tareas, los tests que solo prueban lo que se
elimina se borran y los demás se adaptan sin quitarles comprobaciones. No cambian los
códigos de salida ni el `result.json` de `exec`: `git-manager/tests/e2e.sh` lee su
`command_exit_code`.

- [✅] Sacar el gasto de una recogida temporal
  Con `run --terminal` y con OpenCode, el gasto, los turnos y el mensaje final salen
  de los ficheros que `collect.py` y `opencode_native.py` dejan en `native/`.
  - Recogerlos en una carpeta temporal, fuera de la de resultados, que se borra
    siempre, también si la lectura falla.
  - Sacar de `transcript.py` a un módulo propio lo que necesita
    `claude_metrics.py`: encontrar las sesiones y las de sus subagentes, el id de la
    sesión y el último mensaje del asistente. La lectura del gasto no puede depender
    de escribir el transcript.
  - Con Claude y `run` normal no se recoge nada: el gasto ya viene en el evento
    `result`. Comprobar de dónde sale entonces `session_id`.
  - Conservar el error de cuota agotada de OpenCode que se saca de la recogida.
  Se sabe que está hecho cuando pasan los tests de `test_result.py`,
  `test_opencode_result.py` y `test_terminal_runner.py` que comprueban el gasto.
- [✅] Quitar la conversación y los datos en bruto
  Dejar de escribir `transcript.jsonl` y `native/`:
  - Borrar `transcript.py` y los registros que escriben `runner.py`,
    `opencode_runner.py` y `terminal_runner.py` (`claude-stream.jsonl`,
    `claude-stderr.log`, `opencode-events.jsonl`, `opencode-server.log`) y
    `asking.py` (el error del `--answerer`). Se queda la cola de stderr que se usa
    para el mensaje de error, **con el filtrado de la contraseña de OpenCode**.
  - Quitar de `result.json` `tool_calls`, `subagents` y `agent_subagents`, y de
    `asking.py`, los eventos que solo iban al transcript. Los contadores de
    preguntas y `waiting_ms` se quedan.
  - Quitar sus constantes de `output.py` y sus fases de `execution.py`.
  - Tests: borrar `test_transcript.py` y los del transcript en
    `test_opencode_result.py`; adaptar `test_runner.py`, `test_signals.py`,
    `test_asking.py`, `test_opencode*.py`, `test_registry.py`, `test_reporting.py` y
    `test_stopping.py`.
- [✅] Quitar el parche de los cambios
  Dejar de escribir `changes.patch` y quitar `files_changed` de `result.json` y de lo
  que enseña `status` (`reporting.py`).
  - `snapshot.py` no se borra sin más: `git_info`, `git_commits`, `git_env`,
    `state_dir` y `remove_tree` los usan `exec_cmd.py`, `execution.py`, `prepare.py`,
    `registry.py` y `vm.py`. Moverlos a módulos con un nombre que diga lo que hacen y
    borrar la foto.
  - `registry.py` limpia las fotos de ejecuciones huérfanas: quitarlo, dejando que
    una carpeta de fotos de una versión anterior no estorbe.
  - Tests: borrar los de la foto en `test_snapshot.py` y `test_artifacts.py`,
    conservando los de las funciones que se mueven, los de `--git rw` y los de
    `--terminal`. `test_asking.py` importa la clase base de `test_artifacts.py`.
  - En `tests/it/`, quitar lo que lee `native/`, el transcript o el parche. Las
    comprobaciones del gasto pasan a mirar `result.json`.
  Al acabar, `run --terminal` enseña al salir solo el estado y el gasto.
- [✅] Parar limpio al cerrar la ventana
  En `execution.py` se capturan SIGINT y SIGTERM. Al cerrar la ventana llega SIGHUP,
  que mata el proceso: la VM sigue viva y no hay `result.json`.
  Tratar SIGHUP como la primera señal de SIGINT: parar al agente, borrar la VM y
  escribir `result.json` con `stopped` y el gasto que se sepa. Desde ese momento, la
  terminal puede no existir: ninguna escritura en ella puede cortar la limpieza
  (`write_terminal` de `runner.py` ya lo tolera; los `print` de `execution.py`, no).
  En `run --terminal` tiene que hacer lo mismo. Donde no exista `signal.SIGHUP`, no
  se captura.
  Tests en `test_signals.py`: SIGHUP durante la creación de la VM, con el agente
  trabajando y con la terminal ya cerrada.
- [✅] Comprobar que la fase funciona
  `just build`, `just test-offline-fast` y `just test-offline-slow` salen con 0.
  `grep -rn "transcript\|changes.patch\|files_changed\|native/" agent-sandbox/`
  no da restos de código muerto.
  Si `agent-sandbox.sh setup --check` sale con 0, lanzar también
  `just test-offline-long-running` (unos 13 minutos; gasta céntimos, autorizado por el
  usuario). Si no sale con 0, la tarea falla y se dice qué falta en la máquina.
- [✅] Actualizar la wiki de agent-sandbox
  Con el skill `k-wiki`, en `agents_wiki/agent-sandbox/`:
  - `contrato.md`: los ficheros y campos que quedan.
  - `comportamiento.md`: quitar la foto y la recogida.
  - `implementacion/`: borrar `foto.md` y `transcript.md`, y revisar `TEMA.md`,
    `execution.md`, `terminal.md`, `claude.md`, `opencode.md`,
    `opencode-resultado.md`, `preguntas.md`, `contestar.md`, `registro.md`,
    `gestion.md` y `pruebas.md`.
  - `ADR.md`: uno nuevo, «Solo se guarda el gasto y lo que hace falta para
    funcionar» (se acepta no poder ver qué hizo el agente si falla); el ADR-06 pasa a
    decir que cerrar la ventana para la ejecución; el ADR-07, la foto, deja de valer;
    y revisar lo que dicen de la carpeta de resultados el 01, 09, 10, 17, 18, 20, 21
    y 25.
  Actualizar también las descripciones de `agents_wiki/index.md`,
  `docs/AGENT-SANDBOX.md` (en especial «Qué protege», que remite a `changes.patch`:
  ahora es `git diff`), `agent-sandbox/README.md` y `agent-sandbox/tests/README.md`.
