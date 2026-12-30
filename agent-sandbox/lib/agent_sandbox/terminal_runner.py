"""El vigilante de `run --terminal`: abre el TUI del agente en la terminal de la persona y espera a que salga.

`TerminalRunner` es el de Claude y `OpenCodeTerminalRunner`, el de OpenCode (al final de este docstring).

Uso (lo que hace `execution.Execution` con `ctx.terminal`, con la VM ya creada; la misma interfaz que `Runner`):

    st = status.Status(ctx, sandbox=v.name)
    runner = TerminalRunner(ctx, v, st, started_monotonic=t0)
    outcome = runner.run()      # espera a que la persona salga de Claude; nunca borra la VM

`run()` lanza con `sbx.exec_terminal` (`sbx exec -it`, sin tuberías ni sesión nueva: hereda la terminal)

    env -u GH_TOKEN AGENT_KIT_SITIO=sandbox claude --dangerously-skip-permissions [--model <m>] [-- <prompt>]

dentro de la VM, en la carpeta del proyecto. No lleva `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` (ADR-24 es del modo SDK:
en el TUI la persona ve las tareas y espera) ni `timeout` (`--timeout` no va con `--terminal`). El prompt, si lo hay,
es un único argumento y entra como primer mensaje.

No hay eventos que leer: solo escribe en `progress.log` (y en la terminal) una línea al empezar y otra al acabar, con el
código. `status.json` pasa a `running`. Devuelve un `RunOutcome` con `result` e `init` a `None` y `exit_code` el de
`sbx exec` (el de `claude` dentro de la VM; 125 si sbx no pudo lanzarlo), o `STOPPED` si se pidió parar.

**Señales.** Con la terminal en modo raw (lo pone `sbx exec -it`), el Ctrl+C de la persona es un byte que va a Claude por
el pty: no genera SIGINT en el host, así que no hay que ignorarlo (y ignorarlo, además, lo heredaría `sbx`). Los
manejadores de `Execution` siguen puestos mientras se espera: un SIGTERM (`stop`) o un SIGINT que llegue (mandado a mano, o
el Ctrl+C de los instantes en que la terminal aún no está en raw) llaman a `request_stop`, que hace salir a `run()` con
`STOPPED`. Parar es `terminate()` del `sbx exec` y, a los 5 s, `kill()`: nunca `killpg`, porque `sbx exec` comparte grupo
de procesos con el vigilante (no hay sesión nueva, perdería la terminal) y lo mataría también. Dentro de la VM el
`claude` puede seguir vivo; da igual, porque la VM se borra. Al acabar se restaura el modo de la terminal que había antes
(un `sbx exec` muerto a la fuerza no lo deja como estaba).

Al cerrar la ventana, `sbx exec` puede acabar antes de que llegue el SIGHUP (recibe la misma señal, o ve cerrada su
terminal): si al acabar la terminal ya no está (`_tty_closed`), también es `STOPPED`, con `SIGHUP`.

**OpenCode** (`OpenCodeTerminalRunner`). El TUI se conecta a un `opencode serve` de la VM, el mismo que sin `--terminal`
(`opencode.py`):

1. el servidor en un `sbx exec` largo (de su salida se guardan las últimas líneas, sin la contraseña, para los errores) y la espera a que
   responda;
2. `POST /api/session` con el modelo, la carpeta y los permisos;
3. `sbx exec -it ... env -u GH_TOKEN OPENCODE_PASSWORD=<pw> opencode --server <url> --session <id> [--prompt=<texto>]`
   (`build_opencode_argv`; el prompt va pegado: en dos argumentos, uno que empiece por `-` no abre el TUI);
4. al salir, `interrupt` a las sesiones que sigan activas (salir del TUI no para al agente).

Parar el TUI es `pkill` dentro de la VM, porque matar su `sbx exec` lo deja vivo y la terminal de la persona, en la
pantalla alternativa; si aun así hay que matarlo, se escriben las secuencias que la devuelven a su sitio.

**El servidor sigue vivo al volver `run()`**, para la recogida: lo para `shutdown()`. Quien recoge tiene `api`,
`session_id` (la sesión creada antes de abrir el TUI, no las que abra la persona dentro), `formatter` y `version`.
"""

