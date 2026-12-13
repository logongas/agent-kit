"""Las preguntas del agente y sus respuestas como ficheros de `questions/` (contrato, «Preguntas» y «Respuestas»).

    qdir = questions.questions_dir(output)                 # <output>/questions
    pregunta = questions.write_question(qdir, entrada)     # escribe 001.question.json (002, 003...)
    lectura = questions.read_answer(qdir, pregunta["id"])  # ¿hay respuesta válida?
    respuesta = questions.build_answer(pregunta, [{"question": ..., "selected": ["H2"], "text": None}], "human")
    publicado = questions.publish_answer(qdir, pregunta["id"], respuesta)    # sin pisar
    claude.control_response(request_id, questions.claude_response(entrada, lectura.answer))

Este módulo solo toca ficheros de `questions/`: no lanza procesos ni habla con Claude (usa `claude.allow` y
`claude.deny` para la respuesta que se le da).

**Los ficheros**

- `NNN.question.json`: lo escribe agent-sandbox (de forma atómica, como el resto de JSON). `NNN` son tres
  cifras (o más, si hay más de 999), seguidas desde `001`.
- `NNN.answer.json`: la puede escribir cualquiera, y gana la primera.

**Protocolo para quien escriba una respuesta (el vigilante, `answer <dir>`, la Software Factory, una persona)**

1. Escribir el JSON completo en un temporal de `questions/` **cuyo nombre no acabe en `.answer.json`**
   (`.001.answer.json.tmp-<pid>-<azar>`). Los ficheros que no son exactamente `NNN.answer.json` nunca cuentan
   como respuesta, así que nadie lee un temporal a medias.
2. Publicarlo **sin pisar**: `os.link(temporal, final)` y borrar el temporal, o `mv -n temporal final` (en la
   terminal: `mv -n questions/.001.answer.json.tmp-1 questions/001.answer.json`). Si el final ya existe, la
   pregunta ya estaba contestada: se borra el temporal y no se escribe nada. Nunca `mv` ni `os.rename` a
   secas, que pisarían la respuesta ganadora.

`publish_answer` hace ese protocolo y dice si ganó (`won`) o quién había ganado (`answered_by`). Si el
sistema de ficheros no admite enlaces duros (`os.link` falla con ENOTSUP/EPERM/ENOSYS...), publica con
`O_CREAT|O_EXCL`: sigue sin pisar nunca, pero un lector podría ver el fichero a medias unos instantes; por
eso un fichero ilegible **reciente** no se aparta (ver abajo).

**Respuestas no válidas.** `read_answer` nunca cambia nada: devuelve `INVALID` con el motivo (JSON roto,
`answers` que no casan con las preguntas...) y el vigilante lo anota (una vez por `signature`) y sigue
esperando. Un fichero final no válido no puede bloquear la pregunta para siempre, porque `os.link` no lo
pisaría: cuando alguien intenta publicar y encuentra uno no válido de más de `INVALID_GRACE_S` segundos
(los recientes pueden estar escribiéndose a medias), lo aparta a `NNN.answer.json.invalid-<azar>`
(`quarantine_invalid`; si al apartarlo resulta que era válido, lo devuelve a su sitio) y publica la suya. Si
es reciente, `publish_answer` devuelve `state == BLOCKED` y quien llama puede reintentar en el siguiente
sondeo.

**Lo que recibe el agente** (`claude_response`): `{"behavior": "allow", "updatedInput": {...entrada,
"answers": {"<question>": "<etiquetas separadas por ', '>" | "<texto>"}}}`; con `wait_expired`,
`{"behavior": "deny", "message": WAIT_EXPIRED_MESSAGE}`. Si se contesta con etiquetas y con texto a la vez,
va `"<etiquetas>, <texto>"`.
"""

import errno
import json
import os
import re
import secrets
import time

from . import claude, output as out

QUESTIONS_DIR = "questions"

