"""Las preguntas del agente mientras el vigilante espera la respuesta (fase 3; con OpenCode, fase 5).

El `Runner` crea un `Asker` y le pasa cada `control_request` de `AskUserQuestion` (`ask`) y, en cada vuelta
de su bucle, le da la palabra (`tick`). Con OpenCode, el `OpenCodeRunner` (que es un `Runner`) le pasa cada form de pregunta
con el mismo `ask`: lo que es de cada agente (quién preguntó, cómo se le da la respuesta) lo hace el runner
(`question_origin`, `deliver_answer`, `reject_question`), y el `Asker` no sabe de qué agente es. El bucle del runner nunca se bloquea: lo que puede tardar (la orden
de `--answerer`, la lectura de la terminal) va en hilos de apoyo, y todo lo demás (leer las respuestas,
vencer `--wait`, escribir `status.json` y contestar a Claude) lo hace el hilo del runner en `tick`.

**Qué pasa con una pregunta**

1. `ask`: se escribe `questions/NNN.question.json` (cada pregunta tiene su número, en orden de llegada), se
   apunta el evento `question` (para `transcript.jsonl`) y la línea de progreso `? Pregunta NNN: ...`, y
   `status.json` pasa a `waiting_answer` con la pregunta pendiente más antigua. Si ya había otra pendiente (varios
   subagentes a la vez), no pasa nada especial: todas están pendientes a la vez y se contestan cada una con su
   número, en el orden en que lleguen sus respuestas.
2. Quién contesta, en este orden (la primera respuesta **publicada** gana, `questions.publish_answer`):
   - `--answerer`: un hilo lanza la orden con `sh -c` en el host (carpeta del proyecto, entorno heredado, grupo
     de procesos propio), le da `NNN.question.json` por stdin y lee `{"answers": [...]}` de stdout. Tiene un
     límite fijo de `ANSWERER_TIMEOUT_S` (5 minutos: al vencer se mata el grupo). Si falla (código distinto de
     0, JSON no válido, `answers` que no casan, límite, no se puede lanzar) se apunta en el progreso y la pregunta
     sigue pendiente para la persona y los ficheros. Su stderr va a `native/answerer-NNN.stderr.log`.
   - La persona en la terminal (si hay una, `human.StdinReader`): cuando no hay `--answerer` o este ha fallado, un
     hilo enseña la pregunta (`human.ask`) y lee la respuesta. Se atiende una pregunta cada vez (la más antigua que
     pueda); si otra vía la contesta antes, se le dice (y por quién) y no se escribe nada.
   - Los ficheros: `tick` mira `questions/` cada `POLL_S` (0,5 s) por si `answer` u otro programa escribe
     `NNN.answer.json`. Un fichero no válido se apunta (una vez) y se sigue esperando.
3. `--wait`: se cuenta desde que aparece la pregunta (con el answerer dentro). Al vencer, `tick` publica una
   respuesta `wait_expired` (si no ha ganado otra antes) y el agente recibe un `deny` con el mensaje de «decide tú».
4. Al contestar (en `tick`, leyendo el fichero publicado, sea quien sea): evento `answer`, línea
   `✓ Respuesta NNN (quien): ...`, respuesta al agente (`runner.deliver_answer`: a Claude por stdin, a OpenCode con
   `POST .../reply`) y `status.json` de vuelta a `running` (o a
   `waiting_answer` con la siguiente, si quedan más).

`close()` (al acabar el runner, por lo que sea: `result`, parada, límite del host, el agente muerto) cancela todo:
mata los answerers (y su grupo), despierta a la terminal y espera a los hilos. Nada queda vivo.

**Si el agente no admite preguntas** (solo OpenCode: su API de forms no existe o no se puede contestar):
`mark_unsupported` pone `questions_supported` a `False` y `note_unsupported` anota lo que habría preguntado como evento
`question_not_supported` (con `decision`, lo que dijo el agente, que rellena quien lo anota).

**Lo que se queda para quien lanza** (`Execution`): `events` (lista para `transcript.write_transcript(extra_events=)`),
`count` (las preguntas hechas, para `questions` de `result.json`) y `waiting_ms` (el tiempo con al menos una
pregunta sin contestar; con varias a la vez no se cuenta dos veces).
"""

import os
import signal
import subprocess
import threading
import time
from datetime import datetime, timezone

