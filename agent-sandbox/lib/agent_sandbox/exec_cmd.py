"""`exec`: a command, with no agent, in a clean VM.

    agent-sandbox.sh exec --output DIR [--project DIR] [--timeout S] [--git ro|rw] [--mount DIR]... -- ORDEN [ARG...]

It shares with `run` the creation and deletion of the VM (`vm.Vm`: same mounts and network, without anything of the
person: no skills, agents or `CLAUDE.md`), the registry and `busy` (`registry.claim`), `status.json` and the signals
(`execution.SignalGuard`). There is no usage.

The command runs in the VM as `env -u GH_TOKEN sh -c 'exec "$@" 2>&1' sh [timeout <s>] ORDEN [ARG...]`, with the
project as working folder and no input. Its stdout and stderr, together and byte by byte, go to `<output>/exec.log` and to stdout; what
agent-sandbox says (the VM, warnings, the summary) goes to stderr. `<output>` gets `request.json` (`kind: "exec"`),
`status.json`, `exec.log` and `result.json`, the last one, with the states and exit codes of `run`
(`result.classify_exec`).

Signals (`stop`, Ctrl+C, SIGTERM, and SIGHUP when the window is closed): while creating the VM they cut the creation; with the command running the first
one kills `sbx exec` and the VM is deleted (`stopped`, 4), and a second one deletes it without removing its rules
first; once the command is over they only warn. A SIGHUP after another signal is ignored, as in `run`.
"""

import codecs
import os
import select
import signal
import subprocess
import sys
import time
import traceback
from dataclasses import dataclass, field
from typing import Optional

from . import VERSION, console, execution, output as out, prepare, registry, result as result_mod, runner as runner_mod, sbx
from . import project_git, status as status_mod, vm as vm_mod
from .errors import UsageError

KIND = "exec"
EXEC_LOG = "exec.log"

# How often stops and limits are looked at while the command says nothing.
POLL_S = 0.2
# How long the output of a command that is already over is still read.
DRAIN_S = 2.0

# stderr is joined to stdout inside the VM: `sbx exec` carries them apart and their order is lost (measured with 0.55).
MERGE_OUTPUT = ("sh", "-c", 'exec "$@" 2>&1', "sh")


@dataclass
class ExecContext:
    """What an `exec` asks for, already validated. It has what `Vm`, `Status` and the registry read of a `RunContext`."""

    output: str
    project: str
    command: list
    timeout_s: Optional[int] = None
    git: str = "ro"
    mounts: list = field(default_factory=list)
    requested_at: str = ""
    # Not options: what `list` shows as the agent, and a VM with nothing of the person.
    agent: str = KIND
    user_config: bool = False
    skills: list = field(default_factory=list)

    def path(self, *parts):
        return os.path.join(self.output, *parts)


def validate_exec(args, *, cwd=None):
    """Checks the options of `exec` without creating anything. Returns an `ExecContext` or raises `UsageError`."""
    if not getattr(args, "output", None) or not str(args.output).strip():
        raise UsageError("Falta --output <carpeta>: es la carpeta de resultados y es obligatoria.")
    command = list(getattr(args, "orden", None) or [])
    if not command or not command[0].strip():
        raise UsageError("Falta la orden: ponla detrás de «--» (exec --output <carpeta> -- <orden> [<arg>...]).")
    timeout = getattr(args, "timeout", None)
    timeout = None if timeout is None else prepare.positive_int(timeout, "--timeout")
    git = getattr(args, "git", None) or "ro"
    if git not in prepare.GIT_MODES:
        raise UsageError("--git tiene que ser uno de: %s (has dado «%s»)." % (", ".join(prepare.GIT_MODES), git))
    project = prepare.resolve_project(getattr(args, "project", None), cwd)
    prepare.check_git_rw_project(git, project)
    mounts = prepare.check_mount_dirs(getattr(args, "mount", None) or [], project)
    output = prepare.real(args.output)
    out.check_output_free(output)
    return ExecContext(output=output, project=project, command=command, timeout_s=timeout, git=git, mounts=mounts)


