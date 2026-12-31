"""Cliente de sbx (Docker Sandboxes): crear, ejecutar, políticas, secretos, plantillas y borrar.

Toda orden se lanza como `sbx --no-input ...`, con la entrada estándar en /dev/null
(salvo `exec` interactivo) y un límite de 5 minutos en el host (`CMD_LIMIT`). Las órdenes que
confirman llevan `--force`.

Cualquier fallo de sbx (no poder lanzarlo, un código distinto de 0, pasar el límite, una salida
que no se entiende) es una `SbxError`; quien llama la convierte en `infra_error` (código 5).

Matar `sbx exec` en el host no mata la orden de dentro: el límite de tiempo de lo que corre en la
VM hay que ponerlo dentro (`timeout <s> ...`), y `rm` es lo que acaba con ella.

Los formatos de sbx que se esperan son los que imita el sbx falso de los tests (agent-sandbox/tests/fakes/sbx).
"""

import json
import re
import signal
import subprocess

# Límite de las órdenes cortas en el host, en segundos.
CMD_LIMIT = 300

# Código con el que sbx dice que no ha podido lanzar la orden de `exec` (p. ej. el sandbox no existe).
EXEC_NOT_LAUNCHED = 125


class SbxError(Exception):
    """Ha fallado sbx. Acaba en `infra_error` (5).

    `command` es la orden (lista de argumentos tras `sbx`), `returncode` su código y `stderr` lo que
    escribió por el error, si se conocen.
    """

    def __init__(self, message, *, command=None, returncode=None, stderr=""):
        super().__init__(message)
        self.command = command
        self.returncode = returncode
        self.stderr = stderr


def _full(args):
    return ["sbx", "--no-input", *args]


def _text(value):
    if isinstance(value, bytes):
        return value.decode("utf-8", "replace")
    return value or ""


def _fallo(args, returncode, stderr):
    detalle = _text(stderr).strip()
    mensaje = "sbx %s ha fallado con el código %s" % (" ".join(args), returncode)
    if detalle:
        mensaje += ": " + detalle
    return SbxError(mensaje, command=list(args), returncode=returncode, stderr=_text(stderr))


def run(args, *, stdin=None, timeout=CMD_LIMIT, text=True, check=True):
    """Lanza `sbx --no-input <args>` y espera. Devuelve el `CompletedProcess` (salida capturada).

    `stdin` son los datos de la entrada (str o bytes; sin ellos, /dev/null). Con `check` (por
    defecto) un código distinto de 0 es una `SbxError`; sin él se devuelve y decide quien llama.
    Siempre es `SbxError`: no encontrar sbx y pasar `timeout` segundos.
    """
    # En su propia sesión: el Ctrl+C de la terminal no llega a sbx (p. ej. a un `rm` en marcha), lo
    # gestiona agent-sandbox. Si Python se interrumpe, `subprocess.run` mata a sbx.
    kwargs = {"capture_output": True, "timeout": timeout, "start_new_session": True}
    if stdin is None:
        kwargs["stdin"] = subprocess.DEVNULL
    else:
        kwargs["input"] = stdin.encode("utf-8") if isinstance(stdin, str) else stdin
    try:
        proc = subprocess.run(_full(args), **kwargs)
    except FileNotFoundError as e:
        raise SbxError("No se encuentra sbx en el PATH.", command=list(args)) from e
    except subprocess.TimeoutExpired as e:
        raise SbxError(
            "sbx %s ha pasado el límite de %s s." % (" ".join(args), timeout), command=list(args)
        ) from e
    except OSError as e:
        raise SbxError("No se puede lanzar sbx: %s" % e, command=list(args)) from e
    if check and proc.returncode != 0:
        raise _fallo(args, proc.returncode, proc.stderr)
    if text:
        proc.stdout = _text(proc.stdout)
        proc.stderr = _text(proc.stderr)
    return proc


def _json(args, descripcion):
    proc = run(args)
    salida = proc.stdout.strip()
    if not salida:
        return None
    try:
        return json.loads(salida)
    except ValueError as e:
        raise SbxError(
            "No se entiende la salida de %s: %s" % (descripcion, e), command=list(args)
        ) from e


def version():
    """La versión de sbx, p. ej. `v0.55.0`."""
    proc = run(["version"])
    m = re.search(r"\bv?\d+\.\d+\.\d+\S*", proc.stdout)
    return m.group(0) if m else proc.stdout.strip()


def ls():
    """Los sandboxes de `sbx ls --json`: lista de dicts (`name`, `status`, `mounts`, `workspaces`...)."""
    datos = _json(["ls", "--json"], "sbx ls --json")
    if datos is None:
        return []
    if not isinstance(datos, list):
        raise SbxError("sbx ls --json no ha dado una lista.", command=["ls", "--json"])
    return datos


