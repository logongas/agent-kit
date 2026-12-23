"""El vigilante de una ejecución de OpenCode: lanza su servidor en la VM, le habla por su API y lo vigila.

Es el `Runner` de Claude (`runner.py`) con otro agente: mismas paradas (`request_stop`), mismo límite del host, misma
terminal y `progress.log`, mismo `RunOutcome`. Lo que cambia es cómo se habla con el agente (ver `opencode.py`):

1. **El servidor**: `sbx exec` largo con `opencode serve` en primer plano (`opencode.build_serve_argv`, con una contraseña
   que se genera aquí). Su salida va a `native/opencode-server.log` sin la contraseña. Se espera a que `GET /api/info`
   responda 200 (`start_timeout_s`; un fallo es `OpenCodeError`, `infra_error`).
2. **Los eventos**: otro `sbx exec` largo con `curl -N` a `/api/event`, que se reconecta si se corta. Cada evento va a
   `native/opencode-events.jsonl` y da las líneas de progreso (`opencode.ProgressFormatter`). Se conecta **antes** de crear
   la sesión, para no perder los primeros.
3. **La sesión**: `POST /api/session` (modelo partido, permisos `allow`, carpeta del proyecto) y `POST .../prompt`.
4. **El fin**: un hilo mira cada `api_poll_s` `GET /api/session/<id>`. La sesión principal está acabada cuando tiene
   `outcome` y está inactiva; entonces se mira `GET /api/session/active` (vacío: los subagentes también han acabado) y
   `GET /api/form` (sin forms pendientes), y se tiene que cumplir **dos veces con `confirm_s` de margen** (hay un hueco de
   milisegundos entre que acaba un subagente y el padre rearranca). Después se espera a `session.renamed` (el título, que
   llega unos 2 s tarde y suma tokens y coste) o `settle_s`, y se lee la sesión por última vez.
5. **Parar** (`request_stop`, límite del host): `POST .../interrupt`, esperar un poco a que quede inactiva y volver con
   `STOPPED` o `HOST_TIMEOUT`.

**El servidor sigue vivo al volver `run()`**: `Execution` recoge la conversación por su API (export, mensajes...) y luego
llama a `shutdown()`, que lo para. Por eso `run()` no mata el `sbx exec` del servidor (salvo si algo falla). `self.api`,
`self.session_id` y `self.version` quedan para quien recoge.

**Las preguntas** (el `asking.Asker` de la fase 3, igual que con Claude: `questions/`, `--answerer`, terminal, `--wait`...):

- Un *form* con `metadata.kind == "question"` llega por el evento `form.created` y, por si se pierde, por un sondeo de
  `GET /api/form` cada `form_poll_s` (otro hilo). `_on_form` lo traduce (`opencode.parse_form`), no repite los ya atendidos
  (clave: el `id` del form) y se lo da al `Asker` (`asker.ask`), con el `opencode.FormRef` como `request_id`.
- Las tres cosas que el `Asker` pide a cada agente se redefinen aquí: `question_origin` (la sesión del form: `main` o
  `subagent:<sessionID>` si es una hija), `deliver_answer` (`POST .../form/<id>/reply` con `{"answer": {"q0": ...}}`, en un
  hilo: una petición son ~0,5 s y el bucle no se bloquea) y `reject_question`.
- La respuesta se adapta al `type` de cada campo (`opencode.form_answer`): un string, o un array en los multiselect. Con
  `wait_expired` va el texto de «decide tú» como respuesta libre de cada campo, **sin cancelar el form** (cancelar termina el
  turno entero). Un 409 (ya contestado) es un éxito silencioso. Si la respuesta falla, se reintenta y, como último recurso,
  se prueba con el texto de «decide tú»; si tampoco, `questions_supported: false` y se cancela el form (`DELETE`): termina el
  turno, pero es mejor que dejar la ejecución esperando para siempre.
- Con `--no-ask`, el form no llega al `Asker`: queda anotado como pregunta que no se pudo hacer (`_unsupported_reply`) y
  se contesta con el texto de «decide tú».
- Si la API de forms no existe (404/405/501 en `GET /api/form`, que se prueba antes de crear la sesión), `questions_supported`
  es `false` y decide el agente: lo que habría preguntado (la llamada a su herramienta `question`) y lo que dijo después
  quedan como evento `question_not_supported` en `asker.events`.

**La recogida** (el export, los mensajes y las sesiones hijas, para `native/` y `transcript.jsonl`) no es de este módulo: la hace
`Execution.collect` con `self.api`, `self.session_id` y `self.formatter.children()` (ver `opencode_native.collect_native`).
"""

