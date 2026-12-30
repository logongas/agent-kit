"""El registro de ejecuciones de la máquina: `busy`, huérfanas y la lista de las que están en marcha.

Cada `run` se apunta aquí al empezar y se quita al acabar, sea cual sea el estado. Es lo que usan `busy`
(una ejecución por carpeta de proyecto) y, en la fase 4, `status`, `stop` y `list`, porque la carpeta de
resultados puede estar en cualquier sitio.

Dónde (contrato, «Registro de la máquina»), bajo `${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/`
(`registry_dir()`):

- `registry.lock`: un cerrojo `fcntl.flock` exclusivo que se tiene mientras se comprueba `busy`, se apunta
  o se quita una ejecución y se limpian las huérfanas. Se suelta siempre (`with`), también con Ctrl+C; si
  el proceso muere, el sistema lo suelta.
- `runs/<sha1 de la ruta de output>.json`: una entrada por ejecución (`Entry`), escrita de forma atómica.

Uso en `run` (lo hace `cli.cmd_run`):

    with registry.claim(ctx) as claim:      # BusyError (código 6) si el proyecto está ocupado
        ...                                  # crea --output y lanza la ejecución
        claim.set_sandbox(vm.name)           # cuando se sabe el nombre de la VM (lo hace `Execution`)
    # al salir (o con claim.release(), idempotente) se quita la entrada

`claim` no toca `--output`. La entrada se apunta con `sandbox: null` (todavía no existe la VM) y
`set_sandbox` la actualiza bajo el mismo cerrojo.

Para las demás órdenes:

- `live_entries()`: coge el cerrojo, limpia las huérfanas y devuelve las entradas vivas (lo que necesitan
  `list` y `status`).
- `lock()`: el cerrojo, para quien tenga que hacer varias cosas seguidas. **No es reentrante** (cada
  `lock()` abre su propio descriptor y `flock` no deja a dos descriptores tenerlo a la vez, tampoco del
  mismo proceso): dentro de un `with lock()` solo se llama a funciones que no lo cojan (`load_entries`,
  `find_entry`, `remove_entry_locked`, `reap_orphans`, `cleanup_orphan`).
- `load_entries()`, `find_entry(output)`, `is_orphan(entry)`, `remove_entry(output)`.

Huérfanas: una entrada lo es si su vigilante (`watcher.pid` + `watcher.pid_start`) ya no vive.
`reap_orphans(entries)` las recorre y, por cada una, `finish_entry(entry)`: `cleanup_orphan` (borra la VM,
deja `result.json` con `infra_error` si no lo tenía y el `status.json` final; no lanza, devuelve un
`Cleanup`) y quita la entrada. Si el borrado de la VM falla por algo distinto de «no existe» (sbx caído)
la entrada se queda para reintentarlo, pero una huérfana nunca cuenta como viva: ni ocupa el proyecto
(`busy`) ni sale en `list`. `stop` usa `finish_entry(entry, "stopped", error)` cuando el vigilante no
responde.
"""

import contextlib
import fcntl
import hashlib
import os
import signal
import threading
from datetime import datetime, timezone
from dataclasses import dataclass, field
from types import SimpleNamespace
from typing import List, Optional

from . import console, output as out, result as result_mod, sbx, status as status_mod, vm as vm_mod
from .errors import BusyError

LOCK_NAME = "registry.lock"
RUNS_DIR = "runs"


# --- rutas -----------------------------------------------------------------------------------------


def registry_dir():
    """La carpeta del registro: `${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/`."""
    base = os.environ.get("XDG_STATE_HOME") or os.path.join(os.path.expanduser("~"), ".local", "state")
    return os.path.join(base, "agent-sandbox")


def lock_path():
    return os.path.join(registry_dir(), LOCK_NAME)


def runs_dir():
    return os.path.join(registry_dir(), RUNS_DIR)


def entry_id(output):
    """El nombre (sin `.json`) de la entrada de una ejecución: el sha1 de la ruta de su carpeta de resultados."""
    return hashlib.sha1(os.fspath(output).encode("utf-8", "surrogateescape")).hexdigest()


def entry_path(output):
    return os.path.join(runs_dir(), entry_id(output) + ".json")


def _real(path):
    return os.path.realpath(os.path.abspath(path))


# --- las entradas ----------------------------------------------------------------------------------


