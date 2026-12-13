"""Validación de `run` y carpeta de resultados inicial.

`prepare_run(args)` comprueba todas las opciones **antes de tocar `--output`** (cualquier problema es
un `UsageError`, código 2), crea la carpeta de resultados y deja en ella `request.json` y
`prompt.md`. Son dos pasos (`validate_run` y `create_run`) porque `run` se apunta en el registro entre
los dos (`registry.claim`: si el proyecto está ocupado, sale con `busy` sin haber tocado `--output`).
Devuelve un `RunContext` con todo lo resuelto (rutas absolutas con realpath), que es lo
que usan las tareas siguientes para lanzar la VM y el agente.
"""

import os
import subprocess
from dataclasses import dataclass, field
from typing import Optional

from . import VERSION, output as out
from .errors import UsageError

AGENTS = ("claude", "opencode")


@dataclass
class RunContext:
    """Lo que pide un `run`, ya validado. Las rutas son absolutas y con los enlaces resueltos."""

    output: str
    project: str
    prompt: bytes  # tal cual (UTF-8)
    prompt_source: str  # "argument" | "file"
    prompt_file: Optional[str]
    agent: str
    model: Optional[str]
    timeout_s: Optional[int]
    answerer: Optional[str]
    wait_s: Optional[int]
    requested_at: str
    request: dict = field(default_factory=dict)  # lo que hay en request.json

    @property
    def prompt_text(self):
        return self.prompt.decode("utf-8")

    def path(self, *parts):
        """Ruta de un fichero dentro de la carpeta de resultados."""
        return os.path.join(self.output, *parts)


def real(path):
    """Ruta absoluta con los enlaces resueltos (existan o no)."""
    return os.path.realpath(os.path.abspath(os.path.expanduser(path)))


