"""El vigilante de una ejecución de Claude: lanza el agente en la VM, lee su salida y lo vigila.

Uso (lo que hace `execution.Execution`, con la VM ya creada):

    st = status.Status(ctx, sandbox=v.name)
    runner = Runner(ctx, v, st, started_monotonic=t0, host_limit_s=ctx.timeout_s + 60)
    outcome = runner.run()      # espera a que acabe; nunca borra la VM (eso lo hace el `with Vm`)

`run()` lanza `sbx exec -i` con `claude.build_argv(...)`, manda el prompt por stdin y vigila en un
bucle de ~0,2 s. Un hilo lee stdout y otro stderr y los pasan por una cola, así el bucle nunca se
queda bloqueado en una lectura y puede mirar el límite del host, una parada pedida desde fuera
(`request_stop`, que vale desde un manejador de señales u otro hilo) y, en la fase 3, las preguntas
con espera (`asking.Asker`, que el runner llama en cada vuelta).

Por cada línea de stdout:
- se guarda tal cual en `native/claude-stream.jsonl` (también las que no son JSON);
- se convierte en líneas de progreso (`HH:MM:SS [origen] resumen`) que van a la terminal y a
  `progress.log`;
- si es un `control_request`, se contesta (`handle_control_request`): `AskUserQuestion` se pasa al
  `Asker` (`self.asker`), que escribe la pregunta en `questions/` y contesta a Claude más tarde, cuando
  llega la respuesta (el bucle no se bloquea esperando); lo demás se permite;
- si es el `result`, se guarda y se cierra stdin: Claude acaba y se espera al proceso.

`run()` devuelve un `RunOutcome` con lo que necesitan `result.py` (estados y `result.json`) y
`execution.py` (recoger, Ctrl+C): el `result` capturado, el código de salida del proceso del agente y por qué se
dejó de vigilar. Un fallo de sbx (no poder lanzarlo) es una `SbxError` que sale de `run()`, con el
proceso ya limpiado; la VM la borra quien la abrió.
"""

import math
import os
import queue
import signal
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from typing import Optional

from . import asking, claude, human, output as out, questions, sbx, status as status_mod

# `terminal=STDOUT`: el stdout de ese momento (no el de cuando se importó el módulo).
STDOUT = object()
# `terminal_input=AUTO_INPUT`: leer de `sys.stdin` si es una terminal (ver `human.default_reader`).
AUTO_INPUT = object()

# Por qué `run()` dejó de vigilar (`RunOutcome.stop`).
FINISHED = "finished"  # el proceso del agente acabó solo (con `result` o sin él)
STOPPED = "stopped"  # alguien llamó a `request_stop` (Ctrl+C, SIGTERM de `stop`)
HOST_TIMEOUT = "host_timeout"  # se pasó el límite del host (`host_limit_s`)

# Cuánto se espera a que el proceso acabe tras el `result` (o tras cerrar su salida) antes de matarlo.
EXIT_GRACE_S = 60
# Cuánto tarda el bucle en mirar paradas y límites si no llega nada.
POLL_S = 0.2
# Las últimas líneas de stderr que se guardan para los mensajes de error.
STDERR_TAIL_LINES = 50