def exists(name):
    """Dice si hay un sandbox llamado `name`."""
    return any(s.get("name") == name for s in ls())


def create(name, agent, workspaces, *, template=None, skills="off", pull="never", progress=False):
    """Crea el sandbox `name` para `agent` con los workspaces (`RUTA[:DESTINO][:ro]`) dados.

    Es `sbx create --name <n> [--skills S] [--pull P] [--no-progress] [-t T] <agent> <ws>...`.
    No lo prepara: ni red ni nada dentro.
    """
    args = ["create", "--name", name]
    if skills is not None:
        args += ["--skills", skills]
    if pull is not None:
        args += ["--pull", pull]
    if not progress:
        args.append("--no-progress")
    if template:
        args += ["-t", template]
    args.append(agent)
    args += list(workspaces)
    run(args)


def _exec_args(name, argv, workdir, env, user, interactive):
    args = ["exec"]
    if interactive:
        args.append("-i")
    if workdir:
        args += ["-w", workdir]
    if user:
        args += ["-u", user]
    for clave, valor in (env or {}).items():
        args += ["-e", "%s=%s" % (clave, valor)]
    args.append(name)
    args += list(argv)
    return args


def exec(name, argv, *, workdir=None, env=None, user=None, interactive=False, stderr=subprocess.PIPE):
    """Lanza `sbx exec` y devuelve el `Popen`, para hablar con él por tuberías.

    - stdout es una tubería; stdin lo es solo con `interactive` (`-i`), si no es /dev/null.
    - Texto en UTF-8 con línea por línea (`bufsize=1`): a stdin hay que hacerle `flush()`.
    - `stderr`: por defecto una tubería, que quien llama tiene que leer (un hilo) o se llena. Vale
      `subprocess.DEVNULL`, `subprocess.STDOUT` o un fichero.
    - Va en su propia sesión (`start_new_session`): el Ctrl+C de la terminal no llega a sbx, lo
      gestiona quien llama.
    - Sin límite en el host: quien llama lo pone dentro (`timeout <s>` en `argv`) y vigila.
    - No lanza `SbxError` por el código de salida: eso lo mira quien llama (`125` es que sbx no
      ha podido lanzar la orden, `EXEC_NOT_LAUNCHED`). Sí si no se puede lanzar sbx.
    """
    args = _exec_args(name, argv, workdir, env, user, interactive)
    try:
        return subprocess.Popen(
            _full(args),
            stdin=subprocess.PIPE if interactive else subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=stderr,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            start_new_session=True,
        )
    except FileNotFoundError as e:
        raise SbxError("No se encuentra sbx en el PATH.", command=args) from e
    except OSError as e:
        raise SbxError("No se puede lanzar sbx: %s" % e, command=args) from e


class TerminalProcess:
    """Un `sbx exec -it` en marcha con la terminal de quien lo lanzó (lo devuelve `exec_terminal`).

    Envuelve el `Popen` (`.popen`) con lo que necesita quien lo gestiona: esperar, mirar si acabó, terminarlo y
    leer el código. El código 125 (sbx no ha podido lanzar la orden, `EXEC_NOT_LAUNCHED`) solo se conoce al acabar:
    `wait()` y `poll()` lo convierten en `SbxError` (con `returncode`, `command` y `stderr` vacío: el error de sbx
    sale por la terminal heredada). `returncode` es el código en bruto, sin traducir (`None` si sigue en marcha,
    negativo si lo mató una señal, p. ej. `-15` tras `terminate()`).
    """

    def __init__(self, popen, args):
        self.popen = popen
        self.args = list(args)

    @property
    def pid(self):
        return self.popen.pid

    @property
    def returncode(self):
        return self.popen.returncode

    def _check(self, code):
        if code == EXEC_NOT_LAUNCHED:
            raise _fallo(self.args, code, "")
        return code

    def poll(self):
        """`None` si sigue en marcha; si no, su código. `SbxError` si es el 125."""
        code = self.popen.poll()
        return None if code is None else self._check(code)

    def wait(self, timeout=None):
        """Espera a que acabe y devuelve su código (`subprocess.TimeoutExpired` si pasa `timeout`).
        `SbxError` si es el 125."""
        return self._check(self.popen.wait(timeout))

    def terminate(self):
        """Manda SIGTERM al `sbx exec` (solo a él: no está en una sesión propia, comparte grupo con quien lo lanzó)."""
        self.popen.terminate()

    def kill(self):
        """Manda SIGKILL al `sbx exec` (solo a él)."""
        self.popen.kill()