@dataclass
class Entry:
    """Una ejecución apuntada en el registro (el JSON de `runs/<id>.json`)."""

    output: str
    project: str
    agent: str
    sandbox: Optional[str]
    watcher: dict = field(default_factory=dict)  # {"pid": int, "pid_start": int | None}
    started_at: str = ""

    @property
    def pid(self):
        return self.watcher.get("pid")

    @property
    def pid_start(self):
        return self.watcher.get("pid_start")

    @property
    def path(self):
        return entry_path(self.output)

    def to_dict(self):
        return {
            "output": self.output, "project": self.project, "agent": self.agent, "sandbox": self.sandbox,
            "watcher": {"pid": self.pid, "pid_start": self.pid_start}, "started_at": self.started_at,
        }

    @classmethod
    def from_dict(cls, data):
        """La entrada de un JSON ya leído, o `ValueError` si no es una entrada (faltan campos o son de otro tipo)."""
        if not isinstance(data, dict):
            raise ValueError("no es un objeto")
        watcher = data.get("watcher")
        if not isinstance(watcher, dict) or not isinstance(watcher.get("pid"), int) or isinstance(watcher.get("pid"), bool):
            raise ValueError("watcher.pid no es un entero")
        for campo in ("output", "project"):
            if not isinstance(data.get(campo), str) or not data[campo]:
                raise ValueError("falta «%s»" % campo)
        sandbox = data.get("sandbox")
        if sandbox is not None and not isinstance(sandbox, str):
            raise ValueError("sandbox no es un texto")
        pid_start = watcher.get("pid_start")
        return cls(
            output=data["output"], project=data["project"], agent=str(data.get("agent") or ""), sandbox=sandbox,
            watcher={"pid": watcher["pid"], "pid_start": pid_start if isinstance(pid_start, int) else None},
            started_at=str(data.get("started_at") or ""),
        )


def _write_entry(entry):
    os.makedirs(runs_dir(), exist_ok=True)
    out.write_json_atomic(entry.path, entry.to_dict())


def load_entries(*, purge=True):
    """Todas las entradas del registro, por `started_at` y `output`. No limpia huérfanas.

    Una entrada ilegible (JSON roto o sin los campos) se quita: nadie puede estar escribiéndola (las
    escrituras son atómicas) y bloquearía la lista para siempre (con `purge=False`, solo se salta). Los
    temporales (`.…tmp-…`) se saltan. Sin la carpeta, no hay entradas. Se puede llamar sin el cerrojo (lectura de
    ficheros completos), pero quien decida algo con ellas lo tiene que hacer con él.
    """
    try:
        nombres = os.listdir(runs_dir())
    except FileNotFoundError:
        return []
    entradas = []
    for nombre in sorted(nombres):
        if nombre.startswith(".") or not nombre.endswith(".json"):
            continue
        ruta = os.path.join(runs_dir(), nombre)
        try:
            entradas.append(Entry.from_dict(out.read_json(ruta)))
        except FileNotFoundError:
            continue  # otro proceso la acaba de quitar
        except (OSError, ValueError):  # json.JSONDecodeError y UnicodeDecodeError son ValueError
            if purge:
                with contextlib.suppress(OSError):
                    os.unlink(ruta)
    entradas.sort(key=lambda e: (e.started_at, e.output))
    return entradas


def find_entry(output):
    """La entrada de la ejecución con esa carpeta de resultados (la ruta se resuelve con realpath), o `None`."""
    ruta = entry_path(_real(output))
    try:
        return Entry.from_dict(out.read_json(ruta))
    except (OSError, ValueError):
        return None


def remove_entry_locked(output):
    """Quita la entrada (con el cerrojo ya cogido). No pasa nada si no estaba."""
    with contextlib.suppress(FileNotFoundError):
        os.unlink(entry_path(output))


def remove_entry(output):
    """Quita la entrada de esa ejecución, bajo el cerrojo."""
    with lock():
        remove_entry_locked(output)


# --- el cerrojo ------------------------------------------------------------------------------------


@contextlib.contextmanager
def lock():
    """El cerrojo exclusivo del registro (`flock` sobre `registry.lock`; bloquea hasta tenerlo). Se suelta
    al salir, también con una excepción o un `KeyboardInterrupt`. No es reentrante (ver el módulo)."""
    os.makedirs(registry_dir(), exist_ok=True)
    fd = os.open(lock_path(), os.O_RDWR | os.O_CREAT, 0o666)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)  # cerrar el descriptor suelta el cerrojo


