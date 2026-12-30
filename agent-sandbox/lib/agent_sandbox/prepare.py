"""Validación de `run` y carpeta de resultados inicial.

`prepare_run(args)` comprueba todas las opciones **antes de tocar `--output`** (cualquier problema es
un `UsageError`, código 2), crea la carpeta de resultados y deja en ella `request.json` y
`prompt.md` (este solo si hay prompt: con `--terminal` es opcional). Son dos pasos (`validate_run` y `create_run`) porque `run` se apunta en el registro entre
los dos (`registry.claim`: si el proyecto está ocupado, sale con `busy` sin haber tocado `--output`).
Devuelve un `RunContext` con todo lo resuelto (rutas absolutas con realpath), que es lo
que usan las tareas siguientes para lanzar la VM y el agente.
"""

import json
import os
import subprocess
import sys
from dataclasses import dataclass, field
from typing import Optional

from . import VERSION, output as out, project_git
from .errors import UsageError

AGENTS = ("claude", "opencode")
GIT_MODES = ("ro", "rw")


@dataclass
class RunContext:
    """Lo que pide un `run`, ya validado. Las rutas son absolutas y con los enlaces resueltos."""

    output: str
    project: str
    prompt: Optional[bytes]  # tal cual (UTF-8); None solo con --terminal y sin prompt
    prompt_source: Optional[str]  # "argument" | "file" | None (sin prompt)
    prompt_file: Optional[str]
    agent: str
    model: Optional[str]
    timeout_s: Optional[int]
    answerer: Optional[str]
    wait_s: Optional[int]
    requested_at: str
    request: dict = field(default_factory=dict)  # lo que hay en request.json
    git: str = "ro"  # "ro" | "rw": how the project's .git is mounted in the VM
    json_schema: Optional[str] = None  # text of the --json-schema file, as Claude gets it
    json_schema_file: Optional[str] = None
    user_config: bool = True  # False with --no-user-config: nothing of the person's skills, agents or CLAUDE.md
    skills: list = field(default_factory=list)  # the --skills folders, only with user_config False
    mounts: list = field(default_factory=list)  # the --mount folders, mounted read only in the same path
    no_ask: bool = False  # --no-ask: every question of the agent is rejected at once and it decides itself
    terminal: bool = False  # --terminal: the person works with the agent's TUI in their terminal (the prompt is optional)
    then_prompt: Optional[str] = None  # --then-prompt: a second prompt, in the same VM, if the first one completes

    @property
    def prompt_text(self):
        """El prompt como texto, o `None` si no se dio (solo con `--terminal`)."""
        return None if self.prompt is None else self.prompt.decode("utf-8")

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


def resolve_project(value, cwd=None):
    """The folder of `--project` (with realpath), which has to exist; without it, `default_project`."""
    if value is None:
        return default_project(cwd)
    project = real(value)
    if not os.path.isdir(project):
        raise UsageError("La carpeta de --project «%s» no existe." % project)
    return project