@dataclass
class RunOutcome:
    """Cómo ha acabado la vigilancia de un agente. Lo traduce a `result.json` la tarea siguiente.

    - `stop`: `FINISHED`, `STOPPED` o `HOST_TIMEOUT`.
    - `stop_detail`: el texto que se dio a `request_stop` (p. ej. `SIGINT`), si fue `STOPPED`.
    - `result`: el objeto del último evento `type: "result"` (sin tocar), o `None` si no llegó.
    - `exit_code`: el código de `sbx exec` (el del proceso del agente dentro de la VM: 124 si lo
      cortó `timeout`, 125 si sbx no pudo lanzarlo, 137 si lo mataron...). `None` si lo mató el
      runner (`killed`) o no se pudo saber.
    - `killed`: el runner tuvo que matar el proceso (parada, límite del host o no acababa).
    - `init`: el evento `system/init` (versión de Claude, modelo, `session_id`...), si llegó.
    - `events`, `lines`: cuántos eventos JSON y cuántas líneas de stdout se leyeron.
    - `stderr_tail`: las últimas líneas de stderr del proceso.
    - `elapsed_s`: segundos de reloj desde `started_monotonic`.

    Solo con OpenCode (`opencode_runner.OpenCodeRunner`; con Claude, `None`): `opencode` es lo que dejó la sesión
    (`{"outcome": "succeeded"|"failed"|"interrupted", "error": {...}|None, "session": {...}}`, con la sesión tal como
    la dio `GET /api/session/<id>` al acabar), `agent_session_id` su id y `agent_version_found` la versión de
    `GET /api/info`. `exit_code` es el del servidor (`opencode serve`), no el de la sesión.
    """

    stop: str = FINISHED
    stop_detail: Optional[str] = None
    result: Optional[dict] = None
    exit_code: Optional[int] = None
    killed: bool = False
    init: Optional[dict] = None
    events: int = 0
    lines: int = 0
    stderr_tail: list = field(default_factory=list)
    elapsed_s: float = 0.0
    opencode: Optional[dict] = None
    agent_session_id: Optional[str] = None
    agent_version_found: Optional[str] = None

    @property
    def session_id(self):
        if self.agent_session_id:
            return self.agent_session_id
        for evento in (self.result, self.init):
            if evento and evento.get("session_id"):
                return evento["session_id"]
        return None

    @property
    def agent_version(self):
        return self.agent_version_found or (self.init or {}).get("claude_code_version")


def remaining_timeout(timeout_s, started_monotonic, now=None):
    """Lo que queda de `--timeout` (entero, al menos 1) o `None` si no hay límite."""
    if not timeout_s:
        return None
    gastado = (time.monotonic() if now is None else now) - started_monotonic
    return max(1, int(math.ceil(timeout_s - gastado)))