# Quién contesta (`answered_by`). Un fichero que lo omite cuenta como `FILE`.
HUMAN = "human"
ANSWERER = "answerer"
FILE = "file"
WAIT_EXPIRED = "wait_expired"
ANSWERED_BY = (HUMAN, ANSWERER, FILE, WAIT_EXPIRED)

# Estados de una lectura (`AnswerRead.state`).
MISSING = "missing"  # no hay fichero de respuesta
VALID = "valid"
INVALID = "invalid"  # hay fichero, pero no vale (JSON roto, answers que no casan...)

# Resultado de publicar (`PublishResult.state`).
WON = "won"
LOST = "lost"  # ya estaba contestada
BLOCKED = "blocked"  # hay un fichero no válido, demasiado reciente para apartarlo: reintentar luego

# Un fichero de respuesta no válido más viejo que esto (segundos) deja de poder estar escribiéndose.
INVALID_GRACE_S = 2.0

_NAME_RE = re.compile(r"^(\d{3,})\.(question|answer)\.json$")

# Los errores de `os.link` que significan «este sistema de ficheros no admite enlaces duros».
_NO_LINK_ERRNOS = tuple(
    getattr(errno, name) for name in ("EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EXDEV", "EMLINK", "EACCES")
    if hasattr(errno, name)
)


class InvalidQuestion(ValueError):
    """La entrada de `AskUserQuestion` no tiene la forma esperada."""


class InvalidAnswer(ValueError):
    """Una respuesta que no cumple el contrato (el mensaje dice por qué, en español)."""


# --- rutas y numeración --------------------------------------------------------------------------


def questions_dir(output):
    """La carpeta `questions/` de una carpeta de resultados (no la crea)."""
    return os.path.join(os.fspath(output), QUESTIONS_DIR)


def question_path(qdir, number):
    return os.path.join(qdir, "%s.question.json" % number_id(number))


def answer_path(qdir, number):
    return os.path.join(qdir, "%s.answer.json" % number_id(number))


def number_id(number):
    """El id de tres cifras de un número o de un id (`1` y `"001"` dan `"001"`)."""
    return "%03d" % int(number)


def list_ids(qdir, kind="question"):
    """Los ids (`"001"`...) de los ficheros `NNN.<kind>.json` de `qdir`, en orden. Los temporales y los
    apartados no cuentan: el nombre tiene que ser exactamente ese."""
    try:
        names = os.listdir(qdir)
    except OSError:
        return []
    ids = []
    for name in names:
        m = _NAME_RE.match(name)
        if m and m.group(2) == kind:
            ids.append(m.group(1))
    return sorted(ids, key=int)


def next_number(qdir):
    """El número de la siguiente pregunta: el mayor que haya (de pregunta o de respuesta) más uno; `1` si no hay."""
    try:
        names = os.listdir(qdir)
    except OSError:
        return 1
    numbers = [int(m.group(1)) for m in map(_NAME_RE.match, names) if m]
    return max(numbers, default=0) + 1


# --- la pregunta ---------------------------------------------------------------------------------


def normalize_questions(tool_input):
    """La lista `questions` del contrato desde la entrada de `AskUserQuestion`.

    Cada una: `{question, header, multiSelect, options: [{label, description}]}`; lo que falte se
    completa (`header` y `description` a `""`, `multiSelect` a `False`, sin `options` es `[]`) y una
    opción que es solo un texto se toma como su etiqueta. Si no hay preguntas, o una no tiene texto,
    lanza `InvalidQuestion`.
    """
    lista = tool_input.get("questions") if isinstance(tool_input, dict) else None
    if not isinstance(lista, list) or not lista:
        raise InvalidQuestion("AskUserQuestion no trae ninguna pregunta.")
    resultado = []
    for n, q in enumerate(lista, start=1):
        if not isinstance(q, dict) or not isinstance(q.get("question"), str) or not q["question"].strip():
            raise InvalidQuestion("La pregunta %d de AskUserQuestion no tiene texto." % n)
        opciones = []
        for o in q.get("options") or []:
            if isinstance(o, str):
                o = {"label": o}
            if not isinstance(o, dict) or not isinstance(o.get("label"), str) or not o["label"]:
                raise InvalidQuestion("Una opción de la pregunta %d no tiene etiqueta." % n)
            opciones.append({"label": o["label"], "description": str(o.get("description") or "")})
        resultado.append({
            "question": q["question"],
            "header": str(q.get("header") or ""),
            "multiSelect": bool(q.get("multiSelect", False)),
            "options": opciones,
        })
    return resultado