def exec_terminal(name, argv, *, workdir=None):
    """Lanza `sbx --no-input exec -it [-w <workdir>] <name> <argv...>` con la terminal de quien lo lanza y devuelve
    un `TerminalProcess` (no espera). Es para trabajar con el TUI de Claude (`run --terminal`).

    - Hereda stdin, stdout y stderr (el pty de la persona: el `-t` de sbx lo reenvía a la VM, con su tamaño y los
      cambios de tamaño). Nada va por tuberías.
    - **No** va en una sesión nueva (`start_new_session` sería perder la terminal de control): comparte grupo de
      procesos con quien lo lanza, así que a este hijo hay que pararlo con `terminate()`/`kill()` del
      `TerminalProcess`, no con `killpg`, que mataría también a quien lo lanzó.
    - Sin límite de tiempo en el host. No toca SIGINT: con la terminal en modo raw el Ctrl+C va a Claude por el pty y
      no genera SIGINT en el host. Quien llama (`TerminalRunner`) tampoco lo ignora: un SIGINT que llegue (mandado a
      mano) lo para como una petición de parada, y ignorarlo antes de lanzar lo heredaría sbx.
    - `SbxError` si no se puede lanzar sbx (no está en el PATH u otro `OSError`). Si sbx sale con 125, la `SbxError`
      la lanzan `wait()` y `poll()`, porque solo se sabe al acabar.
    """
    args = ["exec", "-it"]
    if workdir:
        args += ["-w", workdir]
    args.append(name)
    args += list(argv)
    try:
        popen = subprocess.Popen(_full(args), stdin=None, stdout=None, stderr=None)
    except FileNotFoundError as e:
        raise SbxError("No se encuentra sbx en el PATH.", command=args) from e
    except OSError as e:
        raise SbxError("No se puede lanzar sbx: %s" % e, command=args) from e
    return TerminalProcess(popen, args)


def exec_capture(
    name, argv, *, workdir=None, env=None, user=None, stdin=None, timeout=CMD_LIMIT, text=True, check=False
):
    """Lanza `sbx exec` con límite y devuelve el `CompletedProcess` con la salida capturada.

    `stdin` son datos para la entrada (con ellos va `-i`). `text=False` da bytes (p. ej. un `tar`).
    Por defecto el código de la orden de dentro se devuelve; con `check=True`, uno distinto de 0
    es una `SbxError`. El 125 (sbx no ha podido lanzar la orden) y pasar el límite lo son siempre.
    """
    args = _exec_args(name, argv, workdir, env, user, stdin is not None)
    proc = run(args, stdin=stdin, timeout=timeout, text=text, check=False)
    if proc.returncode == EXEC_NOT_LAUNCHED or (check and proc.returncode != 0):
        raise _fallo(args, proc.returncode, proc.stderr)
    return proc


def _recursos(recursos):
    if isinstance(recursos, str):
        return recursos
    return ",".join(recursos)


def policy_allow(name, resources):
    """Permite al sandbox `name` salir a `resources` (un texto, o una lista que se une con comas)."""
    run(["policy", "allow", "network", "--sandbox", name, _recursos(resources)])


def policy_deny(name, resources):
    """Deniega al sandbox `name` salir a `resources`. Un `allow` del mismo recurso falla en sbx."""
    run(["policy", "deny", "network", "--sandbox", name, _recursos(resources)])


def policy_rules(name):
    """Las reglas de red añadidas (editables) al sandbox `name`: dicts de `sbx policy ls --json`.

    Se usa el listado global y no `policy ls <n>`, que falla si el sandbox ya no existe.
    """
    datos = _json(["policy", "ls", "--json"], "sbx policy ls --json") or {}
    reglas = datos.get("rules") if isinstance(datos, dict) else None
    if reglas is None:
        raise SbxError("sbx policy ls --json no ha dado reglas.", command=["policy", "ls", "--json"])
    return [
        r
        for r in reglas
        if r.get("applies_to") == "sandbox:" + name
        and r.get("resource_type") == "network"
        and r.get("editable")
    ]


def policy_clear(name):
    """Quita las reglas de red añadidas a `name`, aunque el sandbox ya no exista. Devuelve cuántas."""
    reglas = policy_rules(name)
    for regla in reglas:
        run(["policy", "rm", "network", "--force", "--sandbox", name, "--id", regla["id"]])
    return len(reglas)


def rm(name):
    """Borra el sandbox `name` (`rm --force`). Idempotente: si no existe, no hace nada.

    Devuelve si lo ha borrado. Medido con sbx 0.55: un sandbox que no existe da código 1 y
    `error: sandbox '<n>' not found` por stderr, igual que un fallo de verdad; solo ese texto se
    toma por «no existe».
    """
    args = ["rm", "--force", name]
    proc = run(args, check=False)
    if proc.returncode == 0:
        return True
    if "not found" in proc.stderr.lower():
        return False
    raise _fallo(args, proc.returncode, proc.stderr)