class Runner:
    """El vigilante de una ejecución de Claude (ver el docstring del módulo).

    - `ctx`: el `RunContext`; `vm`: la `Vm` ya creada (de ella salen `name` y el proyecto);
      `status`: el `status.Status` de la ejecución (`running` se escribe al arrancar).
    - `started_monotonic`: `time.monotonic()` del inicio de la ejecución (antes de crear la VM): de ahí
      cuenta `--timeout`. Por defecto, ahora.
    - `host_limit_s`: segundos de reloj desde `started_monotonic` tras los que se deja de esperar y se
      mata al agente (`HOST_TIMEOUT`); `None`, sin límite. Lo pone quien lanza (`--timeout` + 60 s).
    - `terminal`: dónde se enseña el progreso (por defecto el stdout de ese momento; `None`, en ningún sitio).
    - `terminal_input`: quien lee la respuesta de la persona (`read_line(cancel)`, ver `human.py`); por defecto
      `sys.stdin` si es una terminal, y `None` (nadie lee) si no. Solo se usa si el agente pregunta.
    - `answerer_timeout_s`, `question_poll_s`: el límite de la orden de `--answerer` y cada cuánto se miran las
      respuestas escritas (`asking.py`); para los tests.
    - `on_tick`: función sin argumentos que se llama en cada vuelta del bucle (después de atender las preguntas).
    """

    def __init__(
        self, ctx, vm, status, *, started_monotonic=None, host_limit_s=None, terminal=STDOUT,
        on_tick=None, exit_grace_s=EXIT_GRACE_S, poll_s=POLL_S, terminal_input=AUTO_INPUT,
        answerer_timeout_s=asking.ANSWERER_TIMEOUT_S, question_poll_s=asking.POLL_S,
    ):
        self.ctx = ctx
        self.vm = vm
        self.status = status
        self.started_monotonic = time.monotonic() if started_monotonic is None else started_monotonic
        self.host_limit_s = host_limit_s
        self.terminal = sys.stdout if terminal is STDOUT else terminal
        self.on_tick = on_tick
        self.exit_grace_s = exit_grace_s
        self.poll_s = poll_s

        self.formatter = claude.ProgressFormatter()
        self.proc = None
        self.result = None
        self.init = None
        self.events = 0
        self.lines = 0
        self.stderr_tail = []

        self._queue = queue.Queue()
        self._stop = threading.Event()
        self._stop_detail = None
        self._stdin_lock = threading.Lock()
        self._stdin_closed = False
        self._result_at = None
        self._killed = False
        self._stuck = False
        self._progress_log = None
        self._stream_log = None
        self._stderr_log = None
        self._write_lock = threading.Lock()  # lo que sale por la terminal (progreso y preguntas) no se mezcla

        reader = human.default_reader() if terminal_input is AUTO_INPUT else terminal_input
        self.asker = asking.Asker(self, reader=reader, answerer_timeout_s=answerer_timeout_s, poll_s=question_poll_s)

    # --- lo que se puede llamar desde fuera -------------------------------------------------

    def request_stop(self, detail="stop"):
        """Pide dejar de vigilar y matar al agente. Vale desde un manejador de señales o desde otro hilo.

        `run()` sale en cuanto el bucle lo ve (~0,2 s) con `stop=STOPPED` y este `detail`. La primera
        petición es la que vale.
        """
        if not self._stop.is_set():
            self._stop_detail = detail
            self._stop.set()

    @property
    def stop_requested(self):
        """Alguien ha llamado a `request_stop`."""
        return self._stop.is_set()

    def set_state(self, state, *, pending_question=None):
        """Cambia el estado de la ejecución en `status.json` (`running`, `waiting_answer`...)."""
        return self.status.update(state, pending_question=pending_question)

    def say(self, source, text):
        """Escribe una línea de progreso `HH:MM:SS [source] text` en la terminal y en `progress.log`."""
        linea = "%s [%s] %s" % (time.strftime("%H:%M:%S"), source, text)
        if self._progress_log is not None:
            self._progress_log.write_line(linea)
        self.write_terminal(linea + "\n")

    def write_terminal(self, text):
        """Escribe `text` tal cual en la terminal (sin añadir salto de línea). Seguro entre hilos: lo usan el
        progreso y las preguntas que se enseñan a la persona."""
        with self._write_lock:
            if self.terminal is None:
                return
            try:
                self.terminal.write(text)
                self.terminal.flush()
            except (OSError, ValueError):  # terminal cerrada: el progreso sigue en progress.log
                self.terminal = None

    def send(self, line):
        """Escribe una línea en stdin del agente. `False` si ya estaba cerrado o el proceso ha muerto."""
        with self._stdin_lock:
            if self._stdin_closed or self.proc is None or self.proc.stdin is None:
                return False
            try:
                self.proc.stdin.write(line)
                self.proc.stdin.flush()
                return True
            except (BrokenPipeError, OSError, ValueError):
                self._stdin_closed = True
                return False

    def send_control_response(self, request_id, response):
        """Contesta un `control_request` con `{"behavior": "allow"|"deny", ...}` (ver `claude.allow/deny`)."""
        return self.send(claude.control_response(request_id, response))

    def shutdown(self):
        """Deja de usar al agente del todo: Execution lo llama **después de recoger la conversación** y antes de borrar
        la VM, pase lo que pase. Con Claude no hay nada que hacer (`run()` ya lo dejó todo parado); con OpenCode es
        cuando se para el servidor, que tiene que seguir vivo mientras se recoge. No lanza; se puede llamar varias veces."""

    def close_stdin(self):
        """Cierra stdin del agente (Claude acaba la sesión). Se puede llamar más de una vez."""
        with self._stdin_lock:
            if self._stdin_closed or self.proc is None or self.proc.stdin is None:
                self._stdin_closed = True
                return
            self._stdin_closed = True
            try:
                self.proc.stdin.close()
            except (BrokenPipeError, OSError, ValueError):
                pass

    # --- lo que el `Asker` necesita de cada agente (OpenCode lo redefine) ---------------------------

    def question_origin(self, tool_use_id):
        """`(origen del progreso, id del subagente o None)` de quien hizo la pregunta de la herramienta `tool_use_id`."""
        return self.formatter.tool_source(tool_use_id), self.formatter.tool_agent_id(tool_use_id)

    def deliver_answer(self, request_id, tool_input, answer):
        """Le da la respuesta (ya publicada, ver `questions.py`) al agente que la esperaba: `allow` con las respuestas, o
        `deny` con el mensaje de «decide tú» si es `wait_expired`."""
        self.send_control_response(request_id, questions.claude_response(tool_input, answer))

    def reject_question(self, request_id):
        """Le dice al agente que decida él, porque su pregunta no se puede atender."""
        self.send_control_response(request_id, claude.deny(claude.WAIT_EXPIRED_MESSAGE))

    # --- los control_request (se puede redefinir) -------------------------------------------

    def handle_control_request(self, event):
        """Contesta un `control_request`: `AskUserQuestion` va al `Asker` (que contesta cuando llega la
        respuesta, con `send_control_response`) y cualquier otra herramienta se permite con su entrada.
        Con `--no-ask`, `AskUserQuestion` se rechaza al momento, sin pasar por el `Asker`."""
        pedido = claude.can_use_tool(event)
        request_id = event.get("request_id")
        if pedido is None:
            self.send(claude.control_error(request_id, "agent-sandbox no atiende este tipo de petición"))
            return
        request_id, nombre, entrada, tool_use_id = pedido
        if nombre == claude.TOOL_ASK and self.ctx.no_ask:
            # Denied here rather than with --disallowedTools: the agent reads the same text as an expired question.
            self.say(self.question_origin(tool_use_id)[0], "! Pregunta rechazada (--no-ask): decide el agente.")
            self.reject_question(request_id)
        elif nombre == claude.TOOL_ASK:
            self.asker.ask(request_id, entrada, tool_use_id)
        else:
            self.send_control_response(request_id, claude.allow(entrada))

    # --- el bucle -----------------------------------------------------------------------------

    def run(self):
        """Lanza el agente, lo vigila hasta que acaba (o se pide parar o se pasa el límite) y devuelve el `RunOutcome`.

        No borra la VM. Mata siempre el proceso y cierra los ficheros antes de volver, también si
        falla algo o llega un Ctrl+C (`KeyboardInterrupt` sale tal cual, ya limpio).
        """
        native = os.path.join(self.ctx.output, out.NATIVE_DIR)
        os.makedirs(native, exist_ok=True)
        self._progress_log = out.AppendLog(self.ctx.path(out.PROGRESS))
        self._stream_log = out.AppendLog(os.path.join(native, out.CLAUDE_STREAM))
        self._stderr_log = out.AppendLog(os.path.join(native, out.CLAUDE_STDERR))
        threads = []
        stop = FINISHED
        try:
            argv = claude.build_argv(
                self.ctx.model, remaining_timeout(self.ctx.timeout_s, self.started_monotonic), self.ctx.json_schema)
            self.proc = sbx.exec(self.vm.name, argv, workdir=self.ctx.project, interactive=True)
            self.set_state(status_mod.RUNNING)
            threads = [
                threading.Thread(target=self._read_stdout, args=(self.proc,), daemon=True),
                threading.Thread(target=self._read_stderr, args=(self.proc,), daemon=True),
            ]
            for hilo in threads:
                hilo.start()
            self.send(claude.user_message(self.ctx.prompt_text))
            stop = self._watch()
            exit_code = self._finish(stop)
        finally:
            self.asker.close()
            self._kill()
            for hilo in threads:
                hilo.join(timeout=5)
            self._close_pipes()
            for log in (self._progress_log, self._stream_log, self._stderr_log):
                log.close()
        # Lo que quede en la cola tras matarlo (p. ej. el `result` de justo antes) ya se ha tratado en `_finish`.
        return RunOutcome(
            stop=stop,
            stop_detail=self._stop_detail if stop == STOPPED else None,
            result=self.result,
            exit_code=exit_code,
            killed=self._killed,
            init=self.init,
            events=self.events,
            lines=self.lines,
            stderr_tail=list(self.stderr_tail),
            elapsed_s=time.monotonic() - self.started_monotonic,
        )

    def _watch(self):
        """El bucle: procesa lo que llega y mira paradas y límites. Devuelve por qué ha acabado."""
        deadline = None
        if self.host_limit_s is not None:
            deadline = self.started_monotonic + self.host_limit_s
        while True:
            if self._stop.is_set():
                return STOPPED
            if deadline is not None and time.monotonic() >= deadline:
                return HOST_TIMEOUT
            if self._result_at is not None and time.monotonic() - self._result_at > self.exit_grace_s:
                self._stuck = True  # tras el `result` no acaba: `_finish` lo mata
                return FINISHED
            self.asker.tick()
            if self.on_tick is not None:
                self.on_tick()
            try:
                item = self._queue.get(timeout=self.poll_s)
            except queue.Empty:
                continue
            if item is None:  # fin de stdout: el proceso ha acabado (o va a hacerlo)
                return FINISHED
            self._handle_line(item)

    def _finish(self, stop):
        """Tras el bucle: recoge lo pendiente y deja al proceso parado. Devuelve su código de salida o `None`."""
        self.asker.close()  # ya no se espera ninguna respuesta (ni se atienden más preguntas)
        if stop != FINISHED or self._stuck:
            self._kill()
        self._drain_queue()
        if stop == FINISHED and not self._stuck:
            try:
                self.proc.wait(timeout=self.exit_grace_s)
            except subprocess.TimeoutExpired:
                self._kill()
        return None if self._killed else self.proc.returncode

    def _drain_queue(self):
        """Trata lo que quedaba en la cola (el lector acaba al cerrarse stdout; se le espera un poco)."""
        while True:
            try:
                item = self._queue.get(timeout=0.5 if self._killed else 0.05)
            except queue.Empty:
                return
            if item is not None:
                self._handle_line(item)

    # --- una línea de stdout -------------------------------------------------------------------

    def _handle_line(self, line):
        self.lines += 1
        self._stream_log.write_line(line.rstrip("\r\n"))
        event = claude.parse_line(line)
        if event is None:
            return
        self.events += 1
        try:
            self._handle_event(event)
        except Exception as e:  # un evento raro no puede romper la ejecución del agente
            self.say("main", "(no se ha podido interpretar un evento: %s)" % claude.one_line(e, 100))

    def _handle_event(self, event):
        tipo = event.get("type")
        if tipo == "system" and event.get("subtype") == "init":
            self.init = event
        for origen, texto in self.formatter.lines(event):
            self.say(origen, texto)
        if claude.is_control_request(event):
            self.handle_control_request(event)
        elif tipo == "result":
            self.result = event
            if self._result_at is None:
                self._result_at = time.monotonic()
            self.close_stdin()

    # --- los lectores --------------------------------------------------------------------------

    def _read_stdout(self, proc):
        try:
            for line in iter(proc.stdout.readline, ""):
                self._queue.put(line)
        except (OSError, ValueError):
            pass
        finally:
            self._queue.put(None)

    def _read_stderr(self, proc):
        try:
            for line in iter(proc.stderr.readline, ""):
                linea = line.rstrip("\r\n")
                self._stderr_log.write_line(linea)
                self.stderr_tail.append(linea)
                del self.stderr_tail[:-STDERR_TAIL_LINES]
        except (OSError, ValueError):
            pass

    # --- limpiar ---------------------------------------------------------------------------------

    def _kill(self):
        """Mata `sbx exec` y su grupo (SIGTERM y, a los 5 s, SIGKILL). Idempotente. Dentro de la VM no
        mata nada (eso es `timeout` y borrar la VM)."""
        proc = self.proc
        if proc is None or proc.poll() is not None:
            return
        self._killed = True
        self.close_stdin()
        for senal, espera in ((signal.SIGTERM, 5), (signal.SIGKILL, 5)):
            try:
                os.killpg(proc.pid, senal)
            except (ProcessLookupError, PermissionError):
                pass
            try:
                proc.wait(timeout=espera)
                return
            except subprocess.TimeoutExpired:
                continue

    def _close_pipes(self):
        proc = self.proc
        if proc is None:
            return
        self.close_stdin()
        for tubo in (proc.stdin, proc.stdout, proc.stderr):
            try:
                if tubo is not None:
                    tubo.close()
            except (OSError, ValueError):
                pass