# --- huérfanas -------------------------------------------------------------------------------------


def _proc_state(pid):
    """La letra de estado (`R`, `S`, `Z`...) de `/proc/<pid>/stat`, o `None` si no existe o no se lee."""
    try:
        with open("/proc/%d/stat" % pid, encoding="utf-8", errors="replace") as f:
            texto = f.read()
    except OSError:
        return None
    campos = texto[texto.rfind(")") + 1:].split()
    return campos[0] if campos else None


def watcher_alive(pid, pid_start):
    """¿Sigue vivo el proceso que vigila la ejecución? Es el mismo si tiene ese pid **y** ese `pid_start`
    (el pid solo no basta: se reutiliza). Un zombi (muerto que su padre no ha recogido) no está vivo.
    Si la entrada no trae `pid_start` (no se pudo leer `/proc` al apuntarla), solo se mira el pid."""
    if not isinstance(pid, int) or pid <= 0:
        return False
    if pid_start is not None:
        actual = status_mod.proc_start(pid)
        if actual is None or actual != pid_start:
            return False
    else:
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return False
        except PermissionError:
            pass  # existe, es de otro usuario
        except OSError:
            return False
    return _proc_state(pid) != "Z"


def is_orphan(entry):
    """¿Es huérfana la entrada? Sí si su vigilante (`watcher.pid` y `watcher.pid_start`) ya no vive."""
    return not watcher_alive(entry.pid, entry.pid_start)


ORPHAN_ERROR = (
    "La ejecución quedó huérfana: el vigilante (pid %s) murió sin acabarla (se cerró la terminal, se "
    "reinició la máquina...)."
)


@dataclass
class Cleanup:
    """Lo que hizo `cleanup_orphan` con una ejecución.

    - `state`: el estado final que quedó (el del `result.json` que ya había, o el pedido);
    - `result_written`: si ha escrito `result.json` (no lo hace si ya existía ni si `--output` no existe);
    - `output_found`: si la carpeta de resultados existe;
    - `vm_deleted`: si la VM se ha borrado (o no había ninguna que borrar);
    - `keep_entry`: el borrado de la VM ha fallado por algo distinto de «no existe»: la entrada se queda
      para reintentarlo (ver `cleanup_orphan`);
    - `warnings`: los avisos (también se han escrito por stderr).
    """

    state: str
    result_written: bool = False
    output_found: bool = True
    vm_deleted: bool = True
    keep_entry: bool = False
    warnings: List[str] = field(default_factory=list)

    def warn(self, text):
        self.warnings.append(text)
        console.say("Aviso: %s" % text)


def _read_json_or_none(path):
    try:
        data = out.read_json(path)
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def _parse_iso(text):
    try:
        return datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def _duration_ms(started_at, finished_at):
    inicio, fin = _parse_iso(started_at), _parse_iso(finished_at)
    if inicio is None or fin is None:
        return None
    return max(0, int(round((fin - inicio).total_seconds() * 1000)))


def _count_questions(output):
    try:
        return sum(1 for n in os.listdir(os.path.join(output, "questions")) if n.endswith(".question.json"))
    except OSError:
        return 0


def _destroy_sandbox(name, cleanup):
    """Borra la VM `name` (sus reglas de red y `rm --force`, lo que ya hace `Vm.destroy`). No lanza: un
    fallo se avisa y deja `keep_entry`. Un sandbox que ya no existe no es un fallo (`sbx.rm` es idempotente)."""
    if not name:
        return
    if not name.startswith(vm_mod.NAME_PREFIX):  # un nombre raro (entrada o status.json estropeados): no se toca
        cleanup.warn("la ejecución dice que su VM es «%s», que no es de agent-sandbox: no se borra." % name)
        return
    try:
        vm_mod.Vm.adopt(name).destroy()
    except sbx.SbxError as e:
        cleanup.vm_deleted = False
        cleanup.keep_entry = True
        cleanup.warn("no se ha podido borrar la VM %s de una ejecución huérfana: %s" % (name, e))
    except Exception as e:  # no debe salir de aquí: pasa lo que pase, el resto de la limpieza sigue
        cleanup.vm_deleted = False
        cleanup.keep_entry = True
        cleanup.warn("no se ha podido borrar la VM %s de una ejecución huérfana: %s: %s" % (name, type(e).__name__, e))


