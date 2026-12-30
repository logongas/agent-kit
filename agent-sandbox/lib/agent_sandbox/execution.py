"""Una ejecución de `run` de punta a punta: VM, agente, recogida, estado final y `result.json`.

    ex = Execution(ctx)
    codigo = ex.execute()       # lo que hace `cmd_run`; el código de salida de la tabla de estados

El flujo (`execute`), con la VM borrada siempre al final (`finally`):

0. **antes de crear la VM**, la rama y el commit del proyecto (`project_git.git_info`), dentro de la misma
   ventana interrumpible que la creación: con `--git rw` el agente puede mover `HEAD`;
1. `Vm.create()`; `status.json` pasa a `running`;
2. `Runner.run()` lanza el agente y lo vigila hasta que acaba, se pide parar (`runner.request_stop`)
   o se pasa el límite del host (`--timeout` + 60 s). Si el agente pregunta, el runner espera la respuesta
   sin dejar de vigilar (`asking.py`): `--timeout` y las señales siguen valiendo;
3. **antes de borrar la VM**, pase lo que pase (bien, mal, timeout, stop o una excepción), `collect()`
   lee la versión del agente y, con OpenCode o `--terminal`, el gasto, los turnos y la respuesta final de la
   conversación, que trae de la VM a una carpeta temporal y borra siempre. Con Claude sin `--terminal` no se
   recoge nada: eso viene en su evento `result`. Nunca lanza: un fallo se apunta en `self.notes` y **no
   cambia el estado**;
4. se borra la VM;
5. `finish()` clasifica (`result.classify`), escribe `result.json` (el último fichero) y el `status.json`
   final (con `pending_question: null`), enseña la respuesta final y el resumen y devuelve el código.

`result.json` se escribe **siempre**, también en `infra_error`, con lo que se sepa. Lo que sale de las
fases anteriores: `git_branch` y `git_commit` del principio, y `session_id` del agente o, si no llegó, el de la
conversación recogida. Con `--git rw`, además, `git_commit_end` (`HEAD` al acabar) y `commits` (`_git_end`).

**Dos prompts** (`--then-prompt`, solo Claude sin `--terminal`): el paso 2 se repite con otro `Runner` en la misma VM si el
primero acabó en `completed` (`_run_then`): una conversación nueva, con el mismo modelo y lo que quede de `--timeout`. Antes
se comprueba que no queda ningún `claude` del primero. `self.prompts` guarda los que se han lanzado (`result.PromptRun`) y
`outcome`, `runner` y `asker` son los del último. Una señal que llega entre los dos no lanza el segundo: `stopped`.

Registro de la máquina (`registry.py`): `cmd_run` se apunta antes de crear `--output` (`registry.claim`) y le da
la entrada (`claim`) a la ejecución, que le dice el nombre de la VM al construirse y la quita al acabar
`execute()` en cualquier estado (`finally`, también con Ctrl+C); `cmd_run` la quita además si algo falla antes
de `execute()`.

Ctrl+C (y SIGTERM, el de `stop`, y SIGHUP, el de cerrar la ventana): `execute()` instala sus manejadores
de `STOP_SIGNALS` mientras dura (`_signal_handlers`) y los deja como estaban. Un manejador no hace nada
delicado: según la fase (`self.phase`) y cuántas señales han llegado (`self.signals`):

- **Creando la VM** (`CREATE`): corta la creación con un `StopRequested` (un `KeyboardInterrupt`) si
  se está dentro de una ventana interrumpible (`_window`); `Vm.create()` borra lo creado y la
  ejecución acaba en `stopped` (4), con `result.json`, sin lanzar el agente. Si cae fuera de la
  ventana, queda pendiente (`stop_pending`) y se atiende al salir de ella.
- **Con el agente en marcha** (`RUN`): la primera llama a `runner.request_stop(<señal>)`; el runner
  sale con `stop=STOPPED` y sigue el flujo normal (recoge, `stopped`, borra). Las siguientes piden
  saltarse la recogida (`abort_collect`).
- **Recogiendo** (`COLLECT`): la primera señal que llega aquí, si no había otra, solo avisa (si la
  ejecución ya había acabado sola no cambia su estado); la segunda corta la recogida,
  `abort_collect` y una nota «No se recogió la conversación» (si había algo que recoger), y el borrado va directo
  (`vm.destroy(clear_rules=False)`, sin esperar a quitar las reglas).
- **Borrando** (`DESTROY`): una señal corta el borrado normal y se hace el rápido; ese último ya no
  se interrumpe (no se deja una VM viva por impaciencia) y las señales solo avisan.
- **Acabando** (`FINISH`: `result.json`): las señales solo avisan; no se puede dejar sin resultado.

**Cerrar la ventana** equivale al primer Ctrl+C. SIGHUP nunca cuenta como segunda señal (`_note_signal`), porque puede llegar
repetido, y con `nohup` se sigue ignorando. Desde que llega, la terminal puede no existir: todo lo que se escribe para la
persona va por `console.say` (o por `write_terminal` del runner y `_tell`), que no lanzan. Donde no hay SIGHUP no se captura.

**OpenCode** (`ctx.agent == "opencode"`): el flujo es el mismo con otro vigilante (`_new_runner` elige `OpenCodeRunner`, de
`opencode_runner.py`) y la VM se crea con `opencode`. Dos diferencias: el servidor de OpenCode **sigue vivo al acabar
`runner.run()`** y no se para hasta `runner.shutdown()`, que se llama después de `collect()` y antes de borrar la VM (la
recogida usa su API: `self.agent_runner.api`), y `collect()` llama a `_collect_opencode` en lugar de al `tar` de Claude: trae
a la carpeta temporal el export y los mensajes de la sesión y de sus hijas (`opencode_native.collect_native`), y se leen ahí
mismo. `result.json` sale de la sesión (`RunOutcome.opencode`) y de esa conversación (`self.conversation`): `final_message`, `turns`, `duration_api_ms`, `models` y la suma de `tokens` y
`cost_usd` de la principal y las hijas. Con `--terminal` se recogen todas las sesiones y los números van como los de Claude
(`terminal_metrics`).

**`--terminal`** (`ctx.terminal`): el flujo es el mismo con otro vigilante (`TerminalRunner`, de `terminal_runner.py`), que abre el
TUI de Claude en la terminal de la persona y espera a que salga. No hay `result` ni `init` (`RunOutcome.result` e `init` son `None`),
y `ctx.prompt` puede ser `None`. Las señales en fase `RUN` llegan igual a `runner.request_stop`, que termina el `sbx exec`.

Los atributos que quedan para quien amplíe esto (fase 4: `stop` por SIGTERM, preguntas):

- `self.runner`: el `Runner` en marcha (`None` antes y después; también durante la recogida).
- `self.asker`: el `asking.Asker` del runner (preguntas, respuestas y tiempo esperado), que sigue ahí tras acabar el
  runner. La suma de los `count` y `waiting_ms` de `self.askers` (uno por prompt) va a `result.json`.
- `self.vm`: la VM; `self.notes`: textos que `finish()` une al `error` de `result.json`.
- `self.collection`: el `CollectInfo` de `collect()`, o `None` si no se hizo.
- `self.git_branch`, `self.git_commit` y `self.session_id_found`: lo que `finish()` copia a `result.json`.
- `self.interrupted`: una interrupción cortó `execute()` sin que el runner la viera (acaba en `stopped`).
"""