def write_question(qdir, tool_input, source="main", *, now=None):
    """Escribe `NNN.question.json` (el siguiente número, creando `qdir` si falta) y devuelve su contenido.

    `source` es `main` o `subagent:<id>`; `now` el texto de la fecha (por defecto, la actual).
    Lanza `InvalidQuestion` si la entrada no vale (no se escribe nada).
    """
    questions = normalize_questions(tool_input)
    os.makedirs(qdir, exist_ok=True)
    identificador = number_id(next_number(qdir))
    record = out.with_schema_version({
        "id": identificador,
        "asked_at": now or out.utc_now(),
        "source": source or "main",
        "questions": questions,
    })
    out.write_json_atomic(question_path(qdir, identificador), record)
    return record


def read_question(qdir, number):
    """El contenido de `NNN.question.json` (un dict). `FileNotFoundError` si no existe."""
    return out.read_json(question_path(qdir, number))


def pending_question(qdir):
    """La pregunta pendiente de `qdir` (la más antigua sin respuesta válida), o `None`.

    Una pregunta con una respuesta no válida sigue pendiente. Las preguntas ilegibles se saltan.
    """
    for identificador in list_ids(qdir):
        try:
            question = read_question(qdir, identificador)
        except (OSError, ValueError):
            continue
        if read_answer(qdir, identificador, question).state != VALID:
            return question
    return None


# --- validar una respuesta -----------------------------------------------------------------------


def _text_or_none(value, where):
    if value is None:
        return None
    if not isinstance(value, str):
        raise InvalidAnswer("%s: «text» tiene que ser un texto o null." % where)
    return value


def validate_answer(data, question):
    """Comprueba una respuesta (`dict` ya leído del JSON) contra su pregunta y la devuelve normalizada.

    Normalizada: `{schema_version, id, answered_at, answered_by, answers: [{question, selected, text}]}`,
    con `answered_by` en `file` si falta y `answered_at` en `None` si falta. Lanza `InvalidAnswer` con el
    motivo si:

    - no es un objeto, `schema_version` no es 1 o `id` no es el de la pregunta;
    - `answered_by` no es uno de los cuatro;
    - con `wait_expired`, `answers` no es `[]`; si no, `answers` no tiene una entrada por pregunta, en el
      mismo orden y con el mismo texto de `question`;
    - una entrada tiene `selected` que no son etiquetas de esa pregunta (o más de una si no es
      `multiSelect`), `text` que no es texto, o no tiene ni etiquetas ni texto con contenido.
    """
    if not isinstance(data, dict):
        raise InvalidAnswer("la respuesta tiene que ser un objeto JSON.")
    version = data.get("schema_version", out.SCHEMA_VERSION)
    if version != out.SCHEMA_VERSION or isinstance(version, bool):
        raise InvalidAnswer("schema_version %r no admitido (solo %d)." % (version, out.SCHEMA_VERSION))
    identificador = question.get("id")
    if data.get("id", identificador) != identificador:
        raise InvalidAnswer("el id %r no es el de la pregunta (%s)." % (data.get("id"), identificador))
    answered_by = data.get("answered_by")
    if answered_by is None:
        answered_by = FILE
    if answered_by not in ANSWERED_BY:
        raise InvalidAnswer("answered_by %r no es ninguno de %s." % (answered_by, ", ".join(ANSWERED_BY)))
    answered_at = data.get("answered_at")
    if answered_at is not None and not isinstance(answered_at, str):
        raise InvalidAnswer("answered_at tiene que ser un texto.")
    answers = data.get("answers")
    if not isinstance(answers, list):
        raise InvalidAnswer("falta «answers» (una lista).")
    preguntas = question.get("questions") or []
    normalized = []
    if answered_by == WAIT_EXPIRED:
        if answers:
            raise InvalidAnswer("con wait_expired «answers» tiene que ser [].")
    else:
        if len(answers) != len(preguntas):
            raise InvalidAnswer("hay %d respuestas y la pregunta tiene %d." % (len(answers), len(preguntas)))
        for n, (entrada, pregunta) in enumerate(zip(answers, preguntas), start=1):
            where = "respuesta %d" % n
            if not isinstance(entrada, dict):
                raise InvalidAnswer("%s: tiene que ser un objeto." % where)
            if entrada.get("question") != pregunta["question"]:
                raise InvalidAnswer("%s: «question» %r no es la pregunta %r." % (where, entrada.get("question"), pregunta["question"]))
            selected = entrada.get("selected")
            if selected is None:
                selected = []
            if not isinstance(selected, list) or not all(isinstance(s, str) for s in selected):
                raise InvalidAnswer("%s: «selected» tiene que ser una lista de textos." % where)
            etiquetas = [o["label"] for o in pregunta.get("options") or []]
            for s in selected:
                if s not in etiquetas:
                    raise InvalidAnswer("%s: %r no es una opción de la pregunta." % (where, s))
            if len(selected) > 1 and not pregunta.get("multiSelect"):
                raise InvalidAnswer("%s: la pregunta no admite varias opciones." % where)
            text = _text_or_none(entrada.get("text"), where)
            if not selected and not (text and text.strip()):
                raise InvalidAnswer("%s: ni opciones elegidas ni texto." % where)
            normalized.append({"question": pregunta["question"], "selected": list(selected), "text": text})
    return {
        "schema_version": out.SCHEMA_VERSION,
        "id": identificador,
        "answered_at": answered_at,
        "answered_by": answered_by,
        "answers": normalized,
    }