def cleanup_orphan(entry, state=status_mod.INFRA_ERROR, error=None, *, now=None):
    """Cierra una ejecución cuyo vigilante ya no está, **con el cerrojo cogido** (no lo toma). Devuelve un
    `Cleanup`. **No lanza** (salvo `ValueError` si `state` no es un estado final): lo que falla se avisa
    por stderr y se sigue. **No quita la entrada**: eso lo hace `finish_entry` (y `reap_orphans`).

    1. `sbx rm --force` de su sandbox (el de la entrada o, si no lo tenía, el de `status.json`), con sus
       reglas de red (`Vm.destroy`). Si no existe, no pasa nada; si no hay sandbox (la ejecución murió
       antes de crear la VM), tampoco. Si el borrado falla por otra cosa (sbx caído...) se avisa y se pide
       dejar la entrada (`keep_entry`) para reintentarlo la próxima vez. Una entrada así **no ocupa el
       proyecto ni sale como ejecución en marcha** (no es viva): solo se reintenta el borrado.
    2. Si `--output` existe y no tiene `result.json`, lo escribe (`build_result`/`write_result`) con
       `state` (por defecto `infra_error`) y `error` (por defecto: quedó huérfana, el vigilante murió sin
       acabar, más lo que se sepa: el último estado y la pregunta sin contestar). Salen de `status.json`
       y `request.json`: `started_at`, `host`, `agent`, `model_requested`, `project`; lo que no se sabe,
       `null`. Si ya había `result.json` no se pisa (el vigilante murió justo al acabar): vale su estado.
    3. Si `--output` existe, deja `status.json` con el estado final y `pending_question: null` (lo
       crea si no estaba). Si `--output` no existe (la ejecución murió antes de crearlo) no se crea nada.

    No hace falta escribir nada en `questions/` ni recoger el gasto: la VM ya no se puede recoger.
    Es idempotente: se puede repetir (p. ej. tras un borrado fallido) sin cambiar lo ya escrito.

    `stop` lo usa con `state="stopped"` y su propio `error`.
    """
    if state not in status_mod.EXIT_CODES:
        raise ValueError("estado final desconocido: %r" % (state,))
    ahora = now or out.utc_now()
    cleanup = Cleanup(state=state)
    output = entry.output
    status_path = os.path.join(output, out.STATUS)
    result_path = os.path.join(output, out.RESULT)
    cleanup.output_found = os.path.isdir(output)
    old_status = _read_json_or_none(status_path) if cleanup.output_found else None

    # 1. La VM.
    sandbox = entry.sandbox
    if not sandbox and old_status and isinstance(old_status.get("sandbox"), str):
        sandbox = old_status["sandbox"]
    _destroy_sandbox(sandbox, cleanup)

    if not cleanup.output_found:
        return cleanup

    # 2. result.json (sin pisar el que haya).
    try:
        result = _read_json_or_none(result_path) if os.path.exists(result_path) else None
        if result is not None and isinstance(result.get("status"), str) and result["status"] in status_mod.EXIT_CODES:
            cleanup.state = result["status"]
        else:
            _write_orphan_result(entry, old_status, state, error, ahora, cleanup)
    except Exception as e:
        cleanup.warn("no se ha podido escribir %s: %s" % (result_path, getattr(e, "strerror", None) or e))

    # 3. status.json con el estado final.
    try:
        _write_final_status(entry, old_status, cleanup.state, ahora)
    except Exception as e:
        cleanup.warn("no se ha podido escribir %s: %s" % (status_path, getattr(e, "strerror", None) or e))
    return cleanup


