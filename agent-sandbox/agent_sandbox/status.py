"""`status.json`: el estado en vivo de una ejecución (formato en el contrato).

    st = Status(ctx, sandbox="agent-sandbox-x-3fa9c1")
    st.update(RUNNING)                                   # lo escribe (atómico) con `updated_at` nuevo
    st.update(WAITING_ANSWER, pending_question="001")    # fase 3
    st.update("completed")                               # al acabar, `pending_question` vuelve a null

`watcher` identifica al proceso que vigila la ejecución: su `pid`, su `pid_start` (el campo 22 de
`/proc/<pid>/stat`, el inicio del proceso en ticks: con el pid identifica al proceso aunque el pid se
reutilice) y el `host`. Es lo que usan `status`, `stop` y el registro (fase 4) para saber si el
vigilante sigue vivo.
"""

import os
import socket
import threading

from . import output as out
from .errors import UsageError

# Estados que solo viven en status.json.
RUNNING = "running"
WAITING_ANSWER = "waiting_answer"

# Estados finales (los de `result.json`) y el código de salida de cada uno: la tabla de la especificación.
COMPLETED = "completed"
FAILED = "failed"
TIMEOUT = "timeout"
STOPPED = "stopped"
INFRA_ERROR = "infra_error"
QUOTA_EXHAUSTED = "quota_exhausted"
EXIT_CODES = {
    COMPLETED: 0, FAILED: 1, TIMEOUT: 3, STOPPED: 4, INFRA_ERROR: 5, QUOTA_EXHAUSTED: 7,
}


def load_status(output):
    """El `status.json` de una carpeta de resultados (un dict), para las órdenes que reciben `<dir>`.

    Si `output` no existe, no es una carpeta o no tiene un `status.json` válido (JSON legible, un objeto con
    `schema_version` y `state`), lanza `UsageError`: no es una carpeta de resultados de agent-sandbox.
    """
    output = os.fspath(output)
    no_es = "«%s» no es una carpeta de resultados de agent-sandbox" % output
    if not os.path.isdir(output):
        raise UsageError("%s (no existe o no es una carpeta)." % no_es)
    try:
        data = out.read_json(os.path.join(output, out.STATUS))
    except FileNotFoundError:
        raise UsageError("%s (no tiene %s)." % (no_es, out.STATUS))
    except (OSError, ValueError):  # ilegible, JSON roto o no UTF-8
        raise UsageError("%s (%s no se puede leer)." % (no_es, out.STATUS))
    if not isinstance(data, dict) or "schema_version" not in data or not isinstance(data.get("state"), str):
        raise UsageError("%s (%s no es válido)." % (no_es, out.STATUS))
    return data


def parse_proc_stat_start(text):
    """El campo 22 (`starttime`, en ticks) de un `/proc/<pid>/stat` ya leído, o `None` si no se entiende.

    El nombre del proceso (campo 2) va entre paréntesis y puede llevar espacios y paréntesis, así que
    se busca el **último** `)`: lo que sigue son los campos 3 en adelante separados por espacios.
    """
    fin = text.rfind(")")
    if fin < 0:
        return None
    campos = text[fin + 1:].split()
    # campos[0] es el campo 3 (state): el 22 es campos[19].
    if len(campos) < 20:
        return None
    try:
        return int(campos[19])
    except ValueError:
        return None


def proc_start(pid=None):
    """El `pid_start` de un proceso (por defecto, este) o `None` si no existe o no se puede leer."""
    pid = os.getpid() if pid is None else pid
    try:
        with open("/proc/%d/stat" % pid, encoding="utf-8", errors="replace") as f:
            return parse_proc_stat_start(f.read())
    except OSError:
        return None


def watcher_info(pid=None):
    """El campo `watcher` de `status.json` para un proceso (por defecto, este)."""
    pid = os.getpid() if pid is None else pid
    return {"pid": pid, "pid_start": proc_start(pid), "host": socket.gethostname()}


class Status:
    """El `status.json` de una ejecución. `update()` lo reescribe entero; se puede llamar desde cualquier hilo."""

    def __init__(self, ctx, sandbox, *, started_at=None, watcher=None):
        self.ctx = ctx
        self.sandbox = sandbox
        self.started_at = started_at or out.utc_now()
        self.watcher = watcher or watcher_info()
        self.state = None
        self.pending_question = None
        self._lock = threading.Lock()

    @property
    def path(self):
        return self.ctx.path(out.STATUS)

    def data(self):
        """El contenido de `status.json` ahora mismo (sin `updated_at`, que pone `update`)."""
        return {
            "state": self.state,
            "updated_at": None,
            "started_at": self.started_at,
            "agent": self.ctx.agent,
            "project": self.ctx.project,
            "output": self.ctx.output,
            "sandbox": self.sandbox,
            "watcher": dict(self.watcher),
            "pending_question": self.pending_question,
        }

    def update(self, state, *, pending_question=None):
        """Pasa a `state` (con la pregunta pendiente, si la hay) y escribe `status.json`. Devuelve lo escrito."""
        with self._lock:
            self.state = state
            self.pending_question = pending_question
            data = self.data()
            data["updated_at"] = out.utc_now()
            out.write_json_atomic(self.path, data)
            return data