from . import claude, human, output as out, questions, status as status_mod

# Límite fijo de la orden de `--answerer` (5 minutos). Pasado, cuenta como fallo.
ANSWERER_TIMEOUT_S = 300
# Cada cuánto se mira `questions/` por si alguien ha escrito una respuesta.
POLL_S = 0.5
# Cuánto se reintenta publicar si hay un fichero no válido y reciente en medio.
PUBLISH_RETRY_S = 0.5
PUBLISH_RETRIES = 8
# Cuánto se espera a que acaben los hilos al cerrar.
JOIN_S = 5
# Cuánto de lo que escribe un answerer por stderr se cita en el progreso.
STDERR_NOTE_MAX = 100


def now_ts():
    """La hora actual para un evento del transcript: ISO 8601 en UTC con fracción (para ordenar bien frente a
    la conversación nativa; `transcript.py` la escribe luego sin fracción)."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


class _Pending:
    """Una pregunta sin contestar."""

    def __init__(self, question, request_id, tool_input, origin, asked, deadline):
        self.question = question
        self.id = question["id"]
        self.source = question["source"]  # `main` o `subagent:<id>`, para los eventos
        self.request_id = request_id
        self.tool_input = tool_input
        self.origin = origin  # el origen de la línea de progreso (`main`, `Explore a8d7`...)
        self.asked = asked  # monotonic
        self.deadline = deadline  # monotonic o None
        self.cancel = threading.Event()  # para el answerer y la terminal de esta pregunta
        self.hint = threading.Event()  # alguien ha publicado: leer ya el fichero
        self.next_poll = 0.0
        self.next_expire_try = 0.0
        self.last_invalid = None
        self.answerer_thread = None
        self.answerer_failed = False
        self.terminal_started = False  # la terminal ya se ha ocupado (o se está ocupando) de ella
        self.human_won = False  # la respuesta publicada es la de la terminal
        self.told = False  # la terminal ya ha dicho que estaba contestada


class Asker:
    """Atiende las preguntas de un `Runner` (ver el docstring del módulo).

    - `runner`: de él salen el `ctx` (`answerer`, `wait_s`, `project`, `output`), `say`, `write_terminal`, `set_state` y
      lo que es de cada agente: `question_origin(tool_use_id)` (quién preguntó: `(origen del progreso, id del
      subagente o None)`), `deliver_answer(request_id, tool_input, answer)` (cómo se le da la respuesta al agente) y
      `reject_question(request_id)` (cómo se le dice «decide tú» si la pregunta no se puede atender). El `request_id`
      es opaco para el `Asker`: en Claude, el de su `control_request`; en OpenCode, un `opencode.FormRef`.
    - `reader`: quien lee la terminal (`read_line(cancel)`, ver `human.py`) o `None` si no hay terminal.
    - `answerer_timeout_s`, `poll_s`: para los tests.
    """

    def __init__(self, runner, *, reader=None, answerer_timeout_s=ANSWERER_TIMEOUT_S, poll_s=POLL_S):
        self.runner = runner
        self.reader = reader
        self.answerer_timeout_s = answerer_timeout_s
        self.poll_s = poll_s
        ctx = runner.ctx
        self.answerer = ctx.answerer
        self.wait_s = ctx.wait_s
        self.qdir = questions.questions_dir(ctx.output)

        self.events = []
        self.count = 0
        # `result.json`: ¿se pudo preguntar? Solo OpenCode lo pone a `False` (`mark_unsupported`).
        self.questions_supported = True
        self.pending = []  # las preguntas sin contestar, en orden de llegada
        self._waited_s = 0.0
        self._wait_since = None
        self._terminal_thread = None
        self._terminal_dead = False
        self._answerer_threads = []  # los de todas las preguntas, también las ya contestadas: `close()` los espera
        self._closed = False

    # --- lo que ve quien lanza ------------------------------------------------------------------

    @property
    def waiting_ms(self):
        """Milisegundos con al menos una pregunta sin contestar (hasta ahora, si sigue alguna)."""
        total = self._waited_s
        if self._wait_since is not None:
            total += time.monotonic() - self._wait_since
        return int(round(total * 1000))

    # --- una pregunta nueva ---------------------------------------------------------------------

    def ask(self, request_id, tool_input, tool_use_id):
        """Atiende el `control_request` de `AskUserQuestion`: no contesta ahora, deja la pregunta esperando."""
        if self._closed or self.runner.stop_requested:
            return
        runner = self.runner
        origin, agent_id = runner.question_origin(tool_use_id)
        source = "subagent:%s" % agent_id if agent_id else "main"
        try:
            question = questions.write_question(self.qdir, tool_input, source)
        except (questions.InvalidQuestion, OSError) as e:
            motivo = e.strerror or e if isinstance(e, OSError) else e
            runner.say(origin, "! No se puede atender la pregunta (%s): decide el agente." % claude.one_line(motivo, 100))
            runner.reject_question(request_id)
            return
        now = time.monotonic()
        deadline = None if not self.wait_s else now + self.wait_s
        p = _Pending(question, request_id, tool_input, origin, now, deadline)
        self.count += 1
        if not self.pending:
            self._wait_since = now
        self.pending.append(p)
        self.events.append({
            "ts": now_ts(), "source": source, "type": "question",
            "content": {"id": p.id, "questions": question["questions"]},
        })
        runner.say(origin, "? Pregunta %s: %s" % (p.id, claude.one_line(question["questions"][0]["question"])))
        runner.set_state(status_mod.WAITING_ANSWER, pending_question=self.pending[0].id)
        if self.answerer:
            p.answerer_thread = threading.Thread(
                target=self._run_answerer, args=(p,), name="agent-sandbox-answerer-%s" % p.id, daemon=True,
            )
            self._answerer_threads.append(p.answerer_thread)
            p.answerer_thread.start()
        self._maybe_start_terminal()

    # --- el agente no admite preguntas ------------------------------------------------------------

    def mark_unsupported(self, reason):
        """El agente no puede preguntar (la API de preguntas no existe o no se puede contestar): `questions_supported` pasa a
        `False` (una sola vez) y se dice en el progreso. A partir de ahí decide él."""
        if not self.questions_supported:
            return
        self.questions_supported = False
        self.runner.say("main", "! El agente no admite preguntas (%s): decide él." % claude.one_line(reason, 120))

    def note_unsupported(self, source, question_list):
        """Anota lo que el agente habría preguntado como evento `question_not_supported` (para `transcript.jsonl`) y
        devuelve su `content`: `decision` queda en `None` hasta que quien lo anota la rellena con lo que dijo el agente."""
        content = {"questions": question_list, "decision": None}
        self.events.append({"ts": now_ts(), "source": source, "type": "question_not_supported", "content": content})
        return content

    # --- el bucle del runner ----------------------------------------------------------------------

    def tick(self):
        """Lo que se hace en cada vuelta del bucle del runner: leer respuestas, vencer `--wait`, dar paso a la terminal."""
        if self._closed or not self.pending:
            return
        now = time.monotonic()
        for p in list(self.pending):
            self._check(p, now)
        self._maybe_start_terminal()

    def _check(self, p, now):
        if p.hint.is_set() or now >= p.next_poll:
            p.hint.clear()
            p.next_poll = now + self.poll_s
            lectura = questions.read_answer(self.qdir, p.id, p.question)
            if lectura.state == questions.VALID:
                self._complete(p, lectura.answer)
                return
            if lectura.state == questions.INVALID and lectura.signature != p.last_invalid:
                p.last_invalid = lectura.signature
                self.runner.say(p.origin, "! La respuesta %s no vale (%s): se sigue esperando." % (
                    p.id, claude.one_line(lectura.reason, 120)))
        if p.deadline is not None and now >= p.deadline and now >= p.next_expire_try:
            self._expire(p, now)

    def _expire(self, p, now):
        """Vence `--wait`: publica `wait_expired` (si ya había otra respuesta, vale esa)."""
        try:
            res = questions.publish_answer(self.qdir, p.id, questions.expired_answer(p.question), p.question)
        except OSError as e:
            self.runner.say(p.origin, "! No se pudo escribir la respuesta %s: %s" % (p.id, e.strerror or e))
            p.next_expire_try = now + PUBLISH_RETRY_S
            return
        if res.state == questions.BLOCKED:  # un fichero no válido y reciente en medio: se reintenta
            p.next_expire_try = now + PUBLISH_RETRY_S
            return
        self._complete(p, res.answer)

    def _complete(self, p, answer):
        """La pregunta `p` ya tiene respuesta (`answer`, ya publicada): lo anota y se lo dice a Claude."""
        runner = self.runner
        p.cancel.set()  # el answerer y la terminal de esta pregunta ya sobran
        self.pending.remove(p)
        by = answer["answered_by"]
        if p.terminal_started and not p.human_won and not p.told:
            p.told = True
            runner.write_terminal(self._already_text(p, by))
        self.events.append({
            "ts": now_ts(), "source": p.source, "type": "answer",
            "content": {"id": p.id, "answered_by": by, "answers": answer["answers"]},
        })
        runner.say(p.origin, "✓ Respuesta %s (%s): %s" % (p.id, by, claude.one_line(self._summary(answer))))
        runner.deliver_answer(p.request_id, p.tool_input, answer)
        if self.pending:
            runner.set_state(status_mod.WAITING_ANSWER, pending_question=self.pending[0].id)
        else:
            self._waited_s += time.monotonic() - self._wait_since
            self._wait_since = None
            runner.set_state(status_mod.RUNNING)

    @staticmethod
    def _summary(answer):
        if answer["answered_by"] == questions.WAIT_EXPIRED:
            return "nadie ha contestado a tiempo, decide el agente"
        return "; ".join(questions.answer_text(e) for e in answer["answers"])

    def _already_text(self, p, by):
        if by == questions.WAIT_EXPIRED:
            return "\nSe acabó el tiempo de espera (--wait %s s): la pregunta %s la decide el agente.\n" % (self.wait_s, p.id)
        return "\nLa pregunta %s ya está contestada (%s): no se escribe tu respuesta.\n" % (p.id, by)

    def close(self):
        """Cancela todo lo que esté esperando y espera a los hilos. Se puede llamar más de una vez."""
        if self._closed:
            return
        self._closed = True
        if self._wait_since is not None:
            self._waited_s += time.monotonic() - self._wait_since
            self._wait_since = None
        hilos = [self._terminal_thread] if self._terminal_thread is not None else []
        for p in self.pending:
            p.cancel.set()
        hilos.extend(self._answerer_threads)
        for hilo in hilos:
            hilo.join(timeout=JOIN_S)
        self.pending = []

    # --- publicar desde un hilo -----------------------------------------------------------------

    def _publish(self, p, answer):
        """Publica `answer` sin pisar (`questions.publish_answer`), reintentando si hay un fichero no válido y
        reciente en medio. Devuelve el `PublishResult`, o `None` si se canceló."""
        for _ in range(PUBLISH_RETRIES):
            res = questions.publish_answer(self.qdir, p.id, answer, p.question)
            if res.state != questions.BLOCKED:
                if res.won and answer["answered_by"] == questions.HUMAN:
                    p.human_won = True  # antes de avisar al runner: así no dice que ya estaba contestada
                p.hint.set()
                return res
            if p.cancel.wait(PUBLISH_RETRY_S):
                return None
        return None

    # --- --answerer -----------------------------------------------------------------------------

    def _run_answerer(self, p):
        try:
            answer, fallo = self._answerer_output(p)
            if answer is not None:
                self._publish(p, answer)
                return
        except Exception as e:  # nada de lo que pase aquí tiene que tumbar la ejecución
            fallo = "error interno: %s: %s" % (type(e).__name__, e)
        if p.cancel.is_set():  # ya contestada (o cerrando): no es un fallo del answerer
            return
        p.answerer_failed = True
        self.runner.say(p.origin, "! El answerer no ha contestado la pregunta %s (%s): sigue pendiente." % (p.id, fallo))

    def _answerer_output(self, p):
        """Lanza la orden de `--answerer` y devuelve `(respuesta, None)` o `(None, motivo del fallo)`.
        `(None, None)` si se canceló (la pregunta ya está contestada o se cierra)."""
        try:
            with open(questions.question_path(self.qdir, p.id), "rb") as f:
                entrada = f.read().decode("utf-8")
        except (OSError, UnicodeDecodeError):
            entrada = out.dump_json(p.question)
        try:
            proc = subprocess.Popen(
                ["sh", "-c", self.answerer], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                cwd=self.runner.ctx.project, text=True, encoding="utf-8", errors="replace", start_new_session=True,
            )
        except OSError as e:
            return None, "no se pudo lanzar: %s" % (e.strerror or e)
        limite = time.monotonic() + self.answerer_timeout_s
        enviar = entrada
        try:
            while True:
                try:
                    salida, errores = proc.communicate(input=enviar, timeout=0.2)
                    break
                except subprocess.TimeoutExpired:
                    enviar = None
                if p.cancel.is_set():
                    _terminate(proc)
                    return None, None
                if time.monotonic() >= limite:
                    _terminate(proc)
                    return None, "pasó del límite de %s s" % _seconds(self.answerer_timeout_s)
        finally:
            if proc.poll() is None:
                _terminate(proc)
        nota = self._save_stderr(p, errores)
        if p.cancel.is_set():
            return None, None
        if proc.returncode != 0:
            return None, "salió con código %s%s" % (proc.returncode, nota)
        try:
            return questions.parse_answerer_output(salida, p.question), None
        except questions.InvalidAnswer as e:
            return None, "%s%s" % (claude.one_line(e, 120), nota)

    def _save_stderr(self, p, errores):
        """Guarda el stderr del answerer en `native/answerer-NNN.stderr.log` y devuelve una nota con su primera línea."""
        if not errores or not errores.strip():
            return ""
        try:
            carpeta = os.path.join(self.runner.ctx.output, out.NATIVE_DIR)
            os.makedirs(carpeta, exist_ok=True)
            with open(os.path.join(carpeta, "answerer-%s.stderr.log" % p.id), "w", encoding="utf-8") as f:
                f.write(errores)
        except OSError:
            pass
        primera = next((l for l in errores.splitlines() if l.strip()), "")
        return "; stderr: %s" % claude.one_line(primera, STDERR_NOTE_MAX)

    # --- la terminal ------------------------------------------------------------------------------

    def _maybe_start_terminal(self):
        """Si hay terminal y está libre, la pone con la pregunta más antigua que le toque (sin answerer o con el
        answerer ya fallido). Una pregunta cada vez."""
        if self.reader is None or self._terminal_dead or self._closed:
            return
        hilo = self._terminal_thread
        if hilo is not None and hilo.is_alive():
            return
        for p in self.pending:
            if p.terminal_started or p.cancel.is_set():
                continue
            if self.answerer and not p.answerer_failed:
                continue
            p.terminal_started = True
            self._terminal_thread = threading.Thread(
                target=self._run_terminal, args=(p,), name="agent-sandbox-terminal-%s" % p.id, daemon=True,
            )
            self._terminal_thread.start()
            return

    def _run_terminal(self, p):
        runner = self.runner
        try:
            respuestas = human.ask(p.question, self.reader.read_line, runner.write_terminal, p.cancel)
            if respuestas is None:  # cancelada: la pregunta ya está contestada, o se cierra
                return
            res = self._publish(p, questions.build_answer(p.question, respuestas, questions.HUMAN))
            if res is None:
                return
            if not res.won and not p.told:
                p.told = True
                runner.write_terminal(self._already_text(p, res.answered_by or "?"))
        except EOFError:
            self._terminal_dead = True
            runner.write_terminal("\nSe cerró la entrada de la terminal: la pregunta %s se contesta con answer o con un fichero.\n" % p.id)
        except Exception as e:
            self._terminal_dead = True
            runner.say(p.origin, "! La terminal ha fallado (%s: %s): se espera una respuesta por fichero." % (type(e).__name__, e))


def _seconds(value):
    return int(value) if float(value).is_integer() else value


def _terminate(proc):
    """Mata el grupo de procesos del answerer (SIGTERM y, a los 2 s, SIGKILL) y recoge al proceso."""
    for senal, espera in ((signal.SIGTERM, 2), (signal.SIGKILL, 5)):
        try:
            os.killpg(proc.pid, senal)
        except (ProcessLookupError, PermissionError):
            pass
        try:
            proc.wait(timeout=espera)
            break
        except subprocess.TimeoutExpired:
            continue
    try:  # si el líder acabó con SIGTERM, que no quede nada de su grupo
        os.killpg(proc.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass
    try:
        proc.communicate(timeout=2)
    except (subprocess.TimeoutExpired, ValueError, OSError):
        for tubo in (proc.stdin, proc.stdout, proc.stderr):
            try:
                if tubo is not None:
                    tubo.close()
            except (OSError, ValueError):
                pass