import contextlib
import dataclasses
import os
import shutil
import signal
import sys
import tempfile
import threading
import time
import traceback

from . import claude_metrics, claude_sessions, collect as collect_mod, console, opencode, opencode_native, output as out
from . import project_git, result as result_mod, runner as runner_mod
from . import sbx, status as status_mod, vm as vm_mod

# Margen del límite del host sobre `--timeout`: lo que se espera de más antes de matar al agente.
HOST_MARGIN_S = 60

# Cuánto se espera a `claude --version` (o `opencode --version`) si hay que preguntarlo a la VM.
VERSION_TIMEOUT_S = 60

# Lo que cierra con `--terminal` el `claude` que siga vivo, antes de recoger: SIGTERM y hasta 10 s para que acabe.
CLOSE_CLAUDE_ARGV = [
    "sh", "-c",
    "pkill -TERM -x claude; [ $? -le 1 ] || exit 2; "
    "for i in $(seq 100); do pgrep -x claude >/dev/null || exit 0; sleep 0.1; done; exit 1",
]
CLOSE_CLAUDE_TIMEOUT_S = 30

# Lo que asegura, antes del segundo prompt, que no queda vivo el `claude` del primero: lo mismo y, si no acaba, SIGKILL.
KILL_CLAUDE_ARGV = [
    "sh", "-c",
    "pkill -TERM -x claude; [ $? -le 1 ] || exit 2; "
    "for i in $(seq 100); do pgrep -x claude >/dev/null || exit 0; sleep 0.1; done; pkill -KILL -x claude; "
    "for i in $(seq 50); do pgrep -x claude >/dev/null || exit 0; sleep 0.1; done; exit 1",
]

