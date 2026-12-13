"""La foto inicial del proyecto y `changes.patch`.

    snap = Snapshot.take_initial(ctx)       # ANTES de crear la VM
    try:
        ...                                 # la VM, el agente, la recogida
        res = snap.finish()                 # al acabar, en cualquier estado: escribe changes.patch
    finally:
        snap.cleanup()                      # siempre: borra la carpeta de la foto (también con Ctrl+C)

    with Snapshot.take_initial(ctx) as snap:    # lo mismo: `cleanup()` al salir del bloque
        ...
    branch, commit = git_info(ctx.project)  # `git_branch` y `git_commit` de `result.json`

Cómo es la foto: **el `.git` del proyecto no se toca** (ni un objeto nuevo). Se hace en un repositorio
`git init --bare` propio de la ejecución, **fuera del proyecto**, en
`${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/snapshots/<id>/`:

- si el proyecto es git, `objects/info/alternates` apunta a sus objetos (`git rev-parse
  --git-common-dir`/objects: en un worktree, los del repositorio principal) y su `info/exclude` se copia
  al del repositorio aparte (en un worktree también está en el common-dir), así los objetos que ya tiene
  el proyecto no se duplican y los nuevos se escriben en el repositorio aparte, nunca en el del proyecto;
- `git add -A -- . ':(exclude,literal)<ruta>'` con `GIT_DIR=<foto> GIT_WORK_TREE=<proyecto>
  GIT_INDEX_FILE=<foto>/index` y `git write-tree` dan el árbol inicial (`tree0`): el proyecto tal como
  está al arrancar, con sus cambios sin commitear y sus ficheros nuevos, no `HEAD`. Respeta los
  `.gitignore` y el `info/exclude` (y la configuración global de git, como cualquier `git add`);
- al acabar se hace lo mismo (con el mismo índice, que acelera el segundo `git add`) para `tree1` y
  `git diff --binary --no-renames tree0 tree1` va a `changes.patch`. `--no-renames`: un fichero movido
  son un borrado y un alta, y `files_changed` cuenta ficheros del patch, no emparejamientos.
  `files_changed` es el número de ficheros de `git diff --name-only`.
- se excluyen del árbol la carpeta de resultados (si está dentro del proyecto) y, si la carpeta de
  estado está dentro del proyecto (alguien trabajando en su `$HOME`), la de las fotos.

Las órdenes de git van sin las variables `GIT_*` que se hereden y con `LC_ALL=C`. También sirve para una
carpeta que no es git: la misma foto, sin `alternates` ni `info/exclude`.

Cualquier fallo es una `SnapshotError`, para que quien lo llame pueda seguir **sin patch** (no se
escribe `changes.patch` y `files_changed` queda `null`, con un aviso) en lugar de tumbar la ejecución.
Un `KeyboardInterrupt` (Ctrl+C) no se convierte en nada: se borra la carpeta de la foto y sigue subiendo.
"""

import os
import re
import secrets
import shutil
import subprocess
import time
from collections import namedtuple
from dataclasses import dataclass
from typing import Optional

from . import output as out

# Lo normal de git (rev-parse, init, write-tree, diff de nombres) y lo que puede tardar mucho
# (`git add` de un proyecto grande, `git diff` de muchos binarios).
QUICK_LIMIT = 60
LONG_LIMIT = 3600

GitInfo = namedtuple("GitInfo", "branch commit")


class SnapshotError(Exception):
    """No se pudo sacar la foto o el patch (git no está, un fichero ilegible, el disco...)."""


@dataclass
class SnapshotResult:
    """Lo que deja `Snapshot.finish()`."""

    files_changed: int  # ficheros de `git diff --name-only` entre la foto inicial y la final
    patch_path: str  # el `changes.patch` escrito (puede estar vacío: 0 ficheros)
    tree0: str  # el árbol inicial
    tree1: str  # el árbol final


# --- rutas -------------------------------------------------------------------------------------


def state_dir():
    """`${XDG_STATE_HOME:-~/.local/state}/agent-sandbox/`."""
    base = os.environ.get("XDG_STATE_HOME") or os.path.join(os.path.expanduser("~"), ".local", "state")
    return os.path.join(base, "agent-sandbox")