import json
import os
import queue
import re
import secrets
import signal
import subprocess
import threading
import time

from . import claude, opencode, output as out, sbx, status as status_mod
from . import runner as runner_mod
from .runner import FINISHED, HOST_TIMEOUT, STOPPED, RunOutcome

# Colchón del `timeout` del servidor dentro de la VM sobre `--timeout` (el límite de verdad lo vigila el host: al
# vencer se hace `interrupt` y se recoge; este solo evita un servidor eterno si el host muere).
SERVER_MARGIN_S = 900
# Cuánto se espera a que el servidor responda.
START_TIMEOUT_S = 60
HEALTH_RETRY_S = 0.3
# Cuánto se espera a que conecte el flujo de eventos antes de crear la sesión.
SSE_READY_S = 5
# Cada cuánto mira el hilo del fin; cuánto margen entre las dos comprobaciones del fin; cuánto se espera al título.
API_POLL_S = 0.5
CONFIRM_S = 2.0
SETTLE_S = 3.0
# Cuánto se espera a que una sesión interrumpida quede inactiva.
INTERRUPT_WAIT_S = 5.0
# Fallos seguidos de la API (con la sesión en marcha) que se aguantan antes de rendirse.
API_FAILURES_MAX = 5

# Cada cuánto se sondea `GET /api/form` por si se perdió un `form.created`.
FORM_POLL_S = 1.5
# Cuántas veces se intenta contestar un form (con `reply_retry_s` entre medias) antes de probar con «decide tú».
REPLY_ATTEMPTS = 3
REPLY_RETRY_S = 1.0

_SERVER_PASSWORD = re.compile(r"(server password\s+)\S+", re.IGNORECASE)


def _kill_group(proc):
    """Mata un `sbx exec` y su grupo (SIGTERM y, a los 5 s, SIGKILL). No lanza."""
    if proc is None or proc.poll() is not None:
        return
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


def copy_server_log(proc, api, log, tail):
    """La salida del servidor (`proc`), línea a línea, a `log` (`native/opencode-server.log`) sin la contraseña, y las
    últimas líneas a la lista `tail`, para citarlas en los errores. Acaba cuando se cierra la tubería."""
    try:
        for linea in iter(proc.stdout.readline, ""):
            linea = _SERVER_PASSWORD.sub(r"\1***", api.scrub(linea.rstrip("\r\n")))
            log.write_line(linea)
            tail.append(linea)
            del tail[:-runner_mod.STDERR_TAIL_LINES]
    except (OSError, ValueError):
        pass


def wait_server(api, expired, pause, start_timeout_s, tail):
    """Espera a que `GET /api/info` responda 200. `expired()` da por qué hay que dejar de esperar (o `None`) y `pause(s)`
    es la espera entre intentos. Devuelve `(motivo, versión)`: con `motivo`, el servidor no llegó a responder."""
    limite = time.monotonic() + start_timeout_s
    while True:
        motivo = expired()
        if motivo is not None:
            return motivo, None
        try:
            resp = api.info(timeout_s=10)
        except opencode.ConnectionRefused:
            resp = None
        if resp is not None and resp.status == 200:
            datos = resp.data if isinstance(resp.data, dict) else {}
            return None, datos.get("version") if isinstance(datos.get("version"), str) else None
        if resp is not None and resp.status == 401:
            raise opencode.OpenCodeError("El servidor de OpenCode no acepta la contraseña de agent-sandbox.")
        if time.monotonic() >= limite:
            cola = [l for l in tail if l.strip()]
            nota = " Salida del servidor: %s" % claude.one_line(" | ".join(cola[-3:]), 200) if cola else ""
            raise opencode.OpenCodeError("El servidor de OpenCode no ha respondido en %s s.%s" % (start_timeout_s, nota))
        pause(HEALTH_RETRY_S)


