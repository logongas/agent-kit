"""La carpeta de resultados: escritura atómica de ficheros y JSON del contrato, y su creación.

Reglas comunes del contrato (agents_wiki/agent-sandbox/contrato.md): todo JSON lleva `schema_version`
(entero) como primer campo, `indent=2`, UTF-8 y `ensure_ascii=False`, y se escribe de forma atómica
(un temporal en la misma carpeta y `os.replace`). Las fechas son ISO 8601 en UTC con `Z` y segundos.
Lo usan `request.json`, `status.json`, `result.json`, las preguntas... (las respuestas se publican
sin pisar, con otra función, en la fase 3).
"""

import json
import os
import secrets
import threading
from datetime import datetime, timezone

from .errors import UsageError

SCHEMA_VERSION = 1

REQUEST = "request.json"
PROMPT = "prompt.md"
STATUS = "status.json"
RESULT = "result.json"
PROGRESS = "progress.log"
CHANGES_PATCH = "changes.patch"
TRANSCRIPT = "transcript.jsonl"
NATIVE_DIR = "native"
CLAUDE_STREAM = "claude-stream.jsonl"  # dentro de native/: la salida de `claude -p`, línea por línea
CLAUDE_STDERR = "claude-stderr.log"  # dentro de native/: lo que escribe claude por stderr
OPENCODE_EVENTS = "opencode-events.jsonl"  # dentro de native/: los eventos de `GET /api/event` de OpenCode, uno por línea
OPENCODE_EXPORT = "opencode-export.json"  # dentro de native/: el export de la sesión principal (`opencode-export-<id>.json` las hijas)
OPENCODE_MESSAGES = "opencode-messages.json"  # dentro de native/: sus mensajes (`opencode-messages-<id>.json` las hijas)
OPENCODE_SERVER_LOG = "opencode-server.log"  # dentro de native/: lo que escribe `opencode serve` (sin la contraseña)


def utc_now():
    """La fecha actual como texto ISO 8601 en UTC con `Z` y segundos (`2026-12-12T14:40:35Z`)."""
    return iso_utc(datetime.now(timezone.utc))


def iso_utc(moment):
    """Un `datetime` (con zona) como `2026-12-12T14:40:35Z`."""
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def with_schema_version(data):
    """Copia de `data` con `schema_version` como primer campo (sin tocar el resto del orden)."""
    resto = {k: v for k, v in data.items() if k != "schema_version"}
    return {"schema_version": SCHEMA_VERSION, **resto}


def write_bytes_atomic(path, content):
    """Escribe `content` (bytes) en `path` sin que nadie lo lea a medias: temporal + `os.replace`.

    El temporal está en la misma carpeta (mismo sistema de ficheros) y se borra si algo falla. El
    fichero final queda con los permisos normales (según el umask), no con los de un temporal.
    """
    path = os.fspath(path)
    carpeta, nombre = os.path.split(path)
    tmp = os.path.join(carpeta, ".%s.tmp-%d-%s" % (nombre, os.getpid(), secrets.token_hex(4)))
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o666)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except FileNotFoundError:
            pass
        raise


def write_text_atomic(path, text):
    """Como `write_bytes_atomic`, con texto en UTF-8 tal cual (sin traducir saltos de línea)."""
    write_bytes_atomic(path, text.encode("utf-8"))


def dump_json(data):
    """El JSON del contrato como texto: `schema_version` primero, `indent=2`, sin escapar Unicode, y un salto final."""
    return json.dumps(with_schema_version(data), indent=2, ensure_ascii=False) + "\n"


def write_json_atomic(path, data):
    """Escribe `data` (un dict) como JSON del contrato, de forma atómica."""
    write_text_atomic(path, dump_json(data))


def read_json(path):
    """Lee un JSON de la carpeta de resultados."""
    with open(path, encoding="utf-8") as f:
        return json.load(f)


class AppendLog:
    """Un fichero de texto al que se añaden líneas, vaciando a disco en cada una (UTF-8).

    Para `progress.log` y los ficheros de `native/`: quien lo lea mientras la ejecución corre (otro
    `tail -f`, `status`...) ve cada línea al momento. Seguro entre hilos. `write_line` añade el
    salto de línea si falta, y no hace nada una vez cerrado.
    """

    def __init__(self, path):
        self.path = os.fspath(path)
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        self._f = open(self.path, "a", encoding="utf-8", newline="")
        self._lock = threading.Lock()

    def write_line(self, line):
        if not line.endswith("\n"):
            line += "\n"
        with self._lock:
            if self._f is None:
                return
            self._f.write(line)
            self._f.flush()

    def close(self):
        with self._lock:
            if self._f is not None:
                self._f.close()
                self._f = None


def check_output_free(output):
    """Comprueba que `output` (ruta ya absoluta) no existe o es una carpeta vacía; si no, `UsageError`.

    No toca nada. Así nunca se mezclan dos ejecuciones.
    """
    if not os.path.lexists(output):
        return
    if not os.path.isdir(output):
        raise UsageError("--output «%s» existe y no es una carpeta." % output)
    try:
        vacia = not os.listdir(output)
    except OSError as e:
        raise UsageError("No se puede leer la carpeta de --output «%s»: %s." % (output, e.strerror or e))
    if not vacia:
        raise UsageError(
            "La carpeta de --output «%s» no está vacía: tiene que no existir o estar vacía, "
            "para no mezclar dos ejecuciones." % output
        )


def create_output(output):
    """Crea la carpeta de resultados (y las que falten hasta ella) tras comprobar que está libre.

    `output` va absoluta y con realpath. Un fallo del sistema al crearla es un `UsageError`: la
    ruta no sirve.
    """
    check_output_free(output)
    try:
        os.makedirs(output, exist_ok=True)
    except OSError as e:
        raise UsageError("No se puede crear la carpeta de --output «%s»: %s." % (output, e.strerror or e))
    return output


def write_request(output, request):
    """Escribe `request.json` en la carpeta de resultados."""
    write_json_atomic(os.path.join(output, REQUEST), request)


def write_prompt(output, prompt_bytes):
    """Escribe `prompt.md`: el prompt tal cual (bytes), de forma atómica."""
    write_bytes_atomic(os.path.join(output, PROMPT), prompt_bytes)