def build_answer(question, answers, answered_by, *, now=None):
    """La respuesta completa (ya validada) con lo que pone agent-sandbox: id, fecha y quién contesta.

    `answers`: la lista del contrato (`[{question, selected, text}]`; `selected` y `text` pueden faltar).
    Lanza `InvalidAnswer` si no vale.
    """
    return validate_answer({
        "schema_version": out.SCHEMA_VERSION, "id": question["id"], "answered_at": now or out.utc_now(),
        "answered_by": answered_by, "answers": answers,
    }, question)


def expired_answer(question, *, now=None):
    """La respuesta `wait_expired` (con `answers: []`) de una pregunta."""
    return build_answer(question, [], WAIT_EXPIRED, now=now)


def parse_answerer_output(text, question, *, now=None):
    """La respuesta de lo que escribió la orden de `--answerer` por stdout: `{"answers": [...]}`.

    Devuelve la respuesta completa con `answered_by: "answerer"`. Lanza `InvalidAnswer` si no es JSON,
    no es un objeto con `answers` o no casa con las preguntas.
    """
    try:
        data = json.loads(text)
    except ValueError as e:
        raise InvalidAnswer("el answerer no escribió un JSON válido (%s)." % e)
    if not isinstance(data, dict) or not isinstance(data.get("answers"), list):
        raise InvalidAnswer("el answerer tiene que escribir un objeto con «answers».")
    return build_answer(question, data["answers"], ANSWERER, now=now)


# --- leer una respuesta --------------------------------------------------------------------------


class AnswerRead:
    """Lo que hay en `NNN.answer.json`: `state` (`MISSING`, `VALID` o `INVALID`), `answer` (la respuesta
    normalizada si es válida), `reason` (por qué no vale, si no) y `signature` (`(mtime_ns, tamaño)` del
    fichero, para avisar una sola vez de cada fichero no válido)."""

    def __init__(self, state, answer=None, reason=None, signature=None):
        self.state = state
        self.answer = answer
        self.reason = reason
        self.signature = signature

    @property
    def answered_by(self):
        return self.answer["answered_by"] if self.answer else None

    def __repr__(self):
        return "AnswerRead(%s%s)" % (self.state, ", %s" % self.reason if self.reason else "")