def snapshots_dir():
    """Donde van las carpetas de las fotos (una por ejecución)."""
    return os.path.join(state_dir(), "snapshots")


def _real(path):
    return os.path.realpath(os.path.abspath(path))


def _relative_inside(path, root):
    """La ruta de `path` relativa a `root` (con `/`) si está dentro de él, o `None`. Tal cual (sin
    resolver enlaces); `root` y `path` ya vienen con `realpath` de quien llama."""
    try:
        if os.path.commonpath([path, root]) != root:
            return None
    except ValueError:  # unidades distintas (Windows) o mezcla de absolutas y relativas
        return None
    rel = os.path.relpath(path, root)
    return None if rel == os.curdir else rel.replace(os.sep, "/")


# --- git ---------------------------------------------------------------------------------------


def git_env(extra=None):
    """El entorno de git: el del proceso sin ninguna variable `GIT_*` heredada (un `GIT_DIR` o un
    `GIT_INDEX_FILE` de fuera cambiaría de repositorio) y con `LC_ALL=C`; `extra` se añade encima."""
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env["LC_ALL"] = "C"
    env["GIT_TERMINAL_PROMPT"] = "0"
    env.update(extra or {})
    return env


def _git(args, *, cwd, env=None, timeout=QUICK_LIMIT, stdout=None, check=True):
    """Lanza `git <args>` y devuelve el `CompletedProcess` (con `stdout` en bytes, salvo que se dé un
    fichero). Sin entrada. Con `check`, un código distinto de 0, no encontrar git o pasar `timeout` son
    una `SnapshotError`."""
    kwargs = {"cwd": cwd, "env": git_env(env), "stdin": subprocess.DEVNULL, "timeout": timeout}
    if stdout is None:
        kwargs["stdout"] = subprocess.PIPE
    else:
        kwargs["stdout"] = stdout
    kwargs["stderr"] = subprocess.PIPE
    try:
        proc = subprocess.run(["git", *args], **kwargs)
    except FileNotFoundError:
        raise SnapshotError("No se encuentra git en el PATH: sin él no se puede sacar changes.patch.")
    except subprocess.TimeoutExpired:
        raise SnapshotError("«git %s» tardó más de %d s." % (" ".join(args[:2]), timeout))
    except OSError as e:
        raise SnapshotError("No se pudo lanzar git: %s." % (e.strerror or e))
    if check and proc.returncode != 0:
        detalle = (proc.stderr or b"").decode("utf-8", "replace").strip().splitlines()
        raise SnapshotError(
            "«git %s» falló (código %d)%s" % (" ".join(args[:2]), proc.returncode, ": " + detalle[-1] if detalle else ".")
        )
    return proc


def _git_text(args, *, cwd):
    """La salida (texto, sin el salto final) de una orden de git que pregunta algo, o `None` si falla
    (no es git, no hay git, no hay respuesta)."""
    try:
        proc = _git(args, cwd=cwd, check=False)
    except SnapshotError:
        return None
    if proc.returncode != 0:
        return None
    return proc.stdout.decode("utf-8", "replace").strip() or None


def git_info(project):
    """`GitInfo(branch, commit)` de `HEAD` en `project`: la rama (`None` con HEAD separado) y el
    commit (`None` si aún no hay commits). `(None, None)` si no es git o no hay git. Nunca lanza."""
    commit = _git_text(["rev-parse", "--verify", "-q", "HEAD^{commit}"], cwd=project)
    branch = _git_text(["symbolic-ref", "--short", "-q", "HEAD"], cwd=project)
    return GitInfo(branch, commit)


def git_commits(project, start, end):
    """`[{"sha", "subject"}]` of `git log start..end`, oldest first, or `None` if git cannot tell. Never raises.

    With `--git rw` the agent can write the repository config, and this runs on the host: signature display is
    turned off so that a configured `gpg.program` is never run, and replace refs are ignored so they cannot
    hide commits."""
    args = [
        "--no-replace-objects", "log", "--reverse", "--topo-order", "--no-show-signature", "--no-decorate",
        "--no-color", "--encoding=UTF-8", "-z", "--format=tformat:%H%x00%s", "%s..%s" % (start, end), "--",
    ]
    try:
        proc = _git(args, cwd=project, check=False)
    except SnapshotError:
        return None
    if proc.returncode != 0:
        return None
    fields = [f.decode("utf-8", "replace") for f in proc.stdout.split(b"\0")[:-1]]
    return [{"sha": sha, "subject": subject} for sha, subject in zip(fields[::2], fields[1::2])]