# Lo que dice sbx cuando su daemon se ha quedado desfasado tras actualizar sbx (grabado en
# `tests/data/sbx/sbx-daemon-restart.stderr`): «Docker Sandboxes has been updated and needs to restart; all running
# sandboxes will be stopped» y, con `--no-input`, «error: daemon restart declined by user; run sbx daemon restart». No
# está medido por cuál de las dos salidas sale: se miran las dos.
RESTART_MARKS = ("needs to restart", "sbx daemon restart")

# Sin la sesión de Docker (sbx 0.57): «error: not signed in to Docker» y «try: sbx login».
LOGIN_MARKS = ("not signed in", "sbx login")

# Servicios de `sbx secret set` si no se puede leer la lista de su ayuda (sbx 0.55).
KNOWN_SERVICES = (
    "anthropic", "copilot", "cursor", "devin", "droid", "github", "google", "groq", "mistral", "nebius", "openai",
    "openrouter", "xai",
)


def daemon_state():
    """Mira si el daemon de sbx responde, con un `sbx ls --json` (sin tocar nada). Devuelve `(estado, detalle)`:

    - `("ok", "")`: responde;
    - `("restart", texto)`: sbx pide reiniciar el daemon (se ha actualizado sbx): hay que lanzar `sbx daemon restart`;
    - `("login", texto)`: falta la sesión de Docker: hay que lanzar `sbx login`;
    - `("error", texto)`: falla por otra razón (sbx no instalado, daemon parado...). `texto` es lo que dijo sbx.
    """
    args = ["ls", "--json"]
    try:
        proc = run(args, check=False)
    except SbxError as e:
        return "error", str(e)
    if proc.returncode == 0:
        return "ok", ""
    salida = (proc.stderr + "\n" + proc.stdout).strip()
    if any(marca in salida.lower() for marca in RESTART_MARKS):
        return "restart", salida
    if any(marca in salida.lower() for marca in LOGIN_MARKS):
        return "login", salida
    return "error", str(_fallo(args, proc.returncode, proc.stderr))


def secret_services():
    """Los servicios para los que `sbx secret set <servicio>` guarda un secreto, de su ayuda
    (`Available services: anthropic, copilot, ...`). Si no se entiende la ayuda, `KNOWN_SERVICES`."""
    try:
        proc = run(["secret", "set", "--help"], check=False)
    except SbxError:
        return list(KNOWN_SERVICES)
    m = re.search(r"Available services:\s*([a-z0-9, -]+)", proc.stdout)
    servicios = [x.strip() for x in m.group(1).split(",") if x.strip()] if m else []
    return servicios or list(KNOWN_SERVICES)


def run_interactive(args, *, cwd=None):
    """Lanza `sbx <args>` **sin `--no-input`** y con la terminal de quien lo lanza (entrada, salida y error), y
    espera. Es para lo que la persona maneja con sus manos (`sbx run claude` para hacer `/login`). Devuelve su código.

    No va en una sesión nueva (perdería la terminal). El Ctrl+C lo recibe sbx y lo que corra dentro: este proceso lo
    ignora mientras espera. Si no se encuentra sbx es una `SbxError`.
    """
    try:
        anterior = signal.signal(signal.SIGINT, signal.SIG_IGN)
    except ValueError:  # fuera del hilo principal no se pueden cambiar las señales
        anterior = None
    try:
        return subprocess.run(["sbx", *args], cwd=cwd).returncode
    except FileNotFoundError as e:
        raise SbxError("No se encuentra sbx en el PATH.", command=list(args)) from e
    except OSError as e:
        raise SbxError("No se puede lanzar sbx: %s" % e, command=list(args)) from e
    finally:
        if anterior is not None:
            signal.signal(signal.SIGINT, anterior)


def secrets():
    """Los nombres de los secretos globales de sbx (`secret ls -g --json`), p. ej. `["anthropic"]`.

    El campo `secret` (el estado o la clave) no se lee.
    """
    datos = _json(["secret", "ls", "-g", "--json"], "sbx secret ls -g --json")
    if datos is None:
        return []
    if not isinstance(datos, dict):
        raise SbxError("sbx secret ls --json no ha dado un objeto.", command=["secret", "ls", "-g", "--json"])
    return [s["name"] for s in datos.get("secrets") or [] if "name" in s]


def template_ls():
    """Las plantillas de `sbx template ls --json`: dicts con `repository`, `tag`, `created_at`, `size`..."""
    datos = _json(["template", "ls", "--json"], "sbx template ls --json")
    if datos is None:
        return []
    if not isinstance(datos, list):
        raise SbxError("sbx template ls --json no ha dado una lista.", command=["template", "ls", "--json"])
    return datos


def template_load(path, *, timeout=CMD_LIMIT):
    """Carga en sbx el tar de una imagen de docker (`docker image save`) como plantilla."""
    run(["template", "load", str(path)], timeout=timeout)
