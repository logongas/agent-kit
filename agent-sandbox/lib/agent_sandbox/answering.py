"""`answer <dir>`: contesta, desde otra terminal, la pregunta pendiente de una ejecución.

    agent-sandbox.sh answer <dir>

Lee `status.json` de `<dir>` (si no es una carpeta de resultados, `UsageError`: código 2), busca la pregunta
pendiente, la enseña igual que el vigilante (`human.ask`), lee la respuesta de la entrada estándar y la publica
con `human` (`questions.publish_answer`: sin pisar). Códigos de salida:

- `0`: la respuesta quedó escrita;
- `1`: no hay pregunta pendiente (o la ejecución ya acabó), ya la contestó otra vía mientras se esperaba, se
  canceló (Ctrl+C o la entrada se cerró) o no se pudo escribir. En ningún caso de estos se escribe nada;
- `2`: argumentos mal o `<dir>` no es una ejecución.

**Qué pregunta se contesta.** La más antigua sin respuesta válida de `questions/` (`questions.pending_question`),
no la que diga `pending_question` de `status.json`: ese fichero puede ir un instante desfasado (se escribe después
de la pregunta y de la respuesta) y así `answer` tampoco depende de él. Con varias pendientes a la vez (varios
subagentes), cada ejecución de `answer` contesta la más antigua; para la siguiente se lanza otra vez. Si la
ejecución ya está en un estado final no hay nada que contestar aunque quede una pregunta sin respuesta (se
quedó así al pararla): se dice y sale con 1.

**Mientras la persona escribe.** Un hilo sondea cada `POLL_S` la carpeta `questions/` y `status.json`: si otra vía
contesta (la terminal de `run`, el `--answerer`, un fichero, `--wait`) o la ejecución acaba, se cancela la lectura
(`StdinReader` sabe cancelar, así que no se queda esperando una línea para siempre), se dice quién contestó y no
se escribe nada. La entrada se lee igual si no es una terminal (tubería o fichero), para poder usarlo en pruebas
con la entrada preparada. Si se cierra (EOF) antes de acabar de contestar, no se escribe nada.

**Dónde sale cada cosa.** La pregunta y lo que se escribe a la persona, por la salida estándar (como en el
vigilante); los avisos de que no se ha escrito nada, por la de error.
"""

import os
import sys
import threading
import time

from . import claude, human, output as out, questions, status as status_mod

# Cada cuánto se mira si otra vía ha contestado (como el sondeo del vigilante).
POLL_S = 0.5
# Cuánto se reintenta publicar si hay un fichero no válido y reciente en medio (como el vigilante).
PUBLISH_RETRY_S = 0.5
PUBLISH_RETRIES = 8

EXIT_OK = 0
EXIT_NOT_WRITTEN = 1

FINAL_STATES = frozenset(status_mod.EXIT_CODES)


class _Watch(threading.Thread):
    """Sondea si la pregunta se contesta por otra vía o si la ejecución acaba, y entonces activa `cancel`.

    Deja en `answered` la respuesta que ganó y en `ended` el estado final de la ejecución (una de las dos).
    """

    def __init__(self, output, question, cancel, poll_s):
        super().__init__(name="agent-sandbox-answer-watch", daemon=True)
        self.output = output
        self.question = question
        self.cancel = cancel
        self.poll_s = poll_s
        self.qdir = questions.questions_dir(output)
        self.answered = None
        self.ended = None

    def run(self):
        while not self.cancel.wait(self.poll_s):
            try:
                lectura = questions.read_answer(self.qdir, self.question["id"], self.question)
                if lectura.state == questions.VALID:
                    self.answered = lectura.answer
                    self.cancel.set()
                    return
                estado = _final_state(self.output)
                if estado is not None:
                    self.ended = estado
                    self.cancel.set()
                    return
            except Exception:  # un fallo al sondear no tira `answer`: se sigue esperando
                continue


def _final_state(output):
    """El estado final de la ejecución (`completed`...) o `None` si sigue en marcha (o no se puede saber)."""
    try:
        estado = status_mod.load_status(output)["state"]
    except Exception:
        return None
    return estado if estado in FINAL_STATES else None


def _say(text, stream):
    stream.write(text)
    stream.flush()


def _summary(answer):
    if answer["answered_by"] == questions.WAIT_EXPIRED:
        return "nadie ha contestado a tiempo, decide el agente"
    return "; ".join(questions.answer_text(e) for e in answer["answers"])