def is_git(project):
    """Si `project` está dentro de un repositorio git."""
    return _git_text(["rev-parse", "--git-common-dir"], cwd=project) is not None


# --- la foto -----------------------------------------------------------------------------------


def _new_id():
    """`<AAAAMMDDTHHMMSS>-<pid>-<azar>`: único y fácil de reconocer (y de limpiar) si una ejecución
    muere sin borrar su foto."""
    return "%s-%d-%s" % (time.strftime("%Y%m%dT%H%M%S"), os.getpid(), secrets.token_hex(3))


def remove_tree(path):
    """Borra una carpeta temporal (las de las fotos y la de --skills); si algo no se deja (permisos), lo intenta cambiando permisos."""

    def fix(func, p, exc_info):
        try:
            os.chmod(os.path.dirname(p), 0o700)
            os.chmod(p, 0o700)
            func(p)
        except OSError:
            pass

    shutil.rmtree(path, onerror=fix)


def remove_snapshots_of_pid(pid):
    """Borra las fotos que dejó el proceso `pid` (carpetas `<fecha>-<pid>-<azar>`), que murió sin borrarlas
    (SIGKILL, se apagó la máquina). **Quien llama comprueba que `pid` ya no vive**: aquí no se mira. No lanza."""
    patron = re.compile(r"^\d{8}T\d{6}-%d-[0-9a-f]{6}$" % int(pid))
    try:
        nombres = [n for n in os.listdir(snapshots_dir()) if patron.match(n)]
    except OSError:
        return
    for nombre in nombres:
        try:
            remove_tree(os.path.join(snapshots_dir(), nombre))
        except OSError:
            pass