class OpenCodeRunner(runner_mod.Runner):
    """El vigilante de una ejecución de OpenCode (ver el docstring del módulo). Mismos argumentos que `Runner`, más:

    - `password`: la contraseña del servidor (por defecto una generada con `secrets.token_urlsafe`); para los tests.
    - `start_timeout_s`, `api_poll_s`, `confirm_s`, `settle_s`, `interrupt_wait_s`, `form_poll_s`, `reply_attempts`,
      `reply_retry_s`: los tiempos y reintentos de arriba, para los tests.
    """

    def __init__(
        self, ctx, vm, status, *, password=None, start_timeout_s=START_TIMEOUT_S, api_poll_s=API_POLL_S,
        confirm_s=CONFIRM_S, settle_s=SETTLE_S, interrupt_wait_s=INTERRUPT_WAIT_S, form_poll_s=FORM_POLL_S,
        reply_attempts=REPLY_ATTEMPTS, reply_retry_s=REPLY_RETRY_S, **kw
    ):
        super().__init__(ctx, vm, status, **kw)
        self.formatter = opencode.ProgressFormatter()
        self.password = password or secrets.token_urlsafe(24)
        self.api = opencode.Api(vm.name, self.password)
        self.start_timeout_s = start_timeout_s
        self.api_poll_s = api_poll_s
        self.confirm_s = confirm_s
        self.settle_s = settle_s
        self.interrupt_wait_s = interrupt_wait_s
        self.form_poll_s = form_poll_s
        self.reply_attempts = max(1, reply_attempts)
        self.reply_retry_s = reply_retry_s

        self.session_id = None
        self.version = None
        self.session = None  # la sesión tal como la dio la última lectura (con `cost` y `tokens`)
        self._events_log = None
        self._server_log = None
        self._sse_proc = None
        self._threads = []
        self._poller = None
        self._closing = threading.Event()  # shutdown: que dejen de trabajar todos los hilos
        self._poll_stop = threading.Event()  # que pare el hilo del fin
        self._sse_ready = threading.Event()
        self._shut = False
        self._done = None  # la sesión cuando el hilo del fin dio la ejecución por acabada
        self._done_at = None
        self._renamed = False
        self._exec_error = None  # el `error` de `session.execution.failed` de la sesión principal
        self._forms_seen = set()  # los `id` de los forms ya atendidos (llegan por el evento y por el sondeo)
        self._forms_absent = False  # la API de forms no existe: decide el agente
        self._open_notes = {}  # sessionID -> eventos `question_not_supported` a la espera de lo que dirá el agente

    # --- lo que lanza Execution ---------------------------------------------------------------------

    def server_timeout_s(self):
        """El `timeout` del servidor dentro de la VM: `--timeout` + un colchón grande, o ninguno sin `--timeout`."""
        return self.ctx.timeout_s + SERVER_MARGIN_S if self.ctx.timeout_s else None

    def run(self):
        """Lanza el servidor, crea la sesión y la vigila hasta que acaba (o se pide parar o se pasa el límite).

        Devuelve el `RunOutcome`. **No para el servidor** (hay que recoger con la VM y el servidor vivos): lo hace
        `shutdown()`. Si algo falla (`OpenCodeError`, `SbxError`, Ctrl+C), lo para y relanza.
        """
        native = os.path.join(self.ctx.output, out.NATIVE_DIR)
        os.makedirs(native, exist_ok=True)
        self._progress_log = out.AppendLog(self.ctx.path(out.PROGRESS))
        self._events_log = out.AppendLog(os.path.join(native, out.OPENCODE_EVENTS))
        self._server_log = out.AppendLog(os.path.join(native, out.OPENCODE_SERVER_LOG))
        stop = FINISHED
        try:
            argv = opencode.build_serve_argv(self.password, self.server_timeout_s())
            self.proc = sbx.exec(self.vm.name, argv, workdir=self.ctx.project, stderr=subprocess.STDOUT)
            self.set_state(status_mod.RUNNING)
            self._start_thread(self._read_server, self.proc)
            stop = self._start()
            if stop is None:
                self._poller = self._start_thread(self._poll_session)
                if not self._forms_absent:
                    self._start_thread(self._poll_forms)
                stop = self._watch()
            self._finish(stop)
        except BaseException:
            self.shutdown()
            raise
        serve_acabo = self.proc.poll() is not None and not self._killed
        return RunOutcome(
            stop=stop,
            stop_detail=self._stop_detail if stop == STOPPED else None,
            result=None,
            exit_code=self.proc.returncode if serve_acabo else None,
            killed=self._killed,
            init=None,
            events=self.events,
            lines=self.lines,
            stderr_tail=list(self.stderr_tail),
            elapsed_s=time.monotonic() - self.started_monotonic,
            opencode=self._info(),
            agent_session_id=self.session_id,
            agent_version_found=self.version,
        )

    def shutdown(self):
        """Para el servidor, los eventos y los hilos y cierra los ficheros. No lanza; se puede llamar varias veces."""
        if self._shut:
            return
        self._shut = True
        self._closing.set()
        self._poll_stop.set()
        try:
            self.asker.close()
        except Exception:
            pass
        _kill_group(self._sse_proc)
        self._kill()
        for hilo in self._threads:
            hilo.join(timeout=5)
        self._close_pipes()
        if self._sse_proc is not None:
            try:
                self._sse_proc.stdout.close()
            except (OSError, ValueError):
                pass
        for log in (self._progress_log, self._events_log, self._server_log):
            if log is not None:
                log.close()

    # --- arrancar ---------------------------------------------------------------------------------------

    def _start_thread(self, target, *args):
        hilo = threading.Thread(target=target, args=args, daemon=True)
        self._threads.append(hilo)
        hilo.start()
        return hilo

    def _expired(self):
        """Por qué hay que dejar de esperar ya (`STOPPED`, `HOST_TIMEOUT`, `FINISHED` si el servidor murió) o `None`."""
        if self._stop.is_set():
            return STOPPED
        if self.host_limit_s is not None and time.monotonic() >= self.started_monotonic + self.host_limit_s:
            return HOST_TIMEOUT
        if self.proc.poll() is not None:
            return FINISHED
        return None

    def _start(self):
        """Espera al servidor, conecta los eventos, crea la sesión y manda el prompt. `None` si todo va bien; si se
        pidió parar, se pasó el límite o el servidor murió antes, el valor de `stop` con el que acabar."""
        motivo, self.version = wait_server(
            self.api, self._expired, self._stop.wait, self.start_timeout_s, self.stderr_tail)
        if motivo is not None:
            return motivo
        self._start_thread(self._read_events)
        fin = time.monotonic() + SSE_READY_S
        while not self._sse_ready.is_set() and time.monotonic() < fin and self._expired() is None:
            self._sse_ready.wait(0.1)
        self._probe_forms()
        modelo = self.ctx.model or "el de OpenCode"
        self.say("main", "OpenCode %s, modelo %s" % (self.version, modelo) if self.version else "OpenCode, modelo %s" % modelo)
        sesion = self.api.create_session(self.ctx.project, self.ctx.model).data
        if not isinstance(sesion, dict) or not sesion.get("id"):
            raise opencode.OpenCodeError("OpenCode no ha dado el id de la sesión.")
        self.session_id = sesion["id"]
        self.session = sesion
        self.formatter.main_id = self.session_id
        self.api.send_prompt(self.session_id, self.ctx.prompt_text)
        return None

    # --- el bucle ---------------------------------------------------------------------------------------

    def _watch(self):
        """El bucle: procesa los eventos que llegan y mira paradas, límites y el fin. Devuelve por qué ha acabado."""
        while True:
            motivo = self._expired()
            if motivo is not None:
                return motivo
            if self._done is not None and (self._renamed or time.monotonic() - self._done_at >= self.settle_s):
                return FINISHED
            self.asker.tick()  # las respuestas, `--wait` y la terminal de las preguntas pendientes
            if self.on_tick is not None:
                self.on_tick()
            try:
                clase, valor = self._queue.get(timeout=self.poll_s)
            except queue.Empty:
                continue
            if clase == "sse":
                self._handle_line(valor)
            elif clase == "form":
                self._on_form(valor)
            elif clase == "done":
                self._done, self._done_at = valor, time.monotonic()
            elif clase == "error":
                raise valor

    def _finish(self, stop):
        """Tras el bucle: para el hilo del fin, interrumpe la sesión si hay que parar y la lee por última vez."""
        self._poll_stop.set()
        if self._poller is not None:
            self._poller.join(timeout=5)
        self.asker.close()  # ya no se espera ninguna respuesta (ni se atienden más preguntas)
        if self.session_id is None or self.proc.poll() is not None:
            return
        if stop in (STOPPED, HOST_TIMEOUT):
            self._interrupt()
        try:
            self.session = self.api.session(self.session_id)
        except opencode.OpenCodeError:
            if self._done is not None:
                self.session = self._done  # la última lectura buena
        self._drain_events()

    def _drain_events(self):
        """Trata los eventos que llegaron mientras se interrumpía y se leía la sesión (p. ej. `execution.interrupted`),
        para que estén en `native/opencode-events.jsonl`."""
        while True:
            try:
                clase, valor = self._queue.get(timeout=0.3)
            except queue.Empty:
                return
            if clase == "sse":
                self._handle_line(valor)

    def _interrupt(self):
        """`POST .../interrupt` y espera (poco) a que la sesión quede inactiva. No lanza."""
        try:
            self.api.interrupt(self.session_id)
            fin = time.monotonic() + self.interrupt_wait_s
            while time.monotonic() < fin:
                if opencode.session_finished(self.api.session(self.session_id)):
                    return
                time.sleep(0.2)
        except opencode.OpenCodeError:
            pass

    def _info(self):
        """Lo que dejó la sesión para el `RunOutcome` (ver `RunOutcome.opencode`), o `None` si no llegó a haber sesión.
        `outcome` es `None` si la sesión no acabó (se paró, se pasó el límite o el servidor murió)."""
        if self.session_id is None or not isinstance(self.session, dict):
            return None
        return {"outcome": self.session.get("outcome"), "error": self._exec_error, "session": self.session}

    # --- una línea de eventos --------------------------------------------------------------------------

    def _handle_line(self, line):
        self.lines += 1
        evento = opencode.parse_sse_line(line)
        if evento is None:
            return
        self.events += 1
        self._events_log.write_line(line.strip()[len("data:"):].strip())
        try:
            self._handle_event(evento)
        except Exception as e:  # un evento raro no puede romper la ejecución del agente
            self.say("main", "(no se ha podido interpretar un evento: %s)" % claude.one_line(e, 100))

    def _handle_event(self, evento):
        tipo = evento.get("type")
        datos = evento.get("data") if isinstance(evento.get("data"), dict) else {}
        principal = datos.get("sessionID") == self.session_id
        for origen, texto in self.formatter.lines(evento):
            self.say(origen, texto)
        if tipo == opencode.EVENT_RENAMED and principal:
            self._renamed = True
        elif tipo == opencode.EVENT_EXEC_FAILED and principal:
            self._exec_error = datos.get("error")
        elif tipo == opencode.EVENT_FORM_CREATED:
            self._on_form(datos)
        elif tipo == opencode.EVENT_TOOL_CALLED and self._forms_absent:
            self._note_question_tool(datos)
        elif tipo == opencode.EVENT_TEXT_ENDED:
            self._note_decision(datos)

    # --- las preguntas ----------------------------------------------------------------------------------

    def question_origin(self, session_id):
        """Quién preguntó (lo que pide el `Asker`): el form es de la sesión `session_id`; si no es la principal, es de una
        sesión hija (un subagente), cuyo `source` es `subagent:<sessionID>`."""
        origen = self.formatter.source(session_id)
        return origen, (session_id if origen != "main" else None)

    def deliver_answer(self, form, tool_input, answer):
        """Le da la respuesta al form (`opencode.FormRef`): un hilo hace el `POST .../reply` y no bloquea el bucle."""
        self._start_thread(self._reply_form, form, opencode.form_answer(form, answer))

    def reject_question(self, form):
        """El form no se puede atender: se contesta con el texto de «decide tú» (sin cancelarlo)."""
        self._start_thread(self._reply_form, form, opencode.form_decide_answer(form))

    def _on_form(self, datos):
        """Un form nuevo (del evento `form.created` o del sondeo). Solo los de pregunta, y solo una vez cada uno: el
        `Asker` lo atiende como una pregunta de Claude. Si ya se ha visto que no se puede contestar, solo se le dice al
        agente que decida."""
        form = datos.get("form") if isinstance(datos.get("form"), dict) else datos
        metadatos = form.get("metadata") if isinstance(form.get("metadata"), dict) else {}
        if metadatos.get("kind") != opencode.FORM_KIND_QUESTION or not form.get("id") or not form.get("sessionID"):
            return
        if form["id"] in self._forms_seen:
            return
        self._forms_seen.add(form["id"])
        entrada, ref = opencode.parse_form(form)
        if self.ctx.no_ask:
            origen = self.question_origin(ref.session_id)[0]
            self._unsupported_reply(ref, origen, "--no-ask: no se puede preguntar")
            self.reject_question(ref)
            return
        if not self.asker.questions_supported:
            origen, agente = self.question_origin(ref.session_id)
            self._note_unsupported(ref, origen, agente)
            self.reject_question(ref)
            return
        self.asker.ask(ref, entrada, ref.session_id)

    def _note_unsupported(self, ref, origen, agente):
        """Anota un `question_not_supported` con las preguntas del form; lo que diga luego el agente lo rellena."""
        contenido = self.asker.note_unsupported("subagent:%s" % agente if agente else "main", ref.questions)
        self._open_notes.setdefault(ref.session_id, []).append(contenido)

    def _note_question_tool(self, datos):
        """Sin API de forms: la llamada del agente a su herramienta `question` es lo que habría preguntado."""
        nombre = datos.get("name") or self.formatter.tool_name(datos.get("id"))
        if nombre != opencode.TOOL_QUESTION:
            return
        preguntas = opencode.tool_questions(datos.get("input"))
        if not preguntas:
            return
        sesion = datos.get("sessionID") or self.session_id
        origen = self.formatter.source(sesion)
        contenido = self.asker.note_unsupported("main" if origen == "main" else "subagent:%s" % sesion, preguntas)
        self._open_notes.setdefault(sesion, []).append(contenido)
        self.say(origen, "! Pregunta que OpenCode no puede hacer: %s (decide el agente)" % claude.one_line(preguntas[0]["question"], 100))

    def _note_decision(self, datos):
        """El primer texto del agente tras una pregunta que no se pudo hacer es lo que decidió."""
        notas = self._open_notes.get(datos.get("sessionID"))
        texto = datos.get("text")
        if notas and isinstance(texto, str) and texto.strip():
            notas.pop(0)["decision"] = texto.strip()

    def _probe_forms(self):
        """Antes de crear la sesión: ¿existe la API de forms? Si responde 404/405/501, el agente no podrá preguntar."""
        try:
            self.api.pending_forms()
        except opencode.OpenCodeError as e:
            self._forms_api_error(e)

    def _forms_api_error(self, error):
        """`True` si el error dice que la API de forms no existe (y lo anota); cualquier otro fallo se deja pasar."""
        if error.status not in opencode.UNSUPPORTED_STATUS:
            return False
        if not self._forms_absent:
            self._forms_absent = True
            self.asker.mark_unsupported("la API de preguntas de OpenCode no responde (%s)" % error.status)
        return True

    def _pending_forms(self):
        """Los forms pendientes (`[]` si no hay API de forms)."""
        if self._forms_absent:
            return []
        try:
            return self.api.pending_forms()
        except opencode.OpenCodeError as e:
            if self._forms_api_error(e):
                return []
            raise

    def _reply_form(self, form, respuesta):
        """Contesta un form (en un hilo). Un 409 es que ya estaba contestado (éxito, no un fallo). Si falla, se reintenta
        `reply_attempts` veces; luego se prueba con el texto de «decide tú» y, si tampoco, `_give_up_form`."""
        origen = self.formatter.source(form.session_id)
        decide = opencode.form_decide_answer(form)
        intentos = [respuesta] * self.reply_attempts + ([decide] if decide != respuesta else [])
        motivo = None
        for n, cuerpo in enumerate(intentos):
            if self._closing.is_set():
                return
            try:
                resp = self.api.reply_form(form.session_id, form.form_id, cuerpo)
            except opencode.OpenCodeError as e:
                motivo = str(e)
            else:
                if resp.status == 409:
                    self.say(origen, "(OpenCode ya tenía contestada la pregunta: no se repite)")
                    return
                if resp.ok:
                    if n >= self.reply_attempts:  # solo llegó el «decide tú»: la respuesta no se pudo dar
                        self._unsupported_reply(form, origen, "no se pudo entregar la respuesta: %s" % motivo)
                    return
                motivo = self.api.scrub("OpenCode respondió %s (%s)" % (resp.status, resp.error_text()))
            if n < len(intentos) - 1 and self._closing.wait(self.reply_retry_s):
                return
        self._unsupported_reply(form, origen, "no se pudo contestar el form: %s" % motivo)
        self._cancel_form(form, origen)

    def _unsupported_reply(self, form, origen, motivo):
        """No se ha podido dar la respuesta al form (o, con `--no-ask`, no se quiere preguntar): queda anotado como una
        pregunta que no se pudo hacer."""
        self.say(origen, "! %s" % claude.one_line(motivo, 150))
        self.asker.mark_unsupported(motivo)
        self._note_unsupported(form, origen, form.session_id if origen != "main" else None)

    def _cancel_form(self, form, origen):
        """Último recurso, solo si no hay manera de contestar: cancelar el form. Termina el turno entero del agente, pero
        así la ejecución no se queda esperando para siempre una respuesta que no puede llegar."""
        self.say(origen, "! Se cancela el form de OpenCode: el agente deja el turno (no se puede contestar).")
        try:
            self.api.cancel_form(form.session_id, form.form_id)
        except opencode.OpenCodeError:
            pass

    # --- los hilos --------------------------------------------------------------------------------------

    def _read_server(self, proc):
        """La salida del servidor, a `native/opencode-server.log` sin la contraseña (y a `stderr_tail`)."""
        copy_server_log(proc, self.api, self._server_log, self.stderr_tail)

    def _read_events(self):
        """`curl -N` a `/api/event`, línea a línea a la cola; si se corta, vuelve a conectar (no reenvía lo perdido)."""
        espera = 1.0
        while not self._closing.is_set():
            inicio = time.monotonic()
            try:
                proc = sbx.exec(self.vm.name, opencode.sse_argv(self.password), stderr=subprocess.DEVNULL)
            except sbx.SbxError:
                proc = None
            if proc is not None:
                self._sse_proc = proc
                try:
                    for linea in iter(proc.stdout.readline, ""):
                        if not self._sse_ready.is_set() and opencode.EVENT_CONNECTED in linea:
                            self._sse_ready.set()
                        self._queue.put(("sse", linea))
                except (OSError, ValueError):
                    pass
                _kill_group(proc)
            if time.monotonic() - inicio > 10:
                espera = 1.0
            if self._closing.wait(espera):
                return
            espera = min(espera * 2, 10.0)

    def _poll_session(self):
        """Mira si la ejecución ha acabado (ver el docstring del módulo) y, si sí, lo dice por la cola (`done`)."""
        confirmada = None
        fallos = 0
        while not self._poll_stop.is_set():
            try:
                sesion = self.api.session(self.session_id)
                acabada = opencode.session_finished(sesion)
                if acabada and (self.api.active() or self._pending_forms()):
                    acabada = False
                fallos = 0
            except opencode.OpenCodeError as e:
                fallos += 1
                if fallos >= API_FAILURES_MAX:
                    self._queue.put(("error", e))
                    return
                self._poll_stop.wait(self.api_poll_s)
                continue
            if acabada:
                ahora = time.monotonic()
                if confirmada is None:
                    confirmada = ahora
                elif ahora - confirmada >= self.confirm_s:
                    self._queue.put(("done", sesion))
                    return
            else:
                confirmada = None
            self._poll_stop.wait(self.api_poll_s)

    def _poll_forms(self):
        """Sondea `GET /api/form` cada `form_poll_s` por si se perdió un `form.created`: lo que haya pendiente va por la cola
        a `_on_form`, que no repite los ya atendidos (clave: el `id`). Acaba si la API de forms no existe."""
        while not self._poll_stop.wait(self.form_poll_s):
            if self._forms_absent:
                return
            try:
                forms = self._pending_forms()
            except opencode.OpenCodeError:
                continue  # un fallo suelto no es nada: el siguiente sondeo
            for form in forms:
                self._queue.put(("form", form))