def _check_text(raw, question):
    """`(respuesta normalizada, None)` o `(None, motivo)` del texto de un fichero de respuesta."""
    if not raw.strip():
        return None, "el fichero está vacío."
    try:
        data = json.loads(raw)
    except ValueError as e:
        return None, "JSON roto (%s)." % e
    try:
        return validate_answer(data, question), None
    except InvalidAnswer as e:
        return None, str(e)


def _read_file_checked(path, question):
    """`(AnswerRead)` del fichero `path` (que puede no existir)."""
    try:
        with open(path, "rb") as f:
            raw = f.read()
        st = os.stat(path)
    except FileNotFoundError:
        return AnswerRead(MISSING)
    except OSError as e:
        return AnswerRead(INVALID, reason="no se puede leer: %s." % (e.strerror or e))
    signature = (st.st_mtime_ns, st.st_size)
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        return AnswerRead(INVALID, reason="no es UTF-8.", signature=signature)
    answer, reason = _check_text(text, question)
    if answer is None:
        return AnswerRead(INVALID, reason=reason, signature=signature)
    return AnswerRead(VALID, answer=answer, signature=signature)


def read_answer(qdir, number, question=None):
    """Mira si `NNN.answer.json` existe y vale. No cambia nada.

    `question`: el contenido de la pregunta (si no, se lee `NNN.question.json`; si falta o no se lee,
    lanza `FileNotFoundError` o `ValueError`). Un temporal a medias no cuenta: solo se mira el nombre exacto.
    """
    if question is None:
        question = read_question(qdir, number)
    return _read_file_checked(answer_path(qdir, number), question)


# --- publicar sin pisar --------------------------------------------------------------------------


class PublishResult:
    """Cómo acabó `publish_answer`.

    - `state`: `WON` (la respuesta quedó escrita), `LOST` (ya estaba contestada: no se ha escrito nada) o
      `BLOCKED` (hay un fichero no válido demasiado reciente para apartarlo; reintentar más tarde).
    - `answer`: la respuesta que vale (la tuya si ganaste; la que había si perdiste y se pudo leer).
    - `reason`: el motivo, si `BLOCKED`.
    """

    def __init__(self, state, answer=None, reason=None):
        self.state = state
        self.answer = answer
        self.reason = reason

    @property
    def won(self):
        return self.state == WON

    @property
    def answered_by(self):
        return self.answer["answered_by"] if self.answer else None

    def __repr__(self):
        return "PublishResult(%s%s)" % (self.state, ", by %s" % self.answered_by if self.answer else "")


def _write_temp(qdir, final_name, content):
    tmp = os.path.join(qdir, ".%s.tmp-%d-%s" % (final_name, os.getpid(), secrets.token_hex(4)))
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o666)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
    except BaseException:
        _unlink(tmp)
        raise
    return tmp


def _unlink(path):
    try:
        os.unlink(path)
    except FileNotFoundError:
        pass


def _link_no_replace(tmp, final, content):
    """Deja `tmp` como `final` sin pisar nada: `True` si lo ha dejado, `False` si `final` ya existía."""
    try:
        os.link(tmp, final)
        return True
    except FileExistsError:
        return False
    except OSError as e:
        if e.errno not in _NO_LINK_ERRNOS:
            raise
    # Sin enlaces duros: creación exclusiva y escritura (no es atómica para quien lea justo entonces).
    try:
        fd = os.open(final, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o666)
    except FileExistsError:
        return False
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
    except BaseException:
        _unlink(final)
        raise
    return True