def _publish(qdir, question, answer):
    """Publica `answer` sin pisar, reintentando si hay un fichero no válido y reciente en medio.

    Devuelve el `PublishResult`, o `None` si no se pudo publicar. `OSError` si el sistema falla.
    """
    for vuelta in range(PUBLISH_RETRIES):
        res = questions.publish_answer(qdir, question["id"], answer, question)
        if res.state != questions.BLOCKED:
            return res
        if vuelta < PUBLISH_RETRIES - 1:
            time.sleep(PUBLISH_RETRY_S)
    return None


def answer_run(output, *, stdin=None, stdout=None, stderr=None, reader=None, poll_s=POLL_S):
    """Contesta la pregunta pendiente de la ejecución de `output` y devuelve el código de salida.

    - `stdin`, `stdout`, `stderr`: por defecto los de ese momento de `sys`.
    - `reader`: quien lee las líneas (`read_line(cancel)`, ver `human.py`); por defecto `human.StdinReader(stdin)`.
    - `poll_s`: cada cuánto se mira si otra vía contesta (para los tests).
    """
    stdout = sys.stdout if stdout is None else stdout
    stderr = sys.stderr if stderr is None else stderr
    output = os.path.realpath(os.fspath(output))
    estado = status_mod.load_status(output)["state"]  # UsageError si no es una ejecución
    qdir = questions.questions_dir(output)

    if estado in FINAL_STATES:
        _say("No hay ninguna pregunta pendiente: la ejecución ya acabó (%s).\n" % estado, stderr)
        return EXIT_NOT_WRITTEN
    question = questions.pending_question(qdir)
    if question is None:
        _say("No hay ninguna pregunta pendiente en «%s» (la ejecución está en %s).\n" % (output, estado), stderr)
        return EXIT_NOT_WRITTEN

    if reader is None:
        stdin = sys.stdin if stdin is None else stdin
        try:
            stdin.fileno()
            reader = human.StdinReader(stdin)
        except (AttributeError, ValueError, OSError):
            _say("No se puede leer la respuesta: no hay entrada estándar.\n", stderr)
            return EXIT_NOT_WRITTEN

    numero = question["id"]
    cancel = threading.Event()
    watch = _Watch(output, question, cancel, poll_s)
    watch.start()
    try:
        respuestas = human.ask(question, reader.read_line, lambda text: _say(text, stdout), cancel)
    except EOFError:
        _say("\nSe cerró la entrada antes de contestar: no se ha escrito la respuesta %s.\n" % numero, stderr)
        return EXIT_NOT_WRITTEN
    except KeyboardInterrupt:
        _say("\nCancelado: no se ha escrito la respuesta %s.\n" % numero, stderr)
        return EXIT_NOT_WRITTEN
    finally:
        cancel.set()  # ya no hace falta vigilar
        watch.join(timeout=2)

    if respuestas is None:  # la cancelación vino del sondeo: otra vía contestó o la ejecución acabó
        if watch.answered is not None:
            _say(_already_text(numero, watch.answered["answered_by"]), stderr)
        elif watch.ended is not None:
            _say("\nLa ejecución ha acabado (%s): la pregunta %s ya no se puede contestar.\n" % (watch.ended, numero), stderr)
        else:  # no debería pasar: se cancela sin motivo
            _say("\nCancelado: no se ha escrito la respuesta %s.\n" % numero, stderr)
        return EXIT_NOT_WRITTEN

    answer = questions.build_answer(question, respuestas, questions.HUMAN)
    try:
        res = _publish(qdir, question, answer)
    except OSError as e:
        _say("\nNo se pudo escribir la respuesta %s: %s.\n" % (numero, e.strerror or e), stderr)
        return EXIT_NOT_WRITTEN
    if res is None:
        _say("\nNo se pudo escribir la respuesta %s: hay un fichero de respuesta no válido que lo impide.\n" % numero, stderr)
        return EXIT_NOT_WRITTEN
    if not res.won:
        _say(_already_text(numero, res.answered_by or "?"), stderr)
        return EXIT_NOT_WRITTEN
    _say("\n✓ Respuesta %s (%s): %s\n" % (numero, questions.HUMAN, claude.one_line(_summary(res.answer))), stdout)
    return EXIT_OK


def _already_text(numero, by):
    if by == questions.WAIT_EXPIRED:
        return "\nSe acabó el tiempo de espera: la pregunta %s la decide el agente. No se escribe tu respuesta.\n" % numero
    return "\nLa pregunta %s ya está contestada (%s): no se escribe tu respuesta.\n" % (numero, by)


def cmd_answer(args):
    """`answer <dir>`: ver el docstring del módulo."""
    return answer_run(args.dir)