def _write_orphan_result(entry, old_status, state, error, ahora, cleanup):
    output = entry.output
    request = _read_json_or_none(os.path.join(output, out.REQUEST)) or {}
    old_status = old_status or {}
    watcher = old_status.get("watcher") if isinstance(old_status.get("watcher"), dict) else {}
    started_at = old_status.get("started_at") if isinstance(old_status.get("started_at"), str) else None
    started_at = started_at or entry.started_at or None
    if error is None:
        error = ORPHAN_ERROR % entry.pid
        ultimo = old_status.get("state")
        if isinstance(ultimo, str):
            pregunta = old_status.get("pending_question")
            sin_contestar = " (pregunta %s sin contestar)" % pregunta if pregunta else ""
            error += " Último estado conocido: %s%s." % (ultimo, sin_contestar)
        if not cleanup.vm_deleted:
            error += " No se pudo borrar su VM (%s): bórrala con «sbx rm --force %s»." % (
                entry.sandbox or old_status.get("sandbox"), entry.sandbox or old_status.get("sandbox"))

    def texto(valor, defecto=None):
        return valor if isinstance(valor, str) and valor else defecto

    ctx = SimpleNamespace(
        output=output, agent=texto(request.get("agent"), entry.agent or None),
        model=texto(request.get("model")), project=texto(request.get("project"), entry.project),
        terminal=request.get("terminal") is True,
    )
    try:
        sbx_version = sbx.version()
    except Exception:
        sbx_version = None
    comunes = dict(
        estado=state, error=error, started_at=started_at, finished_at=ahora,
        duration_ms=_duration_ms(started_at, ahora), sbx_version=sbx_version, host=texto(watcher.get("host")),
    )
    if request.get("kind") == "exec" or entry.agent == "exec":
        data = result_mod.build_exec_result(ctx, **comunes)
    else:
        data = result_mod.build_result(ctx, questions=_count_questions(output), waiting_ms=None, **comunes)
    result_mod.write_result(ctx, data)
    cleanup.result_written = True


def _write_final_status(entry, old_status, state, ahora):
    path = os.path.join(entry.output, out.STATUS)
    if old_status is not None:
        data = dict(old_status)
        data.pop("schema_version", None)
        if data.get("state") == state and data.get("pending_question") is None:
            return  # ya está así (otra limpieza, o el propio vigilante): no se toca
    else:
        data = {
            "state": state, "updated_at": ahora, "started_at": entry.started_at or None, "agent": entry.agent or None, "project": entry.project,
            "output": entry.output, "sandbox": entry.sandbox,
            "watcher": {"pid": entry.pid, "pid_start": entry.pid_start, "host": None}, "pending_question": None,
        }
    data.update({"state": state, "updated_at": ahora, "pending_question": None})
    out.write_json_atomic(path, data)


def finish_entry(entry, state=status_mod.INFRA_ERROR, error=None, *, now=None):
    """`cleanup_orphan` y quitar la entrada del registro (con el cerrojo cogido), salvo que el borrado de la
    VM haya fallado (`Cleanup.keep_entry`: se reintentará). Devuelve el `Cleanup`. Es lo que usan
    `reap_orphans` y `stop`."""
    cleanup = cleanup_orphan(entry, state, error, now=now)
    if not getattr(cleanup, "keep_entry", False):
        remove_entry_locked(entry.output)
    return cleanup


def reap_orphans(entries):
    """Limpia las huérfanas de `entries` (con el cerrojo cogido): por cada una, `finish_entry` (`cleanup_orphan`
    y quitar su entrada, salvo que no se haya podido borrar su VM: se queda para reintentarlo, pero no cuenta
    como viva). Devuelve las que siguen vivas, en el mismo orden."""
    vivas = []
    for entry in entries:
        if is_orphan(entry):
            finish_entry(entry)
        else:
            vivas.append(entry)
    return vivas


def live_entries():
    """Las ejecuciones en marcha: coge el cerrojo, limpia las huérfanas y devuelve las entradas vivas."""
    with lock():
        return reap_orphans(load_entries())


# --- busy ------------------------------------------------------------------------------------------


def projects_overlap(a, b):
    """¿Son la misma carpeta, o una contiene a la otra? Rutas ya reales; se compara por componentes
    (`/a/foo` no contiene `/a/foobar`)."""
    a, b = _real(a), _real(b)
    try:
        return os.path.commonpath([a, b]) in (a, b)
    except ValueError:  # mezcla de rutas absolutas y relativas, o unidades distintas
        return False


