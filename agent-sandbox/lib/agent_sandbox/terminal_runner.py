"""El vigilante de `run --terminal`: abre el TUI de Claude en la terminal de la persona y espera a que salga.

Uso (lo que hace `execution.Execution` con `ctx.terminal`, con la VM ya creada; la misma interfaz que `Runner`):

    st = status.Status(ctx, sandbox=v.name)
    runner = TerminalRunner(ctx, v, st, started_monotonic=t0)
    outcome = runner.run()      # espera a que la persona salga de Claude; nunca borra la VM

`run()` lanza con `sbx.exec_terminal` (`sbx exec -it`, sin tuberías ni sesión nueva: hereda la terminal)

    env -u GH_TOKEN claude --dangerously-skip-permissions [--model <m>] [<prompt>]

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
"""

import subprocess
import sys
import threading
import time

from . import output as out, sbx, status as status_mod, vm as vm_mod
from .runner import FINISHED, POLL_S, STDOUT, STOPPED, RunOutcome

# Cuánto se espera a que `sbx exec` acabe tras `terminate()` antes de `kill()`.
KILL_GRACE_S = 5

NOTICE = (
    "Se abre Claude en la VM. Para salir: /exit o Ctrl+C dos veces seguidas "
    "(desde otra terminal: agent-sandbox.sh stop %s)."
)


def build_argv(model=None, prompt=None):
    """La orden de dentro de la VM: `env -u GH_TOKEN claude --dangerously-skip-permissions [--model <m>] [<prompt>]`."""
    argv = ["claude", "--dangerously-skip-permissions"]
    if model:
        argv += ["--model", model]
    if prompt is not None:
        argv.append(prompt)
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

    asker = None  # no hay preguntas: lo que se teclea va directo a Claude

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
                self.terminal = None

    # --- el bucle -------------------------------------------------------------------------------

    def run(self):
        """Abre Claude en la terminal, espera a que acabe (o a que se pida parar) y devuelve el `RunOutcome`.

        No borra la VM. Termina siempre el `sbx exec` y cierra `progress.log` antes de volver, también si falla algo
        (una `SbxError` al lanzar sale tal cual).
        """
        self._progress_log = out.AppendLog(self.ctx.path(out.PROGRESS))
        tty = _save_tty()
        stop = FINISHED
        exit_code = None
        try:
            self.set_state(status_mod.RUNNING)
            self.say("main", "Abriendo Claude en la terminal%s." % (" con el prompt" if self.ctx.prompt is not None else ""))
            self.write_terminal(NOTICE % self.ctx.output + "\n")
            if self._stop.is_set():  # ya se pidió parar (una señal llegó antes): no vale la pena abrir el TUI
                stop = STOPPED
            else:
                self.proc = sbx.exec_terminal(
                    self.vm.name, build_argv(self.ctx.model, self.ctx.prompt_text), workdir=self.ctx.project)
                stop = self._wait()
                exit_code = self._finish(stop)
            self.say("main", self._end_text(stop, exit_code))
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
        )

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
        return None if self._killed else self.proc.returncode

    def _end_text(self, stop, exit_code):
        if stop == STOPPED:
            return "Claude parado (%s)." % (self._stop_detail or "stop")
        return "Claude ha acabado (código %s)." % exit_code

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


# --- el modo de la terminal ------------------------------------------------------------------------


def _save_tty():
    """Los atributos de la terminal (`termios`) de stdin, o `None` si no es una terminal o no se pueden leer."""
    try:
        import termios

        fd = sys.stdin.fileno()
        return fd, termios.tcgetattr(fd)
    except Exception:  # sin termios (Windows), stdin no es una terminal o no tiene descriptor (tests)
        return None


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