def default_project(cwd=None):
    """La raíz git de `cwd` (`git rev-parse --show-toplevel`; en un worktree, la raíz del worktree) o,
    si no es git (o no hay git), `cwd`."""
    cwd = cwd or os.getcwd()
    try:
        proc = subprocess.run(
            ["git", "rev-parse", "--show-toplevel"],
            cwd=cwd, stdin=subprocess.DEVNULL, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return real(cwd)
    raiz = proc.stdout.strip()
    if proc.returncode != 0 or not raiz or not os.path.isdir(raiz):
        return real(cwd)
    return real(raiz)


def positive_int(value, option):
    """Un entero > 0 (para `--timeout` y `--wait`) o `UsageError`. Acepta `int` o texto."""
    if isinstance(value, bool):
        raise UsageError("%s tiene que ser un número entero de segundos mayor que 0." % option)
    try:
        number = value if isinstance(value, int) else int(str(value).strip())
    except ValueError:
        raise UsageError("%s tiene que ser un número entero de segundos mayor que 0 (has dado «%s»)." % (option, value))
    if number <= 0:
        raise UsageError("%s tiene que ser mayor que 0 (has dado %d)." % (option, number))
    return number


def _read_prompt(prompt, prompt_file):
    """Devuelve `(bytes, prompt_source, prompt_file_absoluta_o_None)`."""
    if (prompt is None) == (prompt_file is None):
        if prompt is None:
            raise UsageError("Falta el prompt: da --prompt «<texto>» o --prompt-file <fichero>.")
        raise UsageError("Da el prompt con --prompt o con --prompt-file, no con los dos.")
    if prompt is not None:
        try:
            content = prompt.encode("utf-8")
        except UnicodeEncodeError:
            raise UsageError("El texto de --prompt no es UTF-8 válido.")
        source, path = "argument", None
    else:
        path = real(prompt_file)
        if not os.path.exists(path):
            raise UsageError("El fichero de --prompt-file «%s» no existe." % path)
        if not os.path.isfile(path):
            raise UsageError("--prompt-file «%s» no es un fichero." % path)
        try:
            with open(path, "rb") as f:
                content = f.read()
            content.decode("utf-8")
        except UnicodeDecodeError:
            raise UsageError("El fichero de --prompt-file «%s» no es UTF-8 válido." % path)
        except OSError as e:
            raise UsageError("No se puede leer --prompt-file «%s»: %s." % (path, e.strerror or e))
        source = "file"
    if not content.strip():
        raise UsageError("El prompt está vacío.")
    return content, source, path


def _check_opencode_model(model):
    """OpenCode pide el modelo como `proveedor/modelo` (se parte en el primer «/»): `UsageError` si no lo es."""
    proveedor, barra, modelo = str(model).strip().partition("/")
    if not barra or not proveedor.strip() or not modelo.strip():
        raise UsageError(
            "--model para opencode tiene que ser «proveedor/modelo» (por ejemplo opencode/big-pickle): "
            "has dado «%s»." % model
        )


def validate_run(args, *, cwd=None):
    """Valida las opciones de `run` sin crear nada. Devuelve un `RunContext` sin `request` ni
    `requested_at` rellenos, o lanza `UsageError`."""
    if not getattr(args, "output", None) or not str(args.output).strip():
        raise UsageError("Falta --output <carpeta>: es la carpeta de resultados y es obligatoria.")

    content, source, prompt_file = _read_prompt(getattr(args, "prompt", None), getattr(args, "prompt_file", None))

    agent = getattr(args, "agent", None) or "claude"
    if agent not in AGENTS:
        raise UsageError("--agent tiene que ser uno de: %s (has dado «%s»)." % (", ".join(AGENTS), agent))

    model = getattr(args, "model", None)
    if model is not None and not str(model).strip():
        raise UsageError("--model está vacío.")
    if agent == "opencode" and model is not None:
        _check_opencode_model(model)

    timeout = getattr(args, "timeout", None)
    timeout = None if timeout is None else positive_int(timeout, "--timeout")
    wait = getattr(args, "wait", None)
    wait = None if wait is None else positive_int(wait, "--wait")

    answerer = getattr(args, "answerer", None)
    if answerer is not None and not str(answerer).strip():
        raise UsageError("--answerer está vacío: tiene que ser una orden.")

    if getattr(args, "project", None) is None:
        project = default_project(cwd)
    else:
        project = real(args.project)
        if not os.path.isdir(project):
            raise UsageError("La carpeta de --project «%s» no existe." % project)

    output = real(args.output)
    out.check_output_free(output)

    return RunContext(
        output=output, project=project, prompt=content, prompt_source=source, prompt_file=prompt_file,
        agent=agent, model=model, timeout_s=timeout, answerer=answerer, wait_s=wait, requested_at="",
    )


def build_request(ctx):
    """El contenido de `request.json` (contrato) para un `RunContext`."""
    return {
        "schema_version": out.SCHEMA_VERSION,
        "requested_at": ctx.requested_at,
        "agent": ctx.agent,
        "model": ctx.model,
        "project": ctx.project,
        "output": ctx.output,
        "prompt_source": ctx.prompt_source,
        "prompt_file": ctx.prompt_file,
        "timeout_s": ctx.timeout_s,
        "answerer": ctx.answerer,
        "wait_s": ctx.wait_s,
        "executor_version": VERSION,
    }


def create_run(ctx, *, now=None):
    """Crea `--output` con `request.json` y `prompt.md` para un `RunContext` ya validado (`validate_run`).

    Vuelve a comprobar que `--output` sigue libre (un `UsageError` si no). Rellena `ctx.requested_at` y
    `ctx.request`. Es lo que `run` hace después de apuntarse en el registro (`registry.claim`).
    """
    ctx.requested_at = now or out.utc_now()
    ctx.request = build_request(ctx)
    out.create_output(ctx.output)
    out.write_prompt(ctx.output, ctx.prompt)
    out.write_request(ctx.output, ctx.request)
    return ctx


def prepare_run(args, *, cwd=None, now=None):
    """Valida `run`, crea `--output` con `request.json` y `prompt.md` y devuelve el `RunContext`.

    Son `validate_run` y `create_run` seguidos, **sin el registro** (`cmd_run` los llama por separado, con
    `registry.claim` en medio).

    - `args`: el `Namespace` de argparse de `run` (`output`, `prompt`, `prompt_file`, `agent`, `model`,
      `timeout`, `project`, `answerer`, `wait`).
    - Cualquier error de uso es un `UsageError` y, hasta ese punto, no se ha tocado `--output`.
    - `cwd` (para el proyecto por defecto) y `now` (la fecha de la petición, en texto) son para los tests.
    """
    return create_run(validate_run(args, cwd=cwd), now=now)