class Snapshot:
    """La foto de una ejecución (ver el docstring del módulo). No se crea a mano: `take_initial`.

    - `project`, `output`: las rutas (absolutas, con `realpath`).
    - `dir`: la carpeta de la foto (`None` una vez borrada).
    - `tree0`: el árbol inicial.
    - `git_branch`, `git_commit`: de `HEAD` al empezar (`None` sin git).
    - `is_git`: si el proyecto era git (si no, sin `alternates`).
    - `excludes`: las rutas (relativas al proyecto) que no entran en el árbol.
    """

    def __init__(self, project, output, snap_dir):
        self.project = project
        self.output = output
        self.dir = snap_dir
        self.tree0 = None
        self.git_branch = None
        self.git_commit = None
        self.is_git = False
        self.excludes = []

    # --- crear ---

    @classmethod
    def take_initial(cls, ctx, *, project=None, output=None):
        """Saca la foto inicial de `ctx.project` (o de `project`) y devuelve el `Snapshot`. Para la
        carpeta de resultados usa `ctx.output` (o `output`). Lanza `SnapshotError` si no puede, sin
        dejar la carpeta de la foto; con Ctrl+C (`KeyboardInterrupt`) tampoco la deja."""
        project = _real(project or ctx.project)
        output = _real(output or ctx.output)
        snaps = snapshots_dir()
        try:
            os.makedirs(snaps, mode=0o700, exist_ok=True)
            snap_dir = os.path.join(snaps, _new_id())
            os.mkdir(snap_dir, 0o700)
        except OSError as e:
            raise SnapshotError("No se puede crear la carpeta de la foto en %s: %s." % (snaps, e.strerror or e))
        snap = cls(project, output, snap_dir)
        try:
            snap._init_repo()
            snap.tree0 = snap._write_tree()
        except BaseException as e:
            snap.cleanup()
            if isinstance(e, (OSError, UnicodeError)):
                raise SnapshotError("No se pudo sacar la foto inicial de %s: %s." % (project, getattr(e, "strerror", None) or e))
            raise
        return snap

    def _init_repo(self):
        _git(["init", "--bare", "-q", "--template=", self.dir], cwd=self.project)
        self.git_branch, self.git_commit = git_info(self.project)
        common = _git_text(["rev-parse", "--git-common-dir"], cwd=self.project)
        self.is_git = common is not None
        if self.is_git:
            objects = os.path.join(_real(os.path.join(self.project, common)), "objects")
            info = os.path.join(self.dir, "objects", "info")
            os.makedirs(info, exist_ok=True)
            with open(os.path.join(info, "alternates"), "w", encoding="utf-8") as f:
                f.write(objects + "\n")
            exclude = _git_text(["rev-parse", "--git-path", "info/exclude"], cwd=self.project)
            if exclude:
                exclude = os.path.join(self.project, exclude)
                if os.path.isfile(exclude):
                    os.makedirs(os.path.join(self.dir, "info"), exist_ok=True)
                    shutil.copyfile(exclude, os.path.join(self.dir, "info", "exclude"))
        for destino in (self.output, snapshots_dir()):
            rel = _relative_inside(destino, self.project)
            if rel:
                self.excludes.append(rel)

    def _env(self):
        return {"GIT_DIR": self.dir, "GIT_WORK_TREE": self.project, "GIT_INDEX_FILE": os.path.join(self.dir, "index")}

    def _write_tree(self):
        """`git add -A` del proyecto en el índice de la foto y `git write-tree`: el hash del árbol."""
        pathspec = ["--", "."] + [":(exclude,literal)%s" % rel for rel in self.excludes]
        env = self._env()
        _git(["-c", "core.safecrlf=false", "add", "-A", *pathspec], cwd=self.project, env=env, timeout=LONG_LIMIT)
        proc = _git(["write-tree"], cwd=self.project, env=env)
        tree = proc.stdout.decode("ascii", "replace").strip()
        if not tree:
            raise SnapshotError("«git write-tree» no devolvió ningún árbol.")
        return tree

    # --- acabar ---

    def finish(self, patch_path=None):
        """Saca la foto final, escribe `changes.patch` (`patch_path`, por defecto
        `<output>/changes.patch`) y devuelve un `SnapshotResult`. El patch se escribe de forma atómica:
        si algo falla (`SnapshotError`) no queda un `changes.patch` a medias. Se puede llamar con la VM
        ya borrada; no borra la foto (eso es `cleanup()`)."""
        if self.dir is None or self.tree0 is None:
            raise SnapshotError("La foto inicial ya no existe.")
        patch_path = os.fspath(patch_path or os.path.join(self.output, out.CHANGES_PATCH))
        try:
            tree1 = self._write_tree()
            diff = ["--no-ext-diff", "--no-textconv", "--no-color", "--no-renames", "--src-prefix=a/", "--dst-prefix=b/"]
            env = self._env()
            nombres = _git(["diff", "--name-only", "-z", "--no-renames", self.tree0, tree1], cwd=self.project, env=env, timeout=LONG_LIMIT)
            files = len([n for n in nombres.stdout.split(b"\0") if n])
            carpeta, nombre = os.path.split(patch_path)
            tmp = os.path.join(carpeta, ".%s.tmp-%d-%s" % (nombre, os.getpid(), secrets.token_hex(4)))
            try:
                with open(tmp, "wb") as f:
                    _git(["diff", "--binary", *diff, self.tree0, tree1], cwd=self.project, env=env, timeout=LONG_LIMIT, stdout=f)
                    f.flush()
                    os.fsync(f.fileno())
                os.replace(tmp, patch_path)
            except BaseException:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass
                raise
        except (OSError, UnicodeError) as e:
            raise SnapshotError("No se pudo escribir %s: %s." % (patch_path, getattr(e, "strerror", None) or e))
        return SnapshotResult(files_changed=files, patch_path=patch_path, tree0=self.tree0, tree1=tree1)

    # --- borrar ---

    def cleanup(self):
        """Borra la carpeta de la foto. Se puede llamar más de una vez y nunca lanza."""
        snap_dir, self.dir = self.dir, None
        if snap_dir:
            try:
                remove_tree(snap_dir)
            except OSError:
                pass

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.cleanup()
        return False