import secrets
import select
import subprocess
import sys
import threading
import time

from . import console, opencode, opencode_runner, output as out, sbx, status as status_mod, vm as vm_mod
from .runner import FINISHED, POLL_S, STDOUT, STOPPED, RunOutcome

# Cuánto se espera a que `sbx exec` acabe tras `terminate()` antes de `kill()`.
KILL_GRACE_S = 5

NOTICE = (
    "Se abre Claude en la VM. Para salir: /exit o Ctrl+C dos veces seguidas "
    "(desde otra terminal: agent-sandbox.sh stop %s)."
)
OPENCODE_NOTICE = (
    "Se abre OpenCode en la VM. Para salir: /exit, Ctrl+D o Ctrl+C con la entrada vacía "
    "(desde otra terminal: agent-sandbox.sh stop %s)."
)

# Lo que cierra el TUI de OpenCode dentro de la VM (el patrón no coincide con `opencode serve`) y su límite.
STOP_OPENCODE_TUI_ARGV = ["pkill", "-TERM", "-f", "^opencode --server"]
STOP_OPENCODE_TUI_TIMEOUT_S = 30
# Lo que saca a la terminal de la pantalla alternativa y apaga el ratón y el pegado que deja un TUI de OpenCode cuyo
# `sbx exec` se ha tenido que matar.
RESET_TERMINAL = "".join(
    "\x1b" + codigo for codigo in (
        "[?1049l", "[?1000l", "[?1002l", "[?1003l", "[?1006l", "[?2004l", "[?1004l", "[?2031l", "[?2027l", "[>4;0m",
        "[?25h",
    )
)


def build_argv(model=None, prompt=None):
    """La orden de dentro de la VM:
    `env -u GH_TOKEN AGENT_KIT_SITIO=sandbox claude --dangerously-skip-permissions [--model <m>] [-- <prompt>]`.

    El `--` hace que un prompt que empieza por `-` no se tome por una opción."""
    argv = ["claude", "--dangerously-skip-permissions"]
    if model:
        argv += ["--model", model]
    if prompt is not None:
        argv += ["--", prompt]
    return vm_mod.agent_argv(argv)


def build_opencode_argv(password, session_id, prompt=None):
    """La orden de dentro de la VM: `env -u GH_TOKEN OPENCODE_PASSWORD=<pw> opencode --server <url> --session <id>
    [--prompt=<texto>]`. El TUI no tiene `--model`: usa el de la sesión."""
    argv = ["OPENCODE_PASSWORD=" + password, "opencode", "--server", opencode.BASE_URL, "--session", session_id]
    if prompt is not None:
        argv.append("--prompt=" + prompt)
    return vm_mod.without_gh_token(argv)


