"""Una ejecución de `run` de punta a punta: VM, agente, recogida, estado final y `result.json`.

    ex = Execution(ctx)
    codigo = ex.execute()       # lo que hace `cmd_run`; el código de salida de la tabla de estados

El flujo (`execute`), con la VM borrada siempre al final (`finally`):

0. **antes de crear la VM**, la foto inicial del proyecto (`snapshot.Snapshot.take_initial`), dentro de la
   misma ventana interrumpible que la creación. Si falla (`SnapshotError`) la ejecución sigue **sin
   patch** (`files_changed` queda `null`, con un aviso en `error`);
1. `Vm.create()`; `status.json` pasa a `running`;
2. `Runner.run()` lanza el agente y lo vigila hasta que acaba, se pide parar (`runner.request_stop`)
   o se pasa el límite del host (`--timeout` + 60 s). Si el agente pregunta, el runner espera la respuesta
   sin dejar de vigilar (`asking.py`): `--timeout` y las señales siguen valiendo;
3. **antes de borrar la VM**, pase lo que pase (bien, mal, timeout, stop o una excepción), `collect()`
   trae la conversación a `native/` y lee la versión del agente. Nunca lanza: un fallo se apunta en
   `self.notes` y **no cambia el estado**;
4. se borra la VM;
5. `write_artifacts()` (fase `ARTIFACTS`), ya sin la VM y en este orden: `transcript.jsonl` (tras recoger la
   conversación, `transcript.write_transcript`, con los eventos `question` y `answer` de `self.asker`) y `changes.patch` (`snap.finish()`, en cualquier estado si
   hubo foto, también `infra_error`). Cada uno solo si se pudo: sin conversación recogida no hay transcript,
   sin foto no hay patch, y tras una segunda señal (`abort_collect`) no se escribe ninguno y se anota en
   `error`. Un fallo se anota y **no cambia el estado**. La carpeta de la foto se borra siempre (`finally`
   de `execute()`, también con Ctrl+C);
6. `finish()` clasifica (`result.classify`), escribe `result.json` (el último fichero) y el `status.json`
   final (con `pending_question: null`), enseña la respuesta final y el resumen y devuelve el código.

`result.json` se escribe **siempre**, también en `infra_error`, con lo que se sepa. Lo que sale de las
fases anteriores: `tool_calls` y `subagents` del transcript (`null` si no se pudo leer la conversación; sin
sesión pero con la recogida bien hecha, `{}` y `0`), `git_branch`, `git_commit` y `files_changed` de la foto
(`git_info(project)` si no hubo foto, `files_changed` `null` sin patch), y `session_id` del agente o, si no
llegó, el de la conversación recogida. Con `--git rw`, además, `git_commit_end` (`HEAD` al acabar) y `commits`
(`_git_end`); si no hubo foto, `git_branch` y `git_commit` se leen entonces antes de lanzar el agente.

Registro de la máquina (`registry.py`): `cmd_run` se apunta antes de crear `--output` (`registry.claim`) y le da
la entrada (`claim`) a la ejecución, que le dice el nombre de la VM al construirse y la quita al acabar
`execute()` en cualquier estado (`finally`, también con Ctrl+C); `cmd_run` la quita además si algo falla antes
de `execute()`.

Ctrl+C (y SIGTERM, que usará `stop` en la fase 4): `execute()` instala sus manejadores de SIGINT y
SIGTERM mientras dura (`_signal_handlers`) y los deja como estaban. Un manejador no hace nada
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
  `abort_collect` y una nota «No se recogió la conversación», y el borrado va directo
  (`vm.destroy(clear_rules=False)`, sin esperar a quitar las reglas).
- **Borrando** (`DESTROY`): una señal corta el borrado normal y se hace el rápido; ese último ya no
  se interrumpe (no se deja una VM viva por impaciencia) y las señales solo avisan.
- **Escribiendo transcript y patch** (`ARTIFACTS`): como en la recogida, la primera señal (si no había
  otra) solo avisa y la segunda corta lo que se esté escribiendo (`abort_collect`) y lo pendiente se
  salta con una nota; los ficheros se escriben de forma atómica, así que no queda ninguno a medias.
- **Acabando** (`FINISH`: `result.json`): las señales solo avisan; no se puede dejar sin resultado.

**OpenCode** (`ctx.agent == "opencode"`): el flujo es el mismo con otro vigilante (`_new_runner` elige `OpenCodeRunner`, de
`opencode_runner.py`) y la VM se crea con `opencode`. Dos diferencias: el servidor de OpenCode **sigue vivo al acabar
`runner.run()`** y no se para hasta `runner.shutdown()`, que se llama después de `collect()` y antes de borrar la VM (la
recogida usa su API: `self.agent_runner.api`), y `collect()` llama a `_collect_opencode` en lugar de al `tar` de Claude: trae
a `native/` el export y los mensajes de la sesión y de sus hijas (`opencode_native.collect_native`). Después, el transcript
sale de `transcript.write_opencode_transcript` y `result.json` de la sesión (`RunOutcome.opencode`) y de la conversación leída
de `native/` (`_opencode_conversation`): `final_message`, `turns`, `duration_api_ms`, `models` y la suma de `tokens` y
`cost_usd` de la principal y las hijas. Con `--terminal` se recogen todas las sesiones y los números van como los de Claude
(`terminal_metrics`).

**`--terminal`** (`ctx.terminal`): el flujo es el mismo con otro vigilante (`TerminalRunner`, de `terminal_runner.py`), que abre el
TUI de Claude en la terminal de la persona y espera a que salga. No hay `result` ni `init` (`RunOutcome.result` e `init` son `None`),
y `ctx.prompt` puede ser `None`. Las señales en fase `RUN` llegan igual a `runner.request_stop`, que termina el `sbx exec`.

Los atributos que quedan para quien amplíe esto (fase 4: `stop` por SIGTERM, preguntas):

- `self.runner`: el `Runner` en marcha (`None` antes y después; también durante la recogida).
- `self.asker`: el `asking.Asker` del runner (preguntas, respuestas y tiempo esperado), que sigue ahí tras acabar el
  runner: sus `events` van al `transcript.jsonl` (`question` y `answer`) y su `count` y `waiting_ms` a `result.json`.
- `self.vm`: la VM; `self.notes`: textos que `finish()` une al `error` de `result.json`.
- `self.collection`: el `CollectInfo` de `collect()`, o `None` si no se hizo.
- `self.snap`: la foto (`Snapshot`), o `None` si no se sacó o ya se borró; `self.snap_result`: el
  `SnapshotResult` del patch, o `None`. `self.git_branch`/`self.git_commit`/`self.files_changed`,
  `self.tool_calls`/`self.subagents` y `self.session_id_found`: lo que `finish()` copia a `result.json`.
- `self.interrupted`: una interrupción cortó `execute()` sin que el runner la viera (acaba en `stopped`).
"""