def create_exec(ctx):
    """Creates `--output` with its `request.json`."""
    ctx.requested_at = out.utc_now()
    out.create_output(ctx.output)
    out.write_request(ctx.output, {
        "schema_version": out.SCHEMA_VERSION,
        "kind": KIND,
        "requested_at": ctx.requested_at,
        "command": ctx.command,
        "project": ctx.project,
        "output": ctx.output,
        "timeout_s": ctx.timeout_s,
        "git": ctx.git,
        "mounts": ctx.mounts,
        "executor_version": VERSION,
    })


def _kill(proc):
    """Kills `sbx exec` and its group (SIGTERM and, 5 s later, SIGKILL). What runs in the VM dies with the VM."""
    for senal in (signal.SIGTERM, signal.SIGKILL):
        if proc.poll() is not None:
            return
        try:
            os.killpg(proc.pid, senal)
        except (ProcessLookupError, PermissionError):
            pass
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            pass


class ExecRun(execution.SignalGuard):
    """An `exec` from end to end. `ctx` has its `--output` already created; `claim` is its registry entry."""

    def __init__(self, ctx, *, claim=None):
        self.ctx = ctx
        self.vm = vm_mod.Vm(ctx, agent=vm_mod.SBX_AGENT)
        self.claim = claim
        if claim is not None:
            claim.set_sandbox(self.vm.name)  # the registry needs it to delete the VM of an orphan
        self.started_at = out.utc_now()
        self.started = time.monotonic()
        self.status = status_mod.Status(ctx, self.vm.name, started_at=self.started_at)
        self.host_limit_s = None if ctx.timeout_s is None else ctx.timeout_s + execution.HOST_MARGIN_S

        self.phase = None
        self.signals = []
        self.stop_pending = None
        self.abort_collect = False  # here: delete the VM without removing its rules first
        self._interruptible = False
        self.notes = []

        self.stop_signal = None  # what asked to stop the command
        self.host_timeout = False
        self.command_exit_code = None
        self.exception = None
        self.git_branch = None
        self.git_commit = None
        self.finished_at = None
        self.duration_ms = None
        self._terminal = sys.stdout
        self._decoder = codecs.getincrementaldecoder("utf-8")("replace")
        self._ends_line = True

    def execute(self):
        """Runs everything and returns the exit code."""
        with self._signal_handlers():
            try:
                self._run_all()
                self.phase = execution.FINISH
                return self.finish()
            finally:
                if self.claim is not None:
                    self.claim.release()

    def _run_all(self):
        """The VM, the command and the deletion. It does not raise: what happens is left in the attributes."""
        try:
            self.phase = execution.CREATE
            out.write_bytes_atomic(self.ctx.path(EXEC_LOG), b"")
            self.status.update(status_mod.RUNNING)
            try:
                self.git_branch, self.git_commit = project_git.git_info(self.ctx.project)
                console.say("Creando la VM %s..." % self.vm.name)
                with self._window():
                    self.vm.create()
                self._raise_if_stop_pending()
                for aviso in self.vm.warnings:
                    console.say("Aviso: %s" % aviso)
                self.phase = execution.RUN
                self.stop_signal = self.stop_pending  # it arrived between the last check and now
                if self.stop_signal is None:
                    self._run_command()
            finally:
                self._mark_end()
                self._destroy_vm()
        except KeyboardInterrupt as e:
            self.stop_signal = self.stop_signal or getattr(e, "signal_name", "Ctrl+C")
            console.say("Interrumpido (%s)." % self.stop_signal)
        except sbx.SbxError as e:
            self.exception = e
            console.say("Error de sbx: %s" % e)
        except Exception as e:  # a failure of agent-sandbox itself: infra_error, never failed
            self.exception = e
            console.say("Error interno de agent-sandbox: %s: %s" % (type(e).__name__, e))
            console.say(traceback.format_exc())

    def _run_command(self):
        """Launches the command in the VM and copies its output until it is over, a stop is asked or the host
        limit passes."""
        argv = self.ctx.command
        remaining = runner_mod.remaining_timeout(self.ctx.timeout_s, self.started)
        if remaining:
            argv = ["timeout", str(remaining), *argv]
        deadline = None if self.host_limit_s is None else self.started + self.host_limit_s
        with open(self.ctx.path(EXEC_LOG), "ab", buffering=0) as log:
            proc = sbx.exec(
                self.vm.name, vm_mod.without_gh_token([*MERGE_OUTPUT, *argv]), workdir=self.ctx.project,
                stderr=subprocess.STDOUT,
            )
            try:
                fd = proc.stdout.fileno()
                eof = False
                while True:
                    if self.stop_signal is not None:
                        return
                    if deadline is not None and time.monotonic() >= deadline:
                        self.host_timeout = True
                        return
                    if not eof and select.select([fd], [], [], POLL_S)[0]:
                        eof = not self._copy(fd, log)
                    elif proc.poll() is not None:
                        break
                    elif eof:
                        time.sleep(POLL_S)
                self.command_exit_code = proc.returncode
            finally:
                _kill(proc)
                # What is left in the pipe, without waiting for whoever still holds it open.
                limit = time.monotonic() + DRAIN_S
                while time.monotonic() < limit and select.select([fd], [], [], 0)[0]:
                    if not self._copy(fd, log):
                        break
                proc.stdout.close()

    def _copy(self, fd, log):
        """Copies what there is to `exec.log` and the terminal. `False` at the end of the output."""
        chunk = os.read(fd, 65536)
        if not chunk:
            return False
        log.write(chunk)
        self._ends_line = chunk.endswith(b"\n")
        if self._terminal is not None:
            try:
                raw = getattr(self._terminal, "buffer", None)
                if raw is None:  # a text stream (tests, another program)
                    self._terminal.write(self._decoder.decode(chunk))
                else:
                    self._terminal.flush()
                    raw.write(chunk)
                self._terminal.flush()
            except (OSError, ValueError):  # closed terminal: the output is still in exec.log
                console.discard(self._terminal)
                self._terminal = None
        return True

    def _on_signal(self, signum, frame):
        """The handler of `execution.STOP_SIGNALS` (see the module). It does nothing long."""
        noted = self._note_signal(signum)
        if noted is None:
            return
        name, first = noted
        if self.phase == execution.RUN:
            if first:
                self.stop_signal = name
                self._tell("Parando la orden (%s)..." % name)
            else:
                self.abort_collect = True
        elif self.phase == execution.CREATE:
            if self._interruptible:
                raise execution.StopRequested(name)
            self.stop_pending = self.stop_pending or name
        elif self.phase == execution.DESTROY:
            if self._interruptible:
                raise execution.StopRequested(name)
            self._tell("Borrando la VM, un momento (%s)..." % name)
        else:
            self._tell("Acabando, un momento (%s)..." % name)

    def _mark_end(self):
        if self.finished_at is None:
            self.finished_at = out.utc_now()
            self.duration_ms = int(round((time.monotonic() - self.started) * 1000))

    def finish(self):
        """Writes `result.json` and the final `status.json`, shows the summary and returns the exit code."""
        self._mark_end()
        estado, error = result_mod.classify_exec(
            self.command_exit_code, exception=self.exception, stopped=self.stop_signal,
            host_timeout=self.host_timeout, timeout_s=self.ctx.timeout_s, host_limit_s=self.host_limit_s,
        )
        if self.notes:
            error = " ".join(([error] if error else []) + self.notes)
        try:
            sbx_version = sbx.version()
        except Exception:
            sbx_version = None
        data = result_mod.build_exec_result(
            self.ctx, estado=estado, error=error, command_exit_code=self.command_exit_code,
            started_at=self.started_at, finished_at=self.finished_at, duration_ms=self.duration_ms,
            git_branch=self.git_branch, git_commit=self.git_commit, sbx_version=sbx_version,
        )
        try:
            result_mod.write_result(self.ctx, data)
            self.status.update(estado)
        except OSError as e:
            console.say("Error: no se pudo escribir la carpeta de resultados: %s" % e)
            return status_mod.EXIT_CODES[status_mod.INFRA_ERROR]
        if not self._ends_line:
            console.say()
        if error:
            console.say("\nError: %s" % error)
        console.say("\n" + result_mod.format_exec_summary(data))
        return data["exit_code"]


def cmd_exec(args):
    """`exec`: validates, takes its place in the registry, creates `--output` and runs. Same order as `run`: usage
    errors (2) before `busy` (6, without touching `--output`); `result.json` is written in every other case."""
    ctx = validate_exec(args)
    with registry.claim(ctx) as claim:
        with registry.stop_signals_as_interrupt():  # until `execute()` installs its handlers
            create_exec(ctx)
            run = ExecRun(ctx, claim=claim)
        return run.execute()