# Las señales que equivalen a `stop`: SIGINT (Ctrl+C), SIGTERM (`stop`) y, donde exista, SIGHUP (se cierra la ventana).
STOP_SIGNALS = tuple(getattr(signal, n) for n in ("SIGINT", "SIGTERM", "SIGHUP") if hasattr(signal, n))

# Las fases de una ejecución (lo que mira el manejador de señales).
CREATE, RUN, COLLECT, DESTROY, FINISH = "create", "run", "collect", "destroy", "finish"

NOT_COLLECTED_NOTE = "No se recogió la conversación de %s: se interrumpió la recogida (%s)."


class StopRequested(KeyboardInterrupt):
    """Lo que lanza el manejador de señales para cortar lo que se esté haciendo (creación de la VM,
    recogida o borrado). Es un `KeyboardInterrupt`: lo trata el mismo código que un Ctrl+C sin manejador."""

    def __init__(self, signal_name="SIGINT"):
        super().__init__(signal_name)
        self.signal_name = signal_name


def parse_version(text):
    """El número de una salida de `claude --version` (`2.1.346 (Claude Code)` -> `2.1.346`), o `None`."""
    partes = (text or "").split()
    return partes[0] if partes else None


class SignalGuard:
    """What `run` (`Execution`) and `exec` (`exec_cmd.ExecRun`) share: the handlers of `STOP_SIGNALS`, the
    windows where a signal can cut what is being done and the guaranteed deletion of the VM.

    Who inherits it has `vm`, `notes`, `phase`, `signals`, `stop_pending`, `abort_collect`, `_interruptible`
    and its own `_on_signal(signum, frame)`.
    """

    @contextlib.contextmanager
    def _signal_handlers(self):
        """Instala los manejadores de `STOP_SIGNALS` y los deja como estaban al salir. Un SIGHUP que ya se ignoraba
        se sigue ignorando: con `nohup` se ha pedido que cerrar la terminal no pare nada. Solo se puede
        en el hilo principal: en otro (tests, otros programas) no se instalan y un Ctrl+C sigue siendo
        un `KeyboardInterrupt` normal, que `execute()` también trata."""
        if threading.current_thread() is not threading.main_thread():
            yield
            return
        previos = {}
        try:
            for senal in STOP_SIGNALS:
                if signal.Signals(senal).name == "SIGHUP" and signal.getsignal(senal) == signal.SIG_IGN:
                    continue
                previos[senal] = signal.signal(senal, self._on_signal)
            yield
        finally:
            for senal, anterior in previos.items():
                signal.signal(senal, anterior)

    def _note_signal(self, signum):
        """Apunta una señal en `signals`. Devuelve `(nombre, es la primera)`, o `None` si no hay que hacerle caso: un
        SIGHUP con otra señal ya recibida. Al cerrar una ventana puede llegar más de uno, y no es una persona que
        tiene prisa."""
        name = signal.Signals(signum).name
        if name == "SIGHUP" and self.signals:
            return None
        self.signals.append(name)
        return name, len(self.signals) == 1

    @contextlib.contextmanager
    def _window(self):
        """Una ventana donde una señal puede cortar lo que se está haciendo (lanza `StopRequested` desde
        el manejador). Fuera de ella, el manejador solo apunta lo que ha pasado."""
        self._interruptible = True
        try:
            yield
        finally:
            self._interruptible = False

    def _tell(self, text):
        """Un aviso desde el manejador. Sin buffers de Python (`os.write`): un manejador puede cortar
        justo un `print` del hilo principal y no puede esperar a su cerrojo."""
        try:
            os.write(2, (text + "\n").encode("utf-8", "replace"))
        except OSError:
            pass

    def _raise_if_stop_pending(self):
        if self.stop_pending:
            raise StopRequested(self.stop_pending)

    def _destroy_vm(self):
        """Borra la VM. Si no se puede, **no cambia el estado** (la ejecución ya acabó): se anota en
        `notes` y se avisa, para que la persona la borre a mano.

        Normalmente quita las reglas y la borra. Si una señal lo corta (o ya se pidió saltarse la
        recogida), borra directo (`clear_rules=False`) y esa vez no se deja interrumpir."""
        self.phase = DESTROY
        fast = self.abort_collect
        if not fast:
            try:
                with self._window():
                    self._destroy_once()
            except KeyboardInterrupt:
                fast = True
        if fast and not self.vm.destroyed:
            try:
                self._destroy_once(clear_rules=False)
            except KeyboardInterrupt:  # sin manejadores (otro hilo): no hay nada más que hacer
                pass
        if self.vm.destroy_error is not None:
            console.say("Aviso: %s" % self.vm.destroy_error)
            self.notes.append("No se pudo borrar la VM: %s" % self.vm.destroy_error)

    def _destroy_once(self, clear_rules=True):
        try:
            self.vm.destroy(clear_rules=clear_rules)
            if self.vm.destroyed:
                self.vm.destroy_error = None  # un borrado anterior falló, pero este sí ha podido
        except vm_mod.VmError as e:
            self.vm.destroy_error = e