class TerminalRunner:
    """El vigilante de `run --terminal` (ver el docstring del módulo).

    - `ctx`: el `RunContext` (con `terminal` y, a veces, sin prompt); `vm`: la `Vm` ya creada; `status`: el
      `status.Status` de la ejecución (`running` se escribe al arrancar).
    - `started_monotonic`: `time.monotonic()` del inicio de la ejecución (para `elapsed_s`). Por defecto, ahora.
    - `terminal`: dónde se escriben el aviso y las líneas de progreso (por defecto el stdout de ese momento; `None`, en
      ningún sitio).
    - `on_tick`: función sin argumentos que se llama en cada vuelta de la espera; `poll_s`, cada cuánto se mira: para los tests.
    - Lo demás que se da a los otros vigilantes (`host_limit_s`, `exit_grace_s`, `terminal_input`...) se ignora: sin
      `--timeout` ni preguntas no hay nada que vigilar aparte de la parada.
    """

    asker = None  # no hay preguntas: lo que se teclea va directo al agente
    label = "Claude"
    notice = NOTICE

    def __init__(
        self, ctx, vm, status, *, started_monotonic=None, terminal=STDOUT, on_tick=None, poll_s=POLL_S,
        kill_grace_s=KILL_GRACE_S, **_ignored,
    ):
        self.ctx = ctx
        self.vm = vm
        self.status = status
        self.started_monotonic = time.monotonic() if started_monotonic is None else started_monotonic
        self.terminal = sys.stdout if terminal is STDOUT else terminal
        self.on_tick = on_tick
        self.poll_s = poll_s
        self.kill_grace_s = kill_grace_s

        self.proc = None  # el `sbx.TerminalProcess`
        self.result = None
        self.init = None
        self.version = None  # la del agente, si se sabe sin preguntar a la VM
        self._stop = threading.Event()
        self._stop_detail = None
        self._killed = False
        self._progress_log = None
        self._write_lock = threading.Lock()

    # --- lo que se puede llamar desde fuera -------------------------------------------------

    def request_stop(self, detail="stop"):
        """Pide dejar de esperar y terminar el `sbx exec`. Vale desde un manejador de señales o desde otro hilo.

        No espera ni mata nada aquí (en un manejador no se puede esperar): `run()` lo ve al momento, hace `terminate()`
        y, a los 5 s, `kill()`, y sale con `stop=STOPPED` y este `detail`. La primera petición es la que vale.
        """
        if not self._stop.is_set():
            self._stop_detail = detail
            self._stop.set()

    @property
    def stop_requested(self):
        """Alguien ha llamado a `request_stop`."""
        return self._stop.is_set()

    def shutdown(self):
        """Deja de usar al agente del todo (Execution lo llama tras recoger). Aquí `run()` ya lo dejó todo parado."""

    def set_state(self, state, *, pending_question=None):
        return self.status.update(state, pending_question=pending_question)

    def say(self, source, text):
        """Una línea de progreso `HH:MM:SS [source] text` en la terminal y en `progress.log`."""
        linea = "%s [%s] %s" % (time.strftime("%H:%M:%S"), source, text)
        if self._progress_log is not None:
            self._progress_log.write_line(linea)
        self.write_terminal(linea + "\n")

    def write_terminal(self, text):
        """Escribe `text` tal cual en la terminal (si se puede)."""
        with self._write_lock:
            if self.terminal is None:
                return
            try:
                self.terminal.write(text)
                self.terminal.flush()
            except (OSError, ValueError):  # terminal cerrada: el progreso sigue en progress.log
                console.discard(self.terminal)
                self.terminal = None

    # --- el bucle -------------------------------------------------------------------------------

    def run(self):
        """Abre el agente en la terminal, espera a que acabe (o a que se pida parar) y devuelve el `RunOutcome`.

        No borra la VM. Termina siempre el `sbx exec` y cierra `progress.log` antes de volver, también si falla algo
        (una `SbxError` al lanzar sale tal cual).
        """
        self._progress_log = out.AppendLog(self.ctx.path(out.PROGRESS))
        tty = _save_tty()
        stop = FINISHED
        exit_code = None
        try:
            self.set_state(status_mod.RUNNING)
            self.say("main", "Abriendo %s en la terminal%s." % (
                self.label, " con el prompt" if self.ctx.prompt is not None else ""))
            self.write_terminal(self.notice % self.ctx.output + "\n")
            if self._stop.is_set():  # ya se pidió parar (una señal llegó antes): no vale la pena abrir el TUI
                stop = STOPPED
            else:
                stop = self._prepare()
                if stop is None:
                    self.proc = sbx.exec_terminal(self.vm.name, self._argv(), workdir=self.ctx.project)
                    stop = self._wait()
                    if stop == FINISHED and _tty_closed(tty):
                        # Se cerró la ventana y `sbx exec` se enteró antes que nosotros: no es que el agente acabara.
                        self.request_stop("SIGHUP")
                        stop = STOPPED
                    exit_code = self._finish(stop)
            self.say("main", self._end_text(stop, exit_code))
            self._after_tui()
        except BaseException:
            self._kill()  # antes de `shutdown()`: el TUI se cierra con el servidor todavía vivo
            self.shutdown()
            raise
        finally:
            self._kill()
            _restore_tty(tty)
            self._progress_log.close()
        return RunOutcome(
            stop=stop,
            stop_detail=self._stop_detail if stop == STOPPED else None,
            result=None,
            exit_code=exit_code,
            killed=self._killed,
            init=None,
            elapsed_s=time.monotonic() - self.started_monotonic,
            agent_version_found=self.version,
        )

    def _prepare(self):
        """Lo que hace falta antes de abrir el TUI: `None` si ya se puede abrir, o el `stop` con el que acabar."""
        return None

    def _argv(self):
        return build_argv(self.ctx.model, self.ctx.prompt_text)

    def _after_tui(self):
        """Lo que hay que hacer cuando el TUI ya no está."""

    def _wait(self):
        """Espera a que `sbx exec` acabe o a que se pida parar. Devuelve `FINISHED` o `STOPPED`."""
        while True:
            if self._stop.is_set():
                return STOPPED
            if self.proc.popen.poll() is not None:  # el código en bruto: el 125 lo clasifica `result.classify`
                return FINISHED
            if self.on_tick is not None:
                self.on_tick()
            self._stop.wait(self.poll_s)

    def _finish(self, stop):
        """Tras la espera, deja a `sbx exec` parado. Devuelve su código de salida, o `None` si lo mató el runner."""
        if stop != FINISHED:
            self._kill()
        code = self.proc.returncode
        # Parando, un código negativo es que a `sbx exec` lo mató la misma señal: comparte grupo con el vigilante.
        return None if self._killed or (stop == STOPPED and code < 0) else code

    def _end_text(self, stop, exit_code):
        if stop == STOPPED:
            return "%s parado (%s)." % (self.label, self._stop_detail or "stop")
        return "%s ha acabado (código %s)." % (self.label, exit_code)

    # --- limpiar --------------------------------------------------------------------------------

    def _kill(self):
        """`terminate()` de `sbx exec` y, a los 5 s, `kill()`. Solo a ese proceso (nunca `killpg`: comparte grupo con
        el vigilante). Idempotente."""
        proc = self.proc
        if proc is None or proc.popen.poll() is not None:
            return
        self._killed = True
        for parar, espera in ((proc.terminate, self.kill_grace_s), (proc.kill, self.kill_grace_s)):
            try:
                parar()
            except OSError:  # ya había acabado
                pass
            try:
                proc.popen.wait(timeout=espera)
                return
            except subprocess.TimeoutExpired:
                continue