def check_git_rw_project(git, project):
    """With `--git rw`, a project inside a repository has to be the root of the repository or of a worktree: from a
    subfolder the VM would mount no `.git` at all, without saying so. Without a repository there is nothing to check."""
    if git != "rw" or os.path.lexists(os.path.join(project, ".git")):
        return
    try:
        proc = subprocess.run(
            ["git", "rev-parse", "--show-toplevel"],
            cwd=project, env=project_git.git_env(), stdin=subprocess.DEVNULL, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return
    root = proc.stdout.rstrip("\n")
    if proc.returncode == 0 and root:
        raise UsageError(
            "Con --git rw, --project tiene que ser la raíz del repositorio o del worktree: «%s» está dentro de «%s» "
            "y desde ahí la VM no ve ningún .git. Usa --project «%s» o quita --git rw." % (project, root, root)
        )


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


def _read_prompt(prompt, prompt_file, optional=False):
    """Devuelve `(bytes, prompt_source, prompt_file_absoluta_o_None)`. Con `optional` (`--terminal`), sin ninguno de
    los dos devuelve `(None, None, None)`."""
    if (prompt is None) == (prompt_file is None):
        if prompt is None and optional:
            return None, None, None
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


def _read_json_schema(schema_file):
    """Devuelve `(texto, ruta_absoluta)` del fichero de `--json-schema`: solo se comprueba que es JSON."""
    path = real(schema_file)
    if not os.path.exists(path):
        raise UsageError("El fichero de --json-schema «%s» no existe." % path)
    if not os.path.isfile(path):
        raise UsageError("--json-schema «%s» no es un fichero." % path)
    try:
        with open(path, "rb") as f:
            text = f.read().decode("utf-8")
        json.loads(text)
    except UnicodeDecodeError:
        raise UsageError("El fichero de --json-schema «%s» no es UTF-8 válido." % path)
    except ValueError as e:
        raise UsageError("El fichero de --json-schema «%s» no es JSON: %s." % (path, e))
    except OSError as e:
        raise UsageError("No se puede leer --json-schema «%s»: %s." % (path, e.strerror or e))
    return text, path


def _check_skills_dirs(values):
    """Las carpetas de `--skills`, con realpath. Cada una tiene que existir, sin `:`, y ninguna entrada puede
    estar en dos de ellas."""
    folders, owners = [], {}
    for value in values:
        if not str(value).strip():
            raise UsageError("--skills está vacío: tiene que ser una carpeta.")
        folder = real(value)
        if ":" in folder:
            raise UsageError("La carpeta de --skills «%s» tiene «:», que sbx no admite en un workspace." % folder)
        if not os.path.isdir(folder):
            raise UsageError("La carpeta de --skills «%s» no existe o no es una carpeta." % folder)
        try:
            names = sorted(os.listdir(folder))
        except OSError as e:
            raise UsageError("No se puede leer --skills «%s»: %s." % (folder, e.strerror or e))
        for name in names:
            if name in owners:
                raise UsageError(
                    "Dos carpetas de --skills tienen una entrada «%s»: «%s» y «%s»." % (name, owners[name], folder)
                )
            owners[name] = folder
        folders.append(folder)
    return folders


def check_mount_dirs(values, project):
    """Las carpetas de `--mount`, con realpath y sin repetir. Cada una tiene que existir, sin `:`, y no puede ser el
    proyecto ni contenerlo (una de dentro del proyecto sí vale)."""
    folders = []
    for value in values:
        if not str(value).strip():
            raise UsageError("--mount está vacío: tiene que ser una carpeta.")
        folder = real(value)
        if ":" in folder:
            raise UsageError("La carpeta de --mount «%s» tiene «:», que sbx no admite en un workspace." % folder)
        if not os.path.isdir(folder):
            raise UsageError("La carpeta de --mount «%s» no existe o no es una carpeta." % folder)
        if os.path.commonpath([folder, project]) == folder:
            raise UsageError(
                "La carpeta de --mount «%s» es el proyecto o lo contiene: el proyecto ya se monta." % folder
            )
        if folder not in folders:
            folders.append(folder)
    return folders


def _check_opencode_model(model):
    """OpenCode pide el modelo como `proveedor/modelo` (se parte en el primer «/»): `UsageError` si no lo es."""
    proveedor, barra, modelo = str(model).strip().partition("/")
    if not barra or not proveedor.strip() or not modelo.strip():
        raise UsageError(
            "--model para opencode tiene que ser «proveedor/modelo» (por ejemplo opencode/big-pickle): "
            "has dado «%s»." % model
        )


def _check_then_prompt(args, agent, terminal):
    """El texto de `--then-prompt` (o `None`), que solo va con Claude trabajando solo y sin `--json-schema`."""
    text = getattr(args, "then_prompt", None)
    if text is None:
        return None
    for option, given in (
        ("--agent opencode", agent == "opencode"), ("--terminal", terminal),
        ("--json-schema", getattr(args, "json_schema", None) is not None),
    ):
        if given:
            raise UsageError("--then-prompt no va con %s." % option)
    if not text.strip():
        raise UsageError("--then-prompt está vacío.")
    try:
        text.encode("utf-8")
    except UnicodeEncodeError:
        raise UsageError("El texto de --then-prompt no es UTF-8 válido.")
    return text


# Opciones que no tienen sentido con una persona delante: error de uso con `--terminal`.
def _check_terminal(args, timeout, wait, answerer, no_ask):
    """Con `--terminal` (vale para los dos agentes): sin las opciones de un agente que trabaja solo y con una terminal
    de verdad."""
    for option, given in (
        ("--answerer", answerer is not None), ("--wait", wait is not None), ("--no-ask", no_ask),
        ("--json-schema", getattr(args, "json_schema", None) is not None), ("--timeout", timeout is not None),
    ):
        if given:
            raise UsageError("--terminal no va con %s: hay una persona delante." % option)
    if not (sys.stdin.isatty() and sys.stdout.isatty()):
        raise UsageError("--terminal necesita una terminal: stdin y stdout tienen que ser una terminal.")


def validate_run(args, *, cwd=None):
    """Valida las opciones de `run` sin crear nada. Devuelve un `RunContext` sin `request` ni
    `requested_at` rellenos, o lanza `UsageError`."""
    if not getattr(args, "output", None) or not str(args.output).strip():
        raise UsageError("Falta --output <carpeta>: es la carpeta de resultados y es obligatoria.")

    terminal = bool(getattr(args, "terminal", False))
    content, source, prompt_file = _read_prompt(
        getattr(args, "prompt", None), getattr(args, "prompt_file", None), optional=terminal
    )

    agent = getattr(args, "agent", None) or "claude"
    if agent not in AGENTS:
        raise UsageError("--agent tiene que ser uno de: %s (has dado «%s»)." % (", ".join(AGENTS), agent))

    model = getattr(args, "model", None)
    if model is not None and not str(model).strip():
        raise UsageError("--model está vacío.")
    if agent == "opencode" and model is not None:
        _check_opencode_model(model)
    then_prompt = _check_then_prompt(args, agent, terminal)

    timeout = getattr(args, "timeout", None)
    timeout = None if timeout is None else positive_int(timeout, "--timeout")
    wait = getattr(args, "wait", None)
    wait = None if wait is None else positive_int(wait, "--wait")

    answerer = getattr(args, "answerer", None)
    if answerer is not None and not str(answerer).strip():
        raise UsageError("--answerer está vacío: tiene que ser una orden.")

    no_ask = bool(getattr(args, "no_ask", False))
    if terminal:
        _check_terminal(args, timeout, wait, answerer, no_ask)
    if no_ask and (answerer is not None or wait is not None):
        raise UsageError("--no-ask no va con --answerer ni con --wait: no habrá preguntas que contestar ni que esperar.")

    git = getattr(args, "git", None) or "ro"
    if git not in GIT_MODES:
        raise UsageError("--git tiene que ser uno de: %s (has dado «%s»)." % (", ".join(GIT_MODES), git))

    json_schema, json_schema_file = getattr(args, "json_schema", None), None
    if json_schema is not None:
        if agent != "claude":
            raise UsageError("--json-schema es solo para Claude: no se puede usar con --agent %s." % agent)
        json_schema, json_schema_file = _read_json_schema(json_schema)

    user_config = not getattr(args, "no_user_config", False)
    skills = getattr(args, "skills", None) or []
    if skills and user_config:
        raise UsageError(
            "--skills va con --no-user-config: no se pueden montar dos carpetas en ~/.claude/skills de la VM."
        )
    skills = _check_skills_dirs(skills)

    project = resolve_project(getattr(args, "project", None), cwd)
    check_git_rw_project(git, project)

    mounts = check_mount_dirs(getattr(args, "mount", None) or [], project)

    output = real(args.output)
    out.check_output_free(output)

    return RunContext(
        output=output, project=project, prompt=content, prompt_source=source, prompt_file=prompt_file,
        agent=agent, model=model, timeout_s=timeout, answerer=answerer, wait_s=wait, requested_at="", git=git,
        json_schema=json_schema, json_schema_file=json_schema_file, user_config=user_config, skills=skills,
        mounts=mounts, no_ask=no_ask, terminal=terminal, then_prompt=then_prompt,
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
        "then_prompt": ctx.then_prompt,
        "timeout_s": ctx.timeout_s,
        "answerer": ctx.answerer,
        "wait_s": ctx.wait_s,
        "no_ask": ctx.no_ask,
        "git": ctx.git,
        "terminal": ctx.terminal,
        "json_schema_file": ctx.json_schema_file,
        "user_config": ctx.user_config,
        "skills": ctx.skills,
        "mounts": ctx.mounts,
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
    if ctx.prompt is not None:  # sin prompt (--terminal) no hay prompt.md: un fichero vacío sería un prompt vacío
        out.write_prompt(ctx.output, ctx.prompt)
    out.write_request(ctx.output, ctx.request)
    return ctx


def prepare_run(args, *, cwd=None, now=None):
    """Valida `run`, crea `--output` con `request.json` y `prompt.md` y devuelve el `RunContext`.

    Son `validate_run` y `create_run` seguidos, **sin el registro** (`cmd_run` los llama por separado, con
    `registry.claim` en medio).

    - `args`: el `Namespace` de argparse de `run` (`output`, `prompt`, `prompt_file`, `then_prompt`, `agent`, `model`,
      `timeout`, `project`, `answerer`, `wait`, `no_ask`, `git`, `json_schema`, `no_user_config`, `skills`,
      `mount`, `terminal`).
    - Cualquier error de uso es un `UsageError` y, hasta ese punto, no se ha tocado `--output`.
    - `cwd` (para el proyecto por defecto) y `now` (la fecha de la petición, en texto) son para los tests.
    """
    return create_run(validate_run(args, cwd=cwd), now=now)