def quarantine_invalid(qdir, number, question=None, *, min_age_s=INVALID_GRACE_S):
    """Aparta un `NNN.answer.json` no válido y viejo a `NNN.answer.json.invalid-<azar>` para que no bloquee
    la pregunta. Devuelve la ruta del apartado, o `None` si no había nada que apartar (no existe, vale, o
    se modificó hace menos de `min_age_s` segundos y puede estar escribiéndose).

    Si al apartarlo resulta que lo que se movió era válido (alguien lo cambió en medio), lo devuelve a su sitio.
    """
    if question is None:
        question = read_question(qdir, number)
    final = answer_path(qdir, number)
    lectura = _read_file_checked(final, question)
    if lectura.state != INVALID:
        return None
    try:
        if time.time() - os.stat(final).st_mtime < min_age_s:
            return None
    except FileNotFoundError:
        return None
    apartado = "%s.invalid-%s" % (final, secrets.token_hex(3))
    try:
        os.rename(final, apartado)
    except FileNotFoundError:
        return None
    if _read_file_checked(apartado, question).state == VALID:
        # Era otro fichero, y bueno: vuelve a su sitio (si ya hay otro, el que gana es el nuevo).
        try:
            os.link(apartado, final)
        except OSError:
            pass
        _unlink(apartado)
        return None
    return apartado


def publish_answer(qdir, number, answer, question=None):
    """Publica `answer` como `NNN.answer.json` **sin pisar**: temporal + `os.link` + borrar el temporal.

    `answer` es la respuesta completa (de `build_answer`, `expired_answer`...); se valida contra la
    pregunta (si no vale, `InvalidAnswer` y no se escribe nada). Devuelve un `PublishResult`:

    - `WON`: la respuesta quedó escrita;
    - `LOST`: ya había una respuesta válida: no se escribe nada y `result.answer`/`answered_by` dicen cuál;
    - `BLOCKED`: había un fichero no válido y reciente (ver `quarantine_invalid`).

    Un fichero final no válido y viejo se aparta y se publica la respuesta. Seguro entre hilos y procesos.
    """
    if question is None:
        question = read_question(qdir, number)
    valid = validate_answer(answer, question)
    if valid["answered_at"] is None:
        valid["answered_at"] = out.utc_now()
    content = out.dump_json(valid).encode("utf-8")
    final = answer_path(qdir, number)
    tmp = _write_temp(qdir, os.path.basename(final), content)
    try:
        for _ in range(3):
            if _link_no_replace(tmp, final, content):
                return PublishResult(WON, valid)
            lectura = _read_file_checked(final, question)
            if lectura.state == VALID:
                return PublishResult(LOST, lectura.answer)
            if lectura.state == MISSING:
                continue  # desapareció entre medias: otra vuelta
            if quarantine_invalid(qdir, number, question) is None:
                again = _read_file_checked(final, question)
                if again.state == VALID:
                    return PublishResult(LOST, again.answer)
                if again.state == INVALID:
                    return PublishResult(BLOCKED, reason=again.reason)
        return PublishResult(BLOCKED, reason="no se pudo publicar la respuesta.")
    finally:
        _unlink(tmp)


# --- lo que recibe Claude ------------------------------------------------------------------------


def answer_text(entry):
    """El texto de una respuesta a una pregunta: las etiquetas separadas por `, ` o el texto libre
    (las dos cosas: `<etiquetas>, <texto>`)."""
    partes = list(entry.get("selected") or [])
    texto = entry.get("text")
    if isinstance(texto, str) and texto.strip():
        partes.append(texto.strip())
    return ", ".join(partes)


def claude_answers(answer):
    """`{"<question>": "<respuesta>"}` de una respuesta normalizada (lo de `updatedInput.answers`)."""
    return {entry["question"]: answer_text(entry) for entry in answer["answers"]}


def claude_response(tool_input, answer):
    """La respuesta interior a un `can_use_tool` de `AskUserQuestion`, para `claude.control_response`.

    - `wait_expired`: `claude.deny(WAIT_EXPIRED_MESSAGE)`;
    - si no: `claude.allow({**tool_input, "answers": {...}})`, partiendo de la entrada original.
    """
    if answer["answered_by"] == WAIT_EXPIRED:
        return claude.deny(claude.WAIT_EXPIRED_MESSAGE)
    return claude.allow({**(tool_input or {}), "answers": claude_answers(answer)})