class OpenCodeTerminalRunner(TerminalRunner):
    """El de OpenCode (ver el docstring del módulo). Mismos argumentos que `TerminalRunner`, más `password` (por
    defecto, una generada), `start_timeout_s` e `interrupt_wait_s`, para los tests."""

    label = "OpenCode"
    notice = OPENCODE_NOTICE

    def __init__(
        self, ctx, vm, status, *, password=None, start_timeout_s=opencode_runner.START_TIMEOUT_S,
        interrupt_wait_s=opencode_runner.INTERRUPT_WAIT_S, **kw
    ):
        super().__init__(ctx, vm, status, **kw)
        self.password = password or secrets.token_urlsafe(24)
        self.api = opencode.Api(vm.name, self.password)
        self.formatter = opencode.ProgressFormatter()  # sin eventos: la recogida busca las hijas por la API
        self.session_id = None
        self.server = None  # el `sbx exec` de `opencode serve`
        self.start_timeout_s = start_timeout_s
        self.interrupt_wait_s = interrupt_wait_s
        self.server_tail = []
        self._server_thread = None

    def shutdown(self):
        """Para el servidor (con la recogida ya hecha). No lanza; se puede llamar varias veces."""
        opencode_runner._kill_group(self.server)
        if self._server_thread is not None:
            self._server_thread.join(timeout=5)
        if self.server is not None:
            try:
                self.server.stdout.close()
            except (OSError, ValueError):
                pass

    # --- antes de abrir el TUI -------------------------------------------------------------------

    def _prepare(self):
        self.server = sbx.exec(
            self.vm.name, opencode.build_serve_argv(self.password), workdir=self.ctx.project, stderr=subprocess.STDOUT)
        self._server_thread = threading.Thread(
            target=opencode_runner.read_server_output, args=(self.server, self.api, self.server_tail), daemon=True)
        self._server_thread.start()
        motivo, self.version = opencode_runner.wait_server(
            self.api, self._expired, self._stop.wait, self.start_timeout_s, self.server_tail)
        if motivo is not None:
            return motivo
        sesion = self.api.create_session(self.ctx.project, self.ctx.model).data
        if not isinstance(sesion, dict) or not sesion.get("id"):
            raise opencode.OpenCodeError("OpenCode no ha dado el id de la sesión.")
        self.session_id = self.formatter.main_id = sesion["id"]
        return STOPPED if self._stop.is_set() else None

    def _expired(self):
        """Por qué dejar de esperar al servidor: `STOPPED` o `None`. Si ha muerto, es un fallo."""
        if self._stop.is_set():
            return STOPPED
        if self.server.poll() is not None:
            self._server_thread.join(timeout=5)
            cola = [linea for linea in self.server_tail if linea.strip()]
            raise opencode.OpenCodeError("El servidor de OpenCode ha acabado (código %s) sin llegar a responder.%s" % (
                self.server.returncode, " Salida del servidor: %s" % " | ".join(cola[-3:])[:200] if cola else ""))
        return None

    def _argv(self):
        return build_opencode_argv(self.password, self.session_id, self.ctx.prompt_text)

    # --- parar y acabar --------------------------------------------------------------------------

    def _kill(self):
        """Cierra el TUI dentro de la VM y espera a que su `sbx exec` salga solo. Si no sale, lo mata como el de Claude
        y arregla la terminal."""
        proc = self.proc
        if proc is None or proc.popen.poll() is not None:
            return
        limite = time.monotonic() + self.kill_grace_s
        while True:  # se repite: recién lanzado, el TUI puede no estar todavía en la VM
            try:
                sbx.exec_capture(self.vm.name, STOP_OPENCODE_TUI_ARGV, timeout=STOP_OPENCODE_TUI_TIMEOUT_S)
            except Exception:  # sbx no responde: queda matarlo
                break
            try:
                proc.popen.wait(timeout=min(1.0, self.kill_grace_s))
                return
            except subprocess.TimeoutExpired:
                if time.monotonic() >= limite:
                    break
        if proc.popen.poll() is None:
            super()._kill()
            self.write_terminal(RESET_TERMINAL)

    def _after_tui(self):
        """`interrupt` a las sesiones que sigan activas, para que nada siga cambiando el proyecto ni gastando mientras
        se recoge. No lanza por un fallo de la API: se dice en el progreso."""
        if self.session_id is None or self.server.poll() is not None:
            return
        try:
            activas = self.api.active()
            if not activas:
                return
            self.say("main", "El agente seguía trabajando: se para.")
            for sesion in activas:
                self.api.interrupt(sesion)
            limite = time.monotonic() + self.interrupt_wait_s
            while self.api.active():
                if time.monotonic() >= limite:
                    self.say("main", "! El agente no ha parado en %s s." % self.interrupt_wait_s)
                    return
                time.sleep(0.2)
        except opencode.OpenCodeError as e:
            self.say("main", "! No se ha podido parar lo que seguía haciendo el agente: %s" % e)


# --- el modo de la terminal ------------------------------------------------------------------------


def _save_tty():
    """Los atributos de la terminal (`termios`) de stdin, o `None` si no es una terminal o no se pueden leer."""
    try:
        import termios

        fd = sys.stdin.fileno()
        return fd, termios.tcgetattr(fd)
    except Exception:  # sin termios (Windows), stdin no es una terminal o no tiene descriptor (tests)
        return None


def _tty_closed(saved):
    """Se ha cerrado la ventana de la terminal que guardó `_save_tty`."""
    if saved is None:
        return False
    try:
        sondeo = select.poll()
        sondeo.register(saved[0], 0)  # POLLHUP llega siempre, sin pedirlo
        return any(evento & select.POLLHUP for _, evento in sondeo.poll(0))
    except Exception:  # como las otras dos: si no se puede saber, no se ha cerrado
        return False


def _restore_tty(saved):
    """Deja la terminal como estaba (un `sbx exec` muerto a la fuerza no restaura el modo raw)."""
    if saved is None:
        return
    try:
        import termios

        fd, attrs = saved
        termios.tcsetattr(fd, termios.TCSANOW, attrs)
    except Exception:
        pass