class Execution(SignalGuard):
    """Una ejecución de `run` (ver el docstring del módulo).

    - `ctx`: el `RunContext` (ya con `--output` creada).
    - `terminal`: dónde se enseña el progreso (para el `Runner`); por defecto el stdout de ese momento.
    - `vm`, `status`, `runner_factory`: se pueden dar los propios (tests); por defecto se crean.
    - `claim`: la entrada del registro de la máquina (`registry.Claim`), si la hay. Se le dice el nombre de
      la VM al crearla y se quita (`release()`) al acabar `execute()`, en cualquier estado.
    """

    def __init__(self, ctx, *, terminal=runner_mod.STDOUT, vm=None, runner_kwargs=None, claim=None):
        self.ctx = ctx
        self.terminal = terminal
        self.vm = vm or vm_mod.Vm(ctx)
        self.claim = claim
        if claim is not None:
            claim.set_sandbox(self.vm.name)  # el registro necesita el nombre para borrar la VM de una huérfana
        self.started_at = out.utc_now()
        self.started = time.monotonic()
        self.status = status_mod.Status(ctx, self.vm.name, started_at=self.started_at)
        self.host_limit_s = None if ctx.timeout_s is None else ctx.timeout_s + HOST_MARGIN_S
        self.runner_kwargs = dict(runner_kwargs or {})

        self.runner = None
        self.agent_runner = None  # el último runner, también tras acabar `run()`: con OpenCode, su API sigue viva hasta `shutdown()`
        self.asker = None
        self.askers = []  # los de todos los prompts, para sumar preguntas y espera
        self.prompts = []  # los `result.PromptRun` de los prompts lanzados
        self.outcome = None
        self.exception = None
        self.interrupted = False
        self.phase = None
        self.signals = []  # nombres de las señales de parada recibidas (SIGINT, SIGTERM, SIGHUP), en orden
        self.stop_pending = None  # una señal que llegó donde no se podía cortar: se atiende al salir
        self.abort_collect = False  # saltarse la recogida y borrar sin esperar (segunda señal)
        self._interruptible = False
        self.collection = None
        self.git_branch = None  # la rama y el commit de `HEAD` al empezar
        self.git_commit = None
        self.session_id_found = None  # la sesión que se leyó de la conversación recogida
        self.terminal_metrics = None  # con `--terminal`, las `claude_metrics.Metrics` de la conversación recogida
        self.terminal_final_message = None
        self.conversation = None  # con OpenCode, la `opencode_native.Conversation` recogida
        self.agent_version = None
        self.notes = []
        self.finished_at = None
        self.duration_ms = None
        self.result = None  # el dict escrito en result.json, tras `finish()`

    # --- el flujo ---------------------------------------------------------------------------------

    def execute(self):
        """Lanza la ejecución entera y devuelve el código de salida. No lanza nada (salvo en el
        propio `finish`, si ni siquiera se puede escribir en la carpeta de resultados)."""
        with self._signal_handlers():
            try:
                self._run_all()
                self.phase = FINISH
                return self.finish()
            finally:
                if self.claim is not None:
                    self.claim.release()  # fuera del registro siempre (idempotente, no lanza)

    def _run_all(self):
        """La VM, el agente, la recogida y el borrado (los pasos 0 a 4 del docstring del módulo). No
        lanza: lo que pase queda en `outcome`, `exception`, `interrupted` y `notes`."""
        try:
            self.phase = CREATE
            self.status.update(status_mod.RUNNING)
            try:
                console.say("Creando la VM %s..." % self.vm.name)
                with self._window():
                    self.git_branch, self.git_commit = project_git.git_info(self.ctx.project)
                    self.vm.create()
                self._raise_if_stop_pending()  # una señal que cayó fuera de la ventana: sin lanzar el agente
                for aviso in self.vm.warnings:
                    console.say("Aviso: %s" % aviso)
                try:
                    self._set_runner(self._new_runner())
                    self.phase = RUN
                    if self.stop_pending:  # llegó entre la última comprobación y ahora
                        self.runner.request_stop(self.stop_pending)
                    self._run_prompt()
                    if self.ctx.then_prompt is not None and self._classify(self.outcome)[0] == status_mod.COMPLETED:
                        self._run_then()
                finally:
                    self.phase = COLLECT  # antes de soltar el runner: así una señal no cae en un hueco
                    self.runner = None
                    try:
                        self.collect()  # antes de borrar la VM, pase lo que pase
                    finally:
                        if self.agent_runner is not None:
                            self.agent_runner.shutdown()  # con OpenCode, el servidor tenía que seguir vivo para recoger
            finally:
                self._destroy_vm()
        except KeyboardInterrupt as e:
            self.interrupted = True
            console.say("Interrumpido (%s)." % getattr(e, "signal_name", "Ctrl+C"))
        except sbx.SbxError as e:
            self.exception = e
            console.say("Error de sbx: %s" % e)
        except Exception as e:  # un fallo no previsto del propio agent-sandbox: infra_error, nunca failed
            self.exception = e
            console.say("Error interno de agent-sandbox: %s: %s" % (type(e).__name__, e))
            console.say(traceback.format_exc())

    def _set_runner(self, runner):
        self.runner = self.agent_runner = runner
        self.asker = runner.asker
        if self.asker is not None:
            self.askers.append(self.asker)

    def _run_prompt(self):
        """Lanza el agente con `self.runner`, espera a que acabe (`self.outcome`) y lo apunta en `self.prompts`, si llegó
        a lanzarse, también si lo corta una excepción."""
        started = time.monotonic()
        try:
            self.outcome = self.runner.run()
        finally:
            if self.runner.proc is not None:
                ms = int(round((time.monotonic() - started) * 1000))
                self.prompts.append(result_mod.PromptRun(self.outcome, ms))

    def _run_then(self):
        """El segundo prompt (`--then-prompt`), cuando el primero ha acabado bien: otro `claude` en la misma VM."""
        first, previous = self.outcome, self.runner
        self.outcome = None  # si algo falla desde aquí, la ejecución no ha acabado como el primero
        if first.killed:  # dio su `result` pero no acababa: se mató el `sbx exec`, no lo que corre en la VM
            sbx.exec_capture(self.vm.name, KILL_CLAUDE_ARGV, timeout=CLOSE_CLAUDE_TIMEOUT_S, check=True)
        self._set_runner(self._new_runner(then=True))
        if previous.stop_requested:  # hasta esa línea, las señales iban al primero, que ya había acabado
            self.outcome = dataclasses.replace(first, stop=runner_mod.STOPPED, stop_detail=previous.stop_detail)
            return
        self._run_prompt()

    def _classify(self, outcome):
        return result_mod.classify(
            outcome, exception=self.exception, interrupted=self.interrupted,
            timeout_s=self.ctx.timeout_s, host_limit_s=self.host_limit_s,
            terminal=self.ctx.terminal, agent=self.ctx.agent,
        )

    def _new_runner(self, **extra):
        """El vigilante del agente de esta ejecución: `Runner` (Claude), `OpenCodeRunner` o, con `--terminal`,
        `TerminalRunner` (Claude) u `OpenCodeTerminalRunner`. `extra`: más opciones para él."""
        if self.ctx.terminal:
            from . import terminal_runner

            clase = (terminal_runner.OpenCodeTerminalRunner if self.ctx.agent == "opencode"
                     else terminal_runner.TerminalRunner)
        elif self.ctx.agent == "opencode":
            from . import opencode_runner

            clase = opencode_runner.OpenCodeRunner
        else:
            clase = runner_mod.Runner
        return clase(
            self.ctx, self.vm, self.status, started_monotonic=self.started,
            host_limit_s=self.host_limit_s, terminal=self.terminal, **self.runner_kwargs, **extra,
        )

    # --- señales ------------------------------------------------------------------------------------

    def _on_signal(self, signum, frame):
        """El manejador de `STOP_SIGNALS` (ver el docstring del módulo). No bloquea ni hace nada largo."""
        noted = self._note_signal(signum)
        if noted is None:
            return
        name, first = noted
        phase = self.phase
        if phase == RUN and self.runner is not None:
            if first:
                self.runner.request_stop(name)
                self._tell("Parando al agente (%s). Otra vez Ctrl+C para acabar sin recoger nada más." % name)
            else:
                self.abort_collect = True
                self._tell("No se recogerá nada más (%s)." % name)
        elif phase == CREATE:
            if self._interruptible:
                raise StopRequested(name)
            self.stop_pending = self.stop_pending or name
        elif phase == COLLECT:
            if first:
                self._tell("Recogiendo el gasto (%s). Otra vez Ctrl+C para saltárselo." % name)
            elif self._interruptible:
                self.abort_collect = True
                raise StopRequested(name)
            else:
                self.abort_collect = True
        elif phase == DESTROY:
            if self._interruptible:
                raise StopRequested(name)
            self._tell("Borrando la VM, un momento (%s)..." % name)
        else:
            self._tell("Acabando, un momento (%s)..." % name)

    def _warn(self, text):
        """Un aviso por stderr y una nota para el `error` de `result.json` (sin cambiar el estado)."""
        console.say("Aviso: %s" % text)
        self.notes.append(text)

    # --- la recogida: el gasto ----------------------------------------------------------------------

    def _must_collect(self):
        """Hay que traer la conversación para saber el gasto. Con Claude sin `--terminal`, no: viene en su `result`."""
        return self.ctx.terminal or self.ctx.agent == "opencode"

    def collect(self):
        """Lee la versión del agente y, si hace falta (`_must_collect`), saca el gasto de la conversación, que trae de la
        VM a una carpeta temporal y borra siempre. **Nunca lanza.**

        Solo vale con la VM creada y viva; si no (`vm.created` es falso), no hace nada. Un fallo se
        anota en `self.notes` y no cambia el estado de la ejecución. Una segunda señal (o la que ya
        pidió saltarse la recogida, `abort_collect`) la corta con una nota.
        """
        if not self.vm.created or self.vm.destroyed:
            return
        self._mark_end()
        self.phase = COLLECT
        if self.abort_collect:
            self._note_not_collected(self.signals[-1] if self.signals else "Ctrl+C")
            self.agent_version = self.outcome.agent_version if self.outcome is not None else None
            return
        carpeta = None
        try:
            if self._must_collect():
                carpeta = tempfile.mkdtemp(prefix="agent-sandbox-")
            with self._window():
                if carpeta is not None:
                    self._collect_conversation(carpeta)
                    self._read_usage(carpeta)
                self.agent_version = self._read_agent_version()
        except KeyboardInterrupt as e:  # la segunda señal (o un Ctrl+C sin manejador)
            self.interrupted = True
            self.abort_collect = True
            self._note_not_collected(getattr(e, "signal_name", "Ctrl+C"))
        except Exception as e:
            self._warn("No se recogió la conversación de %s: %s: %s" % (self._agent_label(), type(e).__name__, e))
        finally:
            if carpeta is not None:  # fuera de la ventana: una señal no lo deja a medias
                shutil.rmtree(carpeta, ignore_errors=True)

    def _note_not_collected(self, signal_name):
        if self._must_collect():
            self.notes.append(NOT_COLLECTED_NOTE % (self._agent_label(), signal_name))

    def _collect_conversation(self, carpeta):
        """Trae la conversación a `carpeta`. Un fallo se anota y se sigue con lo que haya llegado."""
        if self.ctx.agent == "opencode":
            self._collect_opencode(carpeta)
        else:
            self._close_claude()
            self.collection = collect_mod.collect_native(self.vm, carpeta)
        if self.collection.error:
            self._warn(self.collection.error)

    def _read_usage(self, carpeta):
        """Lee de lo recogido en `carpeta` lo que con Claude sin `--terminal` da el evento `result`: el gasto, los turnos
        y la respuesta final, y el id de la sesión. Lo que no se pueda leer se anota y queda a `null`."""
        try:
            if self.ctx.agent == "opencode":
                self._read_opencode_usage(carpeta)
            else:
                self._read_claude_usage(carpeta)
        except Exception as e:
            self._warn("No se pudieron leer las métricas de la conversación: %s: %s." % (type(e).__name__, e))

    def _read_opencode_usage(self, carpeta):
        sesion = self.agent_runner.session_id if self.agent_runner is not None else None
        if sesion is None:
            return
        if self.ctx.terminal:
            conv = opencode_native.load_every_session(carpeta, sesion, self.collection)
        else:
            conv = opencode_native.load_conversation(carpeta, sesion)
        self.conversation = conv
        for aviso in conv.warnings:
            console.say("Aviso: %s" % aviso)
        if conv.main is None:
            return
        self.session_id_found = conv.main.id
        if self.ctx.terminal:
            self.terminal_final_message = opencode_native.final_message(conv.main)
            self.terminal_metrics = claude_metrics.Metrics(**result_mod.opencode_terminal_numbers(conv))

    def _read_claude_usage(self, carpeta):
        conversaciones = claude_sessions.read_conversations(carpeta)
        if not conversaciones:
            return
        self.session_id_found = conversaciones[-1].session_id
        self.terminal_final_message = conversaciones[-1].final_message
        for conv in conversaciones:
            if not conv.readable:
                self._warn("No se pudo leer la conversación %s: faltan sus datos." % conv.session_id)
        self.terminal_metrics = claude_metrics.read_metrics(conversaciones)
        for error in self.terminal_metrics.errors:
            self._warn(error)

    def _close_claude(self):
        """Con `--terminal`, cierra con SIGTERM el `claude` que siga vivo en la VM (tras un `stop` solo murió el
        `sbx exec`): solo al cerrar la sesión escribe su `cost-state`, con el coste. Un fallo se anota y no impide
        la recogida."""
        try:
            proc = sbx.exec_capture(self.vm.name, CLOSE_CLAUDE_ARGV, timeout=CLOSE_CLAUDE_TIMEOUT_S)
            fallo = None if proc.returncode == 0 else "código %s" % proc.returncode
        except Exception as e:
            fallo = str(e)
        if fallo:
            self._warn("No se pudo cerrar Claude en la VM antes de recoger (%s): puede faltar el coste." % fallo)

    def _agent_label(self):
        return "OpenCode" if self.ctx.agent == "opencode" else "Claude"

    def _collect_opencode(self, carpeta):
        """Trae a `carpeta` el export y los mensajes de la sesión de OpenCode y los de sus sesiones hijas (subagentes), o con
        `--terminal` los de todas las sesiones, por la API del servidor, que sigue vivo (`self.agent_runner.api`; lo para
        `shutdown()` después). Un fallo queda en `self.collection.error`. Sin sesión (el servidor no llegó a crearla) no hay
        nada que recoger y la recogida queda sin error."""
        runner = self.agent_runner
        sesion = runner.session_id if runner is not None else None
        if sesion is None:
            self.collection = collect_mod.CollectInfo()
            return
        self.collection = opencode_native.collect_native(
            runner.api, carpeta, sesion, hint_children=list(runner.formatter.children()), every_session=self.ctx.terminal,
        )

    def _read_agent_version(self):
        """La versión del agente: la del evento `init` de Claude (o `GET /api/info` de OpenCode) o, si no llegó, la de
        `claude --version` (`opencode --version`) en la VM."""
        version = self.outcome.agent_version if self.outcome is not None else None
        if version:
            return version
        opencode_ = self.ctx.agent == "opencode"
        try:
            proc = sbx.exec_capture(
                self.vm.name, ["opencode" if opencode_ else "claude", "--version"], timeout=VERSION_TIMEOUT_S,
            )
        except Exception:
            return None
        if proc.returncode != 0:
            return None
        return opencode.parse_version(proc.stdout) if opencode_ else parse_version(proc.stdout)

    def _mark_end(self):
        """Fija el fin de la ejecución (una sola vez): la hora y la duración se miden al acabar el
        agente, antes de la recogida y del borrado de la VM."""
        if self.finished_at is None:
            self.finished_at = out.utc_now()
            self.duration_ms = int(round((time.monotonic() - self.started) * 1000))

    def finish(self):
        """Clasifica, escribe `result.json` y el `status.json` final, enseña el resumen y devuelve el código."""
        self._mark_end()
        self._complete_opencode_error()
        estado, error = self._classify(self.outcome)
        for prompt in self.prompts[:-1]:
            prompt.status = status_mod.COMPLETED  # si no, no habría otro detrás
        if self.prompts:
            ultimo = self.prompts[-1]
            seguido = self.outcome is not ultimo.outcome  # acabó bien, pero el siguiente no se llegó a lanzar
            ultimo.status = status_mod.COMPLETED if seguido else estado
        if self.notes:
            error = " ".join(([error] if error else []) + self.notes)
        try:
            sbx_version = sbx.version()
        except Exception:
            sbx_version = None
        commit_end, commits = self._git_end(self.git_commit)
        self.result = result_mod.build_result(
            self.ctx, estado=estado, error=error, outcome=self.outcome, started_at=self.started_at,
            finished_at=self.finished_at, duration_ms=self.duration_ms, agent_version=self.agent_version,
            sbx_version=sbx_version, git_branch=self.git_branch, git_commit=self.git_commit,
            session_id=self.session_id_found, questions=sum(a.count for a in self.askers),
            waiting_ms=sum(a.waiting_ms for a in self.askers), prompts=self.prompts,
            questions_supported=self.asker.questions_supported if self.asker is not None else True,
            conversation=self.conversation, git_commit_end=commit_end, commits=commits,
            terminal_metrics=self.terminal_metrics, terminal_final_message=self.terminal_final_message,
        )
        codigo = self.result["exit_code"]
        try:
            result_mod.write_result(self.ctx, self.result)
            self.status.update(estado)
        except OSError as e:
            console.say("Error: no se pudo escribir la carpeta de resultados: %s" % e)
            return status_mod.EXIT_CODES[status_mod.INFRA_ERROR]
        self.show_summary()
        return codigo

    def _complete_opencode_error(self):
        """Una sesión de OpenCode que falló sin que llegara su `error` por los eventos (`session.execution.failed`) lo toma
        del `idle` de la conversación recogida, para decir por qué y saber si fue de cuota."""
        info = self.outcome.opencode if self.outcome is not None else None
        if info and info.get("outcome") == opencode.FAILED and not info.get("error") and self.conversation is not None \
                and self.conversation.main is not None:
            info["error"] = opencode_native.last_error(self.conversation.main)

    def _git_end(self, start):
        """`(git_commit_end, commits)` of a `--git rw` run that started at `start`: `HEAD` now and the commits
        made since. `(None, None)` with `--git ro` or without a starting commit."""
        if self.ctx.git != "rw" or start is None:
            return None, None
        end = project_git.git_info(self.ctx.project).commit
        if end is None:
            return None, None
        return end, project_git.git_commits(self.ctx.project, start, end)

    def show_summary(self):
        """Enseña la respuesta final de cada prompt (stdout) y el resumen; el error, si lo hay, por stderr. Con `--terminal` no hay
        respuesta final (la persona ya la vio en el TUI): solo el resumen, con `?` en el coste si no se sabe."""
        datos = self.result
        for prompt in datos["prompts"]:
            if prompt["final_message"] and not self.ctx.terminal:
                console.say("\n" + prompt["final_message"], sys.stdout)
        if datos["error"] and datos["status"] != status_mod.COMPLETED:
            console.say("\nError: %s" % datos["error"])
        console.say("\n" + result_mod.format_summary(datos), sys.stdout)