import contextlib
import os
import signal
import sys
import threading
import time
import traceback

from . import claude_metrics, collect as collect_mod, opencode, opencode_native, output as out, result as result_mod, runner as runner_mod, sbx
from . import snapshot as snapshot_mod, status as status_mod, transcript as transcript_mod, vm as vm_mod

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

# Las señales que equivalen a `stop`: SIGINT (Ctrl+C) y SIGTERM (lo que usará `stop` en la fase 4).
STOP_SIGNALS = (signal.SIGINT, signal.SIGTERM)

# Las fases de una ejecución (lo que mira el manejador de señales).
CREATE, RUN, COLLECT, DESTROY, ARTIFACTS, FINISH = "create", "run", "collect", "destroy", "artifacts", "finish"

NOT_COLLECTED_NOTE = "No se recogió la conversación de %s: se interrumpió la recogida (%s)."
NOT_WRITTEN_NOTE = "No se escribió %s: se interrumpió la ejecución (%s)."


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
    """What `run` (`Execution`) and `exec` (`exec_cmd.ExecRun`) share: the SIGINT and SIGTERM handlers, the
    windows where a signal can cut what is being done and the guaranteed deletion of the VM.

    Who inherits it has `vm`, `notes`, `phase`, `signals`, `stop_pending`, `abort_collect`, `_interruptible`
    and its own `_on_signal(signum, frame)`.
    """

    @contextlib.contextmanager
    def _signal_handlers(self):
        """Instala los manejadores de SIGINT y SIGTERM y los deja como estaban al salir. Solo se puede
        en el hilo principal: en otro (tests, otros programas) no se instalan y un Ctrl+C sigue siendo
        un `KeyboardInterrupt` normal, que `execute()` también trata."""
        if threading.current_thread() is not threading.main_thread():
            yield
            return
        previos = {}
        try:
            for senal in STOP_SIGNALS:
                previos[senal] = signal.signal(senal, self._on_signal)
            yield
        finally:
            for senal, anterior in previos.items():
                signal.signal(senal, anterior)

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
            print("Aviso: %s" % self.vm.destroy_error, file=sys.stderr)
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
        self.outcome = None
        self.exception = None
        self.interrupted = False
        self.phase = None
        self.signals = []  # nombres de las señales de parada recibidas (SIGINT, SIGTERM), en orden
        self.stop_pending = None  # una señal que llegó donde no se podía cortar: se atiende al salir
        self.abort_collect = False  # saltarse la recogida y borrar sin esperar (segunda señal)
        self._interruptible = False
        self.collection = None
        self.snap = None  # la foto inicial (`Snapshot`); `None` si no se sacó o ya se borró
        self.snap_result = None  # el `SnapshotResult` de `changes.patch`, si se escribió
        self.git_branch = None
        self.git_commit = None
        self.git_known = False  # `git_branch` y `git_commit` ya salen de la foto (o de `git_info`)
        self.files_changed = None
        self.tool_calls = None
        self.subagents = None
        self.session_id_found = None  # la sesión que se leyó de la conversación recogida
        self.terminal_metrics = None  # con `--terminal`, las `claude_metrics.Metrics` de la conversación recogida
        self.terminal_final_message = None
        self.conversation = None  # con OpenCode, la `opencode_native.Conversation` leída de `native/` (`_opencode_conversation`)
        self._conversation_read = False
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
                self.phase = ARTIFACTS
                self._write_artifacts()
                self.phase = FINISH
                return self.finish()
            finally:
                self._cleanup_snapshot()  # siempre: también con Ctrl+C o un error al escribir result.json
                if self.claim is not None:
                    self.claim.release()  # y fuera del registro (idempotente, no lanza)

    def _run_all(self):
        """La VM, el agente, la recogida y el borrado (los pasos 0 a 4 del docstring del módulo). No
        lanza: lo que pase queda en `outcome`, `exception`, `interrupted` y `notes`."""
        try:
            self.phase = CREATE
            self.status.update(status_mod.RUNNING)
            try:
                print("Creando la VM %s..." % self.vm.name, file=sys.stderr)
                with self._window():
                    self._take_snapshot()
                    self.vm.create()
                self._raise_if_stop_pending()  # una señal que cayó fuera de la ventana: sin lanzar el agente
                for aviso in self.vm.warnings:
                    print("Aviso: %s" % aviso, file=sys.stderr)
                try:
                    self.runner = self.agent_runner = self._new_runner()
                    self.asker = self.runner.asker
                    self.phase = RUN
                    if self.stop_pending:  # llegó entre la última comprobación y ahora
                        self.runner.request_stop(self.stop_pending)
                    self.outcome = self.runner.run()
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
            print("Interrumpido (%s)." % getattr(e, "signal_name", "Ctrl+C"), file=sys.stderr)
        except sbx.SbxError as e:
            self.exception = e
            print("Error de sbx: %s" % e, file=sys.stderr)
        except Exception as e:  # un fallo no previsto del propio agent-sandbox: infra_error, nunca failed
            self.exception = e
            print("Error interno de agent-sandbox: %s: %s" % (type(e).__name__, e), file=sys.stderr)
            traceback.print_exc(file=sys.stderr)

    def _new_runner(self):
        """El vigilante del agente de esta ejecución: `Runner` (Claude), `OpenCodeRunner` o, con `--terminal`,
        `TerminalRunner` (Claude) u `OpenCodeTerminalRunner`."""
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
            host_limit_s=self.host_limit_s, terminal=self.terminal, **self.runner_kwargs,
        )

    # --- señales ------------------------------------------------------------------------------------

    def _on_signal(self, signum, frame):
        """El manejador de SIGINT y SIGTERM (ver el docstring del módulo). No bloquea ni hace nada largo."""
        try:
            name = signal.Signals(signum).name
        except ValueError:
            name = str(signum)
        first = not self.signals
        self.signals.append(name)
        phase = self.phase
        if phase == RUN and self.runner is not None:
            if first:
                self.runner.request_stop(name)
                self._tell("Parando al agente (%s). Otra vez Ctrl+C para no recoger la conversación." % name)
            else:
                self.abort_collect = True
                self._tell("No se recogerá la conversación (%s)." % name)
        elif phase == CREATE:
            if self._interruptible:
                raise StopRequested(name)
            self.stop_pending = self.stop_pending or name
        elif phase in (COLLECT, ARTIFACTS):
            if first:
                if phase == COLLECT:
                    self._tell("Recogiendo la conversación (%s). Otra vez Ctrl+C para saltarse la recogida." % name)
                else:
                    self._tell("Escribiendo transcript y patch (%s). Otra vez Ctrl+C para saltárselos." % name)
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

    # --- la foto, el transcript y el patch ----------------------------------------------------------

    def _take_snapshot(self):
        """La foto inicial del proyecto, antes de crear la VM. Si no se puede (`SnapshotError`) la ejecución
        sigue **sin patch**: se avisa y se anota. Un Ctrl+C la corta (y `take_initial` ya borró su carpeta)."""
        try:
            self.snap = snapshot_mod.Snapshot.take_initial(self.ctx)
        except snapshot_mod.SnapshotError as e:
            self._warn("No se sacó la foto inicial del proyecto, así que no habrá changes.patch: %s" % e)
            if self.ctx.git == "rw":
                self._git_info()  # now, not in finish(): the agent may move HEAD
        else:
            self.git_branch, self.git_commit, self.git_known = self.snap.git_branch, self.snap.git_commit, True

    def _warn(self, text):
        """Un aviso por stderr y una nota para el `error` de `result.json` (sin cambiar el estado)."""
        print("Aviso: %s" % text, file=sys.stderr)
        self.notes.append(text)

    def _cleanup_snapshot(self):
        """Borra la carpeta de la foto (idempotente, no lanza)."""
        if self.snap is not None:
            self.snap.cleanup()
            self.snap = None

    def _write_artifacts(self):
        """`transcript.jsonl` y `changes.patch`, en ese orden y siempre antes de `result.json`. **No lanza.**

        Cada uno solo si se puede: el transcript, si se recogió la conversación (aunque fuera a medias); el
        patch, si hubo foto. Si ya se pidió saltarse la recogida (`abort_collect`: una segunda señal), no se
        escribe ninguno y se anota; una señal que corta uno de ellos salta el resto. Se borra la foto."""
        try:
            pendientes = []
            if self.collection is not None:
                pendientes.append(("transcript.jsonl", self._write_transcript))
            if self.snap is not None:
                pendientes.append(("changes.patch", self._write_patch))
            saltados = []
            for nombre, escribir in pendientes:
                if self.abort_collect:
                    saltados.append(nombre)
                    continue
                try:
                    with self._window():
                        escribir()
                except KeyboardInterrupt:  # la segunda señal (o un Ctrl+C sin manejador)
                    self.interrupted = True
                    self.abort_collect = True
                    saltados.append(nombre)
                except Exception as e:  # un fallo no previsto: se anota, el estado no cambia
                    self._warn("No se escribió %s: %s: %s" % (nombre, type(e).__name__, e))
            if saltados:
                senal = self.signals[-1] if self.signals else "Ctrl+C"
                self.notes.append(NOT_WRITTEN_NOTE % (" ni ".join(saltados), senal))
        finally:
            self._cleanup_snapshot()

    def _write_transcript(self):
        """`transcript.jsonl` desde `native/claude-projects/` (con OpenCode, desde su export y sus mensajes), y de ahí
        `tool_calls` y `subagents`. Con `--terminal` van todas las conversaciones de la recogida.

        Sin sesión en la conversación recogida el transcript queda vacío: si la recogida salió bien eso
        quiere decir que el agente no hizo nada (`tool_calls` `{}` y `subagents` 0); si la recogida falló,
        no se sabe y quedan `null`. Si no se puede escribir el fichero, también `null` y una nota."""
        sesion = self.outcome.session_id if self.outcome is not None else None
        extra = self.asker.events if self.asker is not None else None
        try:
            if self.ctx.agent == "opencode":
                res = transcript_mod.write_opencode_transcript(self.ctx.output, self._opencode_conversation(), extra_events=extra)
            else:
                res = transcript_mod.write_transcript(
                    self.ctx.output, sesion, extra_events=extra, every_session=self.ctx.terminal)
        except Exception as e:  # el `OSError` de no poder escribir y cualquier fallo no previsto
            detalle = (e.strerror or e) if isinstance(e, OSError) else "%s: %s" % (type(e).__name__, e)
            self._warn("No se pudo escribir transcript.jsonl: %s." % detalle)
            return
        for aviso in res.warnings:
            print("Aviso: %s" % aviso, file=sys.stderr)
        self.session_id_found = res.session_id
        if res.session_id is None and self.collection.error:
            # No se pudo leer la conversación: no se sabe qué pasó, así que no hay transcript (uno vacío
            # diría «no pasó nada») y las cuentas quedan en `null`.
            with contextlib.suppress(OSError):
                os.unlink(res.path)
            return
        self.tool_calls = dict(res.tool_calls)
        self.subagents = res.subagents
        if self.ctx.terminal:
            if self.ctx.agent == "opencode":
                self._read_opencode_terminal_metrics()
            else:
                self._read_terminal_metrics(res)

    def _read_opencode_terminal_metrics(self):
        """Lo mismo que `_read_terminal_metrics`, de las sesiones de OpenCode. Lo que no se pudo recoger ya está anotado
        en el `error` de la recogida."""
        conv = self._opencode_conversation()
        if conv is None or conv.main is None:
            return
        try:
            self.terminal_final_message = opencode_native.final_message(conv.main)
            self.terminal_metrics = claude_metrics.Metrics(**result_mod.opencode_terminal_numbers(conv))
        except Exception as e:
            self._warn("No se pudieron leer las métricas de la conversación: %s: %s." % (type(e).__name__, e))

    def _read_terminal_metrics(self, res):
        """Lo que sin `--terminal` da el evento `result`, sacado de las conversaciones de `res`. Lo que no se pueda leer
        se anota y queda a `null`."""
        self.terminal_final_message = res.final_message
        errores = ["No se pudo leer la conversación %s: faltan sus datos." % c.session_id
                   for c in res.conversations if not c.readable]
        try:
            self.terminal_metrics = claude_metrics.read_metrics(res.conversations)
            errores += self.terminal_metrics.errors
        except Exception as e:
            errores.append("No se pudieron leer las métricas de la conversación: %s: %s." % (type(e).__name__, e))
        for error in errores:
            self._warn(error)

    def _write_patch(self):
        """`changes.patch` (con `snap.finish()`) y `files_changed`. Un fallo (`SnapshotError`) deja la
        ejecución sin patch y con una nota."""
        try:
            res = self.snap.finish()
        except snapshot_mod.SnapshotError as e:
            self._warn("No se escribió changes.patch: %s" % e)
            return
        self.snap_result = res
        self.files_changed = res.files_changed

    def collect(self):
        """Trae la conversación de la VM a `native/` y la versión del agente. **Nunca lanza.**

        Solo vale con la VM creada y viva; si no (`vm.created` es falso), no hace nada. Un fallo se
        anota en `self.notes` y no cambia el estado de la ejecución. Una segunda señal (o la que ya
        pidió saltarse la recogida, `abort_collect`) la corta con una nota.
        """
        if not self.vm.created or self.vm.destroyed:
            return
        self._mark_end()
        self.phase = COLLECT
        if self.abort_collect:
            self.notes.append(NOT_COLLECTED_NOTE % (self._agent_label(), self.signals[-1] if self.signals else "Ctrl+C"))
            self.agent_version = self.outcome.agent_version if self.outcome is not None else None
            return
        try:
            with self._window():
                if self.ctx.agent == "opencode":
                    self._collect_opencode()
                else:
                    if self.ctx.terminal:
                        self._close_claude()
                    self.collection = collect_mod.collect_native(self.vm, self.ctx)
                self.agent_version = self._read_agent_version()
        except KeyboardInterrupt as e:  # la segunda señal (o un Ctrl+C sin manejador)
            self.interrupted = True
            self.abort_collect = True
            self.notes.append(NOT_COLLECTED_NOTE % (self._agent_label(), getattr(e, "signal_name", "Ctrl+C")))
        except Exception as e:
            self.notes.append("No se recogió la conversación de %s: %s: %s" % (self._agent_label(), type(e).__name__, e))
        else:
            if self.collection is not None and self.collection.error:
                self.notes.append(self.collection.error)
                print("Aviso: %s" % self.collection.error, file=sys.stderr)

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

    def _collect_opencode(self):
        """Trae a `native/` el export y los mensajes de la sesión de OpenCode y los de sus sesiones hijas (subagentes), o con
        `--terminal` los de todas las sesiones, por
        la API del servidor, que sigue vivo (`self.agent_runner.api`; lo para `shutdown()` después). Es lo que `collect_native` hace
        con Claude: un fallo queda en `self.collection.error`. Sin sesión (el servidor no llegó a crearla) no hay nada que
        recoger y la recogida queda sin error, con el transcript vacío. `native/` ya tiene `opencode-events.jsonl` y
        `opencode-server.log`."""
        runner = self.agent_runner
        sesion = runner.session_id if runner is not None else None
        if sesion is None:
            self.collection = collect_mod.CollectInfo(dest=opencode_native.native_dir(self.ctx.output))
            return
        self.collection = opencode_native.collect_native(
            runner.api, self.ctx, sesion, hint_children=list(runner.formatter.children()), every_session=self.ctx.terminal,
        )

    def _opencode_conversation(self):
        """La `opencode_native.Conversation` de `native/` (se lee una vez), o `None` si no se recogió nada."""
        if not self._conversation_read:
            self._conversation_read = True
            if self.collection is not None:
                sesion = self.agent_runner.session_id if self.agent_runner is not None else None
                native = opencode_native.native_dir(self.ctx.output)
                if isinstance(self.collection, opencode_native.OpenCodeCollectInfo):
                    self.conversation = opencode_native.load_every_session(native, sesion, self.collection)
                else:
                    self.conversation = opencode_native.load_conversation(native, sesion)
        return self.conversation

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
        conversacion = self._opencode_conversation() if self.ctx.agent == "opencode" else None
        self._complete_opencode_error(conversacion)
        estado, error = result_mod.classify(
            self.outcome, exception=self.exception, interrupted=self.interrupted,
            timeout_s=self.ctx.timeout_s, host_limit_s=self.host_limit_s,
            terminal=self.ctx.terminal, agent=self.ctx.agent,
        )
        if self.notes:
            error = " ".join(([error] if error else []) + self.notes)
        try:
            sbx_version = sbx.version()
        except Exception:
            sbx_version = None
        branch, commit = self._git_info()
        commit_end, commits = self._git_end(commit)
        self.result = result_mod.build_result(
            self.ctx, estado=estado, error=error, outcome=self.outcome, started_at=self.started_at,
            finished_at=self.finished_at, duration_ms=self.duration_ms, agent_version=self.agent_version,
            sbx_version=sbx_version, subagents=self.subagents, tool_calls=self.tool_calls,
            git_branch=branch, git_commit=commit, files_changed=self.files_changed,
            session_id=self.session_id_found, questions=self.asker.count if self.asker is not None else 0,
            waiting_ms=self.asker.waiting_ms if self.asker is not None else 0,
            questions_supported=self.asker.questions_supported if self.asker is not None else True,
            conversation=conversacion, git_commit_end=commit_end, commits=commits,
            terminal_metrics=self.terminal_metrics, terminal_final_message=self.terminal_final_message,
        )
        codigo = self.result["exit_code"]
        try:
            result_mod.write_result(self.ctx, self.result)
            self.status.update(estado)
        except OSError as e:
            print("Error: no se pudo escribir la carpeta de resultados: %s" % e, file=sys.stderr)
            return status_mod.EXIT_CODES[status_mod.INFRA_ERROR]
        self.show_summary()
        return codigo

    def _complete_opencode_error(self, conversacion):
        """Una sesión de OpenCode que falló sin que llegara su `error` por los eventos (`session.execution.failed`) lo toma
        del `idle` de la conversación recogida, para decir por qué y saber si fue de cuota."""
        info = self.outcome.opencode if self.outcome is not None else None
        if info and info.get("outcome") == opencode.FAILED and not info.get("error") and conversacion is not None \
                and conversacion.main is not None:
            info["error"] = opencode_native.last_error(conversacion.main)

    def _git_info(self):
        """`(git_branch, git_commit)` de `HEAD` al empezar: los de la foto o, si no hubo, los de ahora."""
        if not self.git_known:
            self.git_branch, self.git_commit = snapshot_mod.git_info(self.ctx.project)
            self.git_known = True
        return self.git_branch, self.git_commit

    def _git_end(self, start):
        """`(git_commit_end, commits)` of a `--git rw` run that started at `start`: `HEAD` now and the commits
        made since. `(None, None)` with `--git ro` or without a starting commit."""
        if self.ctx.git != "rw" or start is None:
            return None, None
        end = snapshot_mod.git_info(self.ctx.project).commit
        if end is None:
            return None, None
        return end, snapshot_mod.git_commits(self.ctx.project, start, end)

    def show_summary(self):
        """Enseña la respuesta final (stdout) y el resumen; el error, si lo hay, por stderr. Con `--terminal` no hay
        respuesta final (la persona ya la vio en el TUI): solo el resumen, con `?` en el coste si no se sabe."""
        datos = self.result
        if datos["final_message"] and not self.ctx.terminal:
            print("\n" + datos["final_message"])
        if datos["error"] and datos["status"] != status_mod.COMPLETED:
            print("\nError: %s" % datos["error"], file=sys.stderr)
        print("\n" + result_mod.format_summary(datos))
