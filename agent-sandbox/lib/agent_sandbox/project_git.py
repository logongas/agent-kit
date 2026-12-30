"""Lo que se le pregunta al git del proyecto desde el host, sin escribir nada en él.

    branch, commit = git_info(project)          # `git_branch` y `git_commit` de `result.json`
    git_commits(project, start, end)            # `commits`, con `--git rw`
    subprocess.run(["git", ...], env=git_env()) # el entorno de cualquier otra orden de git

Las órdenes van sin las variables `GIT_*` que se hereden y con `LC_ALL=C`. Nada de aquí lanza: lo que git no sepa
decir (no es un repositorio, no hay git, tarda demasiado) es `None`.
"""

import os
import subprocess
from collections import namedtuple

GIT_TIMEOUT_S = 60

GitInfo = namedtuple("GitInfo", "branch commit")


def git_env():
    """El entorno de git: el del proceso sin ninguna variable `GIT_*` heredada (un `GIT_DIR` o un
    `GIT_INDEX_FILE` de fuera cambiaría de repositorio) y con `LC_ALL=C`."""
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env["LC_ALL"] = "C"
    env["GIT_TERMINAL_PROMPT"] = "0"
    return env


def _git(args, project):
    """La salida (bytes) de `git <args>` en `project`, o `None` si falla."""
    try:
        proc = subprocess.run(
            ["git", *args], cwd=project, env=git_env(), stdin=subprocess.DEVNULL, capture_output=True,
            timeout=GIT_TIMEOUT_S,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    return proc.stdout if proc.returncode == 0 else None


def _git_text(args, project):
    """La salida como texto, sin el salto final, o `None` si falla o está vacía."""
    salida = _git(args, project)
    return None if salida is None else salida.decode("utf-8", "replace").strip() or None


def git_info(project):
    """`GitInfo(branch, commit)` de `HEAD` en `project`: la rama (`None` con HEAD separado) y el
    commit (`None` si aún no hay commits). `(None, None)` si no es git o no hay git. Nunca lanza."""
    commit = _git_text(["rev-parse", "--verify", "-q", "HEAD^{commit}"], project)
    branch = _git_text(["symbolic-ref", "--short", "-q", "HEAD"], project)
    return GitInfo(branch, commit)


def git_commits(project, start, end):
    """`[{"sha", "subject"}]` of `git log start..end`, oldest first, or `None` if git cannot tell. Never raises.

    With `--git rw` the agent can write the repository config, and this runs on the host: signature display is
    turned off so that a configured `gpg.program` is never run, and replace refs are ignored so they cannot
    hide commits."""
    salida = _git([
        "--no-replace-objects", "log", "--reverse", "--topo-order", "--no-show-signature", "--no-decorate",
        "--no-color", "--encoding=UTF-8", "-z", "--format=tformat:%H%x00%s", "%s..%s" % (start, end), "--",
    ], project)
    if salida is None:
        return None
    fields = [f.decode("utf-8", "replace") for f in salida.split(b"\0")[:-1]]
    return [{"sha": sha, "subject": subject} for sha, subject in zip(fields[::2], fields[1::2])]