def busy_message(entry, ctx):
    """El texto de `busy` para la ejecución `entry` que ocupa el sitio de `ctx`."""
    if _real(entry.output) == _real(ctx.output):
        motivo = "Ya hay una ejecución con esa misma carpeta de resultados"
    else:
        motivo = "Ya hay una ejecución en marcha en este proyecto"
    texto = "%s: resultados en «%s», proyecto «%s»" % (motivo, entry.output, entry.project)
    if _real(entry.project) != _real(ctx.project):
        texto += " (se solapa con «%s»: una carpeta contiene a la otra)" % ctx.project
    if entry.started_at:
        texto += ", desde %s" % entry.started_at
    return texto + ". Espera a que acabe, páralo con «agent-sandbox.sh stop %s» o usa otra carpeta (un worktree)." % entry.output


@contextlib.contextmanager
def stop_signals_as_interrupt():
    """Mientras dure, un SIGTERM o un SIGHUP (cerrar la ventana) lanza `KeyboardInterrupt` (como un Ctrl+C) en vez de matar el proceso
    de golpe: así los `with` y `finally` (el cerrojo, la entrada del registro) se ejecutan. Solo en el hilo
    principal; en otro no hace nada. Deja el manejador como estaba."""
    if threading.current_thread() is not threading.main_thread():
        yield
        return

    recibidas = []

    def manejador(signum, frame):
        nombre = signal.Signals(signum).name
        repetida = nombre == "SIGHUP" and bool(recibidas)  # cerrar una ventana puede mandar más de uno
        recibidas.append(nombre)
        if not repetida:
            raise KeyboardInterrupt(nombre)

    previos = {signal.SIGTERM: signal.signal(signal.SIGTERM, manejador)}
    try:
        # Con `nohup`, SIGHUP se ignora y así se queda; en Windows no existe.
        if hasattr(signal, "SIGHUP") and signal.getsignal(signal.SIGHUP) != signal.SIG_IGN:
            previos[signal.SIGHUP] = signal.signal(signal.SIGHUP, manejador)
        yield
    finally:
        for senal, previo in previos.items():
            signal.signal(senal, previo)


class Claim:
    """La entrada de una ejecución en el registro. Sirve de gestor de contexto: al salir se quita."""

    def __init__(self, entry):
        self.entry = entry
        self.released = False

    @property
    def sandbox(self):
        return self.entry.sandbox

    def set_sandbox(self, name):
        """Apunta el nombre de la VM (la entrada se escribió con `null`). Bajo el cerrojo y de forma atómica.
        No hace nada si ya es ese, si ya se soltó la entrada o si otro proceso la quitó."""
        if self.released or name == self.entry.sandbox:
            return
        with lock():
            if not os.path.exists(self.entry.path):
                return
            self.entry.sandbox = name
            _write_entry(self.entry)

    def release(self):
        """Quita la entrada del registro. Idempotente y **no lanza**: un fallo solo se avisa (la entrada,
        si queda, la limpiará como huérfana quien venga después)."""
        if self.released:
            return
        self.released = True
        try:
            remove_entry(self.entry.output)
        except OSError as e:
            console.say("Aviso: no se pudo quitar la ejecución del registro: %s" % (e.strerror or e))

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.release()
        return False


def claim(ctx, *, watcher=None, now=None):
    """Apunta la ejecución de `ctx` (un `RunContext` ya validado) en el registro, o `BusyError`.

    Bajo el cerrojo: limpia las huérfanas; si alguna entrada tiene el mismo proyecto, uno que lo contiene
    o uno dentro de él (o la misma carpeta de resultados), suelta el cerrojo y lanza `BusyError`; si no,
    apunta la nueva (`sandbox: null`) y suelta. No toca `ctx.output`. Si algo la corta (Ctrl+C incluido)
    no deja entrada. Devuelve un `Claim`.

    `watcher` (`{"pid", "pid_start"}`) y `now` son para los tests; por defecto, este proceso y la hora actual.
    """
    if watcher is None:
        info = status_mod.watcher_info()
        watcher = {"pid": info["pid"], "pid_start": info["pid_start"]}
    entry = Entry(
        output=ctx.output, project=ctx.project, agent=ctx.agent, sandbox=None,
        watcher={"pid": watcher["pid"], "pid_start": watcher["pid_start"]}, started_at=now or out.utc_now(),
    )
    with lock():
        for otra in reap_orphans(load_entries()):
            if _real(otra.output) == _real(entry.output) or projects_overlap(otra.project, entry.project):
                raise BusyError(busy_message(otra, ctx), otra)
        try:
            _write_entry(entry)
        except BaseException:
            remove_entry_locked(entry.output)
            raise
    return Claim(entry)
