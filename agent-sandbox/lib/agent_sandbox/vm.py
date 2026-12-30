"""La VM de una ejecución: nombre, montajes, red, `CLAUDE.md` de la persona y borrado garantizado.

Uso (lo que hace `run` por dentro):

    with vm.Vm(ctx) as v:             # comprueba, crea, pone la red y el CLAUDE.md
        ...  sbx.exec(v.name, vm.agent_argv([...]), workdir=ctx.project, interactive=True)
    # al salir, pase lo que pase (también con excepciones y Ctrl+C), se quitan sus reglas y se borra

`Vm(ctx)` solo genera el nombre (`v.name` ya vale, p. ej. para `status.json`); nada se toca en sbx
hasta `create()` (que hace el `with` al entrar). `destroy()` es idempotente. Cualquier fallo de sbx
o de lo que se prepara es una `VmError`, que es una `SbxError`: quien llama la convierte en
`infra_error` (código 5) igual que las de `sbx.py`.

Qué se monta, todo en la misma ruta que en el host (el orden es el de `sbx create`; el primero es el
proyecto, el único con escritura salvo con `--git rw`):

1. el proyecto;
2. su `.git`, `:ro`. En un worktree `.git` es un fichero: ese fichero y el `git rev-parse
   --git-common-dir` (el `.git` del repositorio principal), `:ro`. Con `--git rw` las carpetas van sin `:ro`,
   para que el agente pueda hacer commits, pero lo que el git de la máquina real ejecuta o lee como
   configuración se vuelve a montar encima `:ro` (ver `git_rw_workspaces`: `hooks`, `config`, también los de
   los submódulos, y el fichero `.git` de un worktree). Ese `:ro` de dentro de una carpeta con escritura solo
   lo impone la VM: con `sudo` dentro de ella se puede quitar, y deja de valer si la máquina real reemplaza el
   fichero durante la ejecución (un `git config`) (medido con sbx 0.55);
3. `--output`, `:ro`, si está dentro del proyecto (el agente no puede tocar sus resultados);
4. los destinos de los enlaces de `<proyecto>/.claude/{skills,agents}/*` y `~/.claude/{skills,agents}/*`
   que estén fuera del proyecto, `:ro`, reducidos a las carpetas mínimas (los del kit, a
   `<kit>/skills` y `<kit>/agents`);
5. `~/.claude/skills` y `~/.claude/agents`, `:ro`, en `/home/agent/.claude/...` (ahí los busca Claude).

Con `--no-user-config` no se monta nada de 4 ni de 5 ni se añade el `CLAUDE.md` de la persona. Con `--skills DIR`
(solo con la anterior) se monta `:ro`, como `/home/agent/.claude/skills`, una carpeta temporal del host con la
copia de las entradas de cada `DIR` (ver `compose_skills`), que `Vm.destroy` borra. Son copias y no enlaces porque
los destinos de un enlace no se ven dentro de la VM.

Cada `--mount DIR` se monta `:ro` en la misma ruta (ver `_add_mount`): no se repite lo que ya está montado de solo
lectura, va delante de lo que contenga y los destinos de los enlaces que caen dentro de él no se montan aparte. Uno
de dentro de una carpeta con escritura (el proyecto) solo lo impone la VM, como los `:ro` de `--git rw`.

Con `--agent opencode` la VM se crea igual pero con `sbx create ... opencode ...` (`Vm.agent`): los mismos montajes, red y
comprobaciones. OpenCode lee `~/.claude/skills` pero no `~/.claude/agents`; esos montajes se dejan igualmente (solo lectura,
sin coste, y los enlaces de `<proyecto>/.claude/agents` siguen apuntando a algo que existe). El `~/.claude/CLAUDE.md` de la
persona se añade al final de `/home/agent/.config/opencode/AGENTS.md` (donde OpenCode carga las instrucciones del kit de sbx),
con la misma cabecera de comentario.

La red es `allow **` y `deny` de las redes privadas, la local y los alias de la máquina real (ver
`DENIED_NETWORKS`). El `GH_TOKEN` del sandbox no se toca aquí: se quita al lanzar el agente con
`agent_argv()`, que además le dice que está en el sandbox (`AGENT_KIT_SITIO=sandbox`), o la orden de `exec`, que no lleva
agente, con `without_gh_token()`.

Las señales: un SIGINT llega como `KeyboardInterrupt` y el `with` (o el `create()` a medias) borra la
VM. Un SIGTERM no: quien lo quiera tratar (el vigilante de la ejecución) instala su manejador y
llama a `destroy()`.
"""

import os
import re
import secrets as _secrets
import shutil
import subprocess
import tempfile

from . import sbx, template

# Prefijo de todos los sandboxes de agent-sandbox (los de otras herramientas no lo llevan).
NAME_PREFIX = "agent-sandbox-"
# Lo que cabe entre el prefijo y el `-<6 hex>` final: sbx no admite nombres de más de 63 caracteres.
SLUG_MAX = 63 - len(NAME_PREFIX) - 7
# Si el repositorio y la carpeta no caben enteros, los caracteres que el repositorio tiene asegurados.
REPO_MIN = 20
SLUG_EMPTY = "p"

# El agente de sbx con el que se crea la VM por defecto (la plantilla propia parte de la imagen de Claude).
# Con `--agent opencode` se crea con `opencode` (`sbx create ... opencode ...`): mismos montajes y red.
SBX_AGENT = "claude"

# Dónde buscan Claude y OpenCode las instrucciones dentro de la VM. La persona añade las suyas
# (`~/.claude/CLAUDE.md` del host) al final del fichero del agente que se lanza, sin tocar el del otro.
VM_HOME = "/home/agent"
VM_CLAUDE_MD = VM_HOME + "/.claude/CLAUDE.md"
VM_OPENCODE_MD = VM_HOME + "/.config/opencode/AGENTS.md"

# El `settings.json` que sbx escribe al crear la VM con `hooks` y `statusLine` que llaman a
# `/usr/local/bin/sbx-claude-hook`, que no existe en la plantilla: fallan en cada mensaje. Se quitan esas dos
# claves (y solo esas) con `python3 -c`, sin shell. Si el fichero no existe, no se hace nada.
VM_CLAUDE_SETTINGS = VM_HOME + "/.claude/settings.json"
SBX_SETTINGS_KEYS = ("hooks", "statusLine")
REMOVE_SBX_HOOKS_SCRIPT = (
    "import json, os, sys\n"
    "ruta = sys.argv[1]\n"
    "if os.path.exists(ruta):\n"
    "    with open(ruta, encoding='utf-8') as f:\n"
    "        datos = json.load(f)\n"
    "    for clave in sys.argv[2:]:\n"
    "        datos.pop(clave, None)\n"
    "    with open(ruta, 'w', encoding='utf-8') as f:\n"
    "        json.dump(datos, f, indent=2)\n"
    "        f.write('\\n')\n"
)

# Red: se permite todo y se deniega la red local y la máquina real (medido con sbx 0.55: `allow **`
# solo llegaba a `host.docker.internal:3000`, que es el `localhost:3000` del host). Un `deny` del
# mismo sandbox gana al `allow`. sbx acepta las tres formas de IPv6 tal cual.
ALLOW_ALL = "**"
DENIED_NETWORKS = (
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "169.254.0.0/16", "100.64.0.0/10",
    "fc00::/7", "fe80::/10", "::1/128",
    "host.docker.internal", "gateway.docker.internal", "localhost",
)

# Prefix of the host temporary folder that gathers the --skills entries.
SKILLS_PREFIX = "agent-sandbox-skills-"

# El secreto global de sbx que no puede existir, y la orden que lo quita.
FORBIDDEN_SECRET = "github"
REMOVE_SECRET_COMMAND = "sbx secret rm github --force"

# Variable del entorno de la VM, de origen desconocido, que se quita al lanzar el agente.
GH_TOKEN_VAR = "GH_TOKEN"

# Dice a los skills del agente dónde corren (lo leen `do-plan-aplicar` y `planes.py`).
SITE_ENV = "AGENT_KIT_SITIO=sandbox"


class VmError(sbx.SbxError):
    """No se ha podido preparar o borrar la VM (o no se puede arrancar la ejecución en este estado).

    Es una `SbxError`: acaba en `infra_error` (5), igual que los fallos de `sbx.py`.
    """


def without_gh_token(argv):
    """`env -u GH_TOKEN <argv>`: la orden, sin el `GH_TOKEN` de la VM."""
    return ["env", "-u", GH_TOKEN_VAR, *argv]


def agent_argv(argv):
    """`env -u GH_TOKEN AGENT_KIT_SITIO=sandbox <argv>`: la orden que lanza el agente, que así sabe dónde está."""
    return without_gh_token([SITE_ENV, *argv])


# --- nombre -----------------------------------------------------------------------------------


def slug(text):
    """`text` en minúsculas, sin lo que no sea `[a-z0-9]` (cada racha es un `-`) y sin guiones en los extremos."""
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def repo_from_url(url):
    """La última parte de la URL de un repositorio, sin `.git`; vacío si no la tiene. De una URL solo se mira la
    ruta: lo de antes (`https://usuario:token@host`) y lo de después (`?...`) puede llevar credenciales."""
    if "://" in url:
        url = re.split(r"[?#]", url.split("://", 1)[1])[0].partition("/")[2]
    nombre = re.split(r"[/:]", url.rstrip("/"))[-1]
    return nombre[:-len(".git")] if nombre.endswith(".git") else nombre


def project_slug(project):
    """`<repositorio>-<carpeta>`, con el repositorio de `origin`, o solo la carpeta (`p` si queda vacía) si no se
    puede leer `origin` o los dos se llaman igual. Solo se recorta, por el final, si no cabe en `SLUG_MAX`."""
    carpeta = slug(os.path.basename(os.path.normpath(project))) or SLUG_EMPTY
    repo = slug(repo_from_url(_git(project, "remote", "get-url", "origin") or ""))
    if not repo or repo == carpeta:
        return carpeta[:SLUG_MAX].strip("-")
    caben = SLUG_MAX - 1  # el guion entre los dos
    if len(repo) + len(carpeta) > caben:
        repo = repo[:max(REPO_MIN, caben - len(carpeta))].strip("-")
        carpeta = carpeta[:caben - len(repo)].strip("-")
    return "%s-%s" % (repo, carpeta)


def make_name(project):
    """`agent-sandbox-<repositorio>-<carpeta>-<6 hex aleatorios>`, o sin el repositorio (ver `project_slug`).
    Nunca pasa de 63 caracteres ni acaba en `-`."""
    return "%s%s-%s" % (NAME_PREFIX, project_slug(project), _secrets.token_hex(3))


# --- comprobaciones previas -------------------------------------------------------------------


def check_secrets():
    """Falla si sbx tiene el secreto global `github`: su proxy lo pondría en las peticiones de todos
    los sandboxes y el agente podría escribir en GitHub."""
    if FORBIDDEN_SECRET in sbx.secrets():
        raise VmError(
            "sbx tiene un secreto global «%s»: su proxy pone esas credenciales en las peticiones de "
            "todos los sandboxes y el agente podría escribir en GitHub. Quítalo con «%s» y vuelve "
            "a lanzar la ejecución." % (FORBIDDEN_SECRET, REMOVE_SECRET_COMMAND)
        )


def check_template():
    """Falla si sbx no tiene la plantilla propia (`agent-sandbox:latest`)."""
    if not template.exists():
        raise VmError(
            "Falta la plantilla %s en sbx: lanza «agent-sandbox.sh setup» para construirla." % template.REF
        )


# --- rutas -------------------------------------------------------------------------------------


def _inside(path, root):
    """`path` es `root` o está dentro de él (rutas absolutas ya normalizadas)."""
    return path == root or path.startswith(root.rstrip(os.sep) + os.sep)


def _real(path):
    return os.path.realpath(os.path.abspath(path))


def _git(project, *args):
    try:
        proc = subprocess.run(
            ["git", *args], cwd=project, stdin=subprocess.DEVNULL, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return proc.stdout.strip() if proc.returncode == 0 else None


def _common_dir_from_file(project, dotgit):
    """Plan B si `git rev-parse` no responde: lee el `gitdir: <ruta>` del fichero `.git`. En un worktree
    esa ruta es `<principal>/.git/worktrees/<n>`: el repositorio principal está dos carpetas más arriba."""
    try:
        with open(dotgit, encoding="utf-8", errors="replace") as f:
            primera = f.readline().strip()
    except OSError:
        return None
    if not primera.startswith("gitdir:"):
        return None
    gitdir = _real(os.path.join(project, primera[len("gitdir:"):].strip()))
    if os.path.basename(os.path.dirname(gitdir)) == "worktrees":
        return os.path.dirname(os.path.dirname(gitdir))
    return gitdir


def git_paths(project):
    """Las rutas de git que se montan (`:ro` salvo con `--git rw`, ver `git_rw_workspaces`):
    `[<proyecto>/.git]` en un repositorio normal;
    `[<proyecto>/.git, <.git del repositorio principal>]` en un worktree (`.git` es un fichero);
    `[]` si no hay `.git`. Si el `.git` no es una carpeta y no se encuentra el del repositorio
    principal, es una `VmError`: sin él el agente podría escribir en el repositorio real."""
    dotgit = os.path.join(project, ".git")
    if os.path.isdir(dotgit) and not os.path.islink(dotgit):
        return [dotgit]
    if not os.path.lexists(dotgit):
        return []
    comun = _git(project, "rev-parse", "--git-common-dir")
    if comun:
        comun = _real(os.path.join(project, comun))
    else:
        comun = _common_dir_from_file(project, dotgit)
    if not comun or not os.path.isdir(comun):
        raise VmError(
            "No se encuentra el .git del repositorio principal de «%s» (git rev-parse --git-common-dir): "
            "sin montarlo de solo lectura el agente podría escribir en él." % project
        )
    return [dotgit] if comun == dotgit else [dotgit, comun]


def git_rw_workspaces(project, warnings):
    """The git workspaces of `--git rw`: the git folders writable and, mounted over them `:ro`, what git on the
    host runs or reads as configuration. Returns `RUTA[:ro]` texts, parents before children.

    Protected: `hooks`, `config` and `config.worktree` of the common git dir and of every submodule git dir,
    `commondir` and `config.worktree` of every linked worktree, and the `.git` file of a worktree project. The
    folders in between (`modules/...`, `worktrees/<n>`) are mounted too (writable) so that they are mount points:
    otherwise they could be renamed and recreated without the `:ro` files. A missing `hooks` or `config` (and
    `config.worktree` with `extensions.worktreeConfig`) is created empty on the host, or the agent could create it.

    The guest is what enforces these `:ro`: root inside the VM can lift them, and a file replaced on the host during
    the run (`git config` writes `config` that way) is writable again in the VM. A `commondir` created in the common
    git dir itself is not prevented either: there is no file to mount over.
    """
    paths = git_paths(project)
    if not paths:
        return []
    dotgit, common = paths[0], paths[-1]
    workspaces = []
    if os.path.islink(dotgit):
        warnings.append("%s es un enlace: con --git rw el agente puede cambiar a dónde apunta." % dotgit)
        workspaces.extend(paths[:-1])
    elif os.path.isfile(dotgit):
        workspaces.append(dotgit + ":ro")  # it says where the host reads config and hooks from
    workspaces.append(common)
    _protect_git_dir(common, workspaces, warnings)
    return workspaces


def _protect_git_dir(gitdir, workspaces, warnings):
    """Appends to `workspaces` the protections of one repository git dir, its linked worktrees and submodules."""
    worktree_config = _git(
        gitdir, "config", "--file", os.path.join(gitdir, "config"), "--type=bool", "--get",
        "extensions.worktreeConfig",
    ) == "true"

    def readonly(path, *, create=None):
        if not os.path.lexists(path):
            if create is None:
                return
            try:
                if create == "dir":
                    os.mkdir(path)
                else:
                    open(path, "a").close()
            except OSError as e:
                raise VmError("No se puede crear %s para montarlo de solo lectura: %s." % (path, e.strerror or e))
        if os.path.islink(path):
            warnings.append("%s es un enlace: con --git rw el agente puede cambiar a dónde apunta." % path)
        workspaces.append(path + ":ro")

    readonly(os.path.join(gitdir, "hooks"), create="dir")
    readonly(os.path.join(gitdir, "config"), create="file")
    readonly(os.path.join(gitdir, "config.worktree"), create="file" if worktree_config else None)

    worktrees = os.path.join(gitdir, "worktrees")
    if os.path.isdir(worktrees):
        workspaces.append(worktrees)
        for name in sorted(os.listdir(worktrees)):
            linked = os.path.join(worktrees, name)
            if not os.path.isdir(linked):
                continue
            workspaces.append(linked)
            readonly(os.path.join(linked, "commondir"))
            readonly(os.path.join(linked, "config.worktree"), create="file" if worktree_config else None)
            _protect_submodules(os.path.join(linked, "modules"), workspaces, warnings)
    _protect_submodules(os.path.join(gitdir, "modules"), workspaces, warnings)


def _protect_submodules(folder, workspaces, warnings):
    """A submodule name can have slashes, so the git dirs can be several folders down `modules`."""
    if not os.path.isdir(folder) or os.path.islink(folder):
        return
    workspaces.append(folder)
    for name in sorted(os.listdir(folder)):
        path = os.path.join(folder, name)
        if not os.path.isdir(path) or os.path.islink(path):
            continue
        if os.path.isfile(os.path.join(path, "HEAD")):
            workspaces.append(path)
            _protect_git_dir(path, workspaces, warnings)
        else:
            _protect_submodules(path, workspaces, warnings)


def _add_mount(workspaces, path, warnings):
    """Adds the `--mount` folder `path` to `workspaces` (all of them `RUTA[:ro]` so far), parents before children.

    Nothing is added if the closest mounted folder that holds it is already read only. A folder that `--git rw` mounts
    writable stays writable (the same path cannot be mounted twice), with a warning.
    """
    mounted = [(w[:-len(":ro")], True) if w.endswith(":ro") else (w, False) for w in workspaces]
    holders = [(folder, readonly) for folder, readonly in mounted if _inside(path, folder)]
    if holders:
        folder, readonly = max(holders, key=lambda holder: len(holder[0]))
        if readonly:
            return
        if folder == path:
            warnings.append("--mount %s: --git rw la monta con escritura y así se queda." % path)
            return
    index = next((i for i, (folder, _) in enumerate(mounted) if _inside(folder, path)), len(workspaces))
    workspaces.insert(index, path + ":ro")


def _link_targets(project, home, warnings):
    """Los destinos (realpath) de los enlaces de `.claude/skills` y `.claude/agents` del proyecto y de
    `home`. En el proyecto, si la propia carpeta es un enlace, también su destino. Los rotos se
    saltan con un aviso."""
    destinos = []
    for base, es_proyecto in ((project, True), (home, False)):
        for sub in ("skills", "agents"):
            carpeta = os.path.join(base, ".claude", sub)
            if not os.path.isdir(carpeta):
                continue
            # La carpeta de `home` va montada entera en /home/agent: su propio enlace no hace falta.
            if es_proyecto and os.path.islink(carpeta):
                destinos.append(os.path.realpath(carpeta))
            try:
                entradas = sorted(os.listdir(carpeta))
            except OSError as e:
                warnings.append("No se puede leer %s: %s." % (carpeta, e.strerror or e))
                continue
            for entrada in entradas:
                ruta = os.path.join(carpeta, entrada)
                if not os.path.islink(ruta):
                    continue
                destino = os.path.realpath(ruta)
                if not os.path.exists(destino):
                    warnings.append("El enlace %s está roto: no se monta." % ruta)
                    continue
                destinos.append(destino)
    return destinos


def reduce_mounts(targets, project, kit, warnings=None):
    """Reduce los destinos de los enlaces a las carpetas mínimas que hay que montar `:ro`.

    - Un destino dentro del proyecto no se monta (ya está).
    - Uno que contiene al proyecto tampoco (montaría por encima del proyecto con escritura): se avisa.
    - Los que están en `<kit>/skills` o `<kit>/agents` se sustituyen por esa carpeta (salvo que el
      proyecto esté dentro de ella: entonces cada uno por su cuenta).
    - No se monta lo mismo dos veces ni una carpeta dentro de otra.

    Devuelve la lista ordenada de rutas.
    """
    warnings = warnings if warnings is not None else []
    raices = [os.path.join(kit, "skills"), os.path.join(kit, "agents")] if kit else []
    candidatos = set()
    for destino in targets:
        if _inside(destino, project):
            continue
        if _inside(project, destino):
            warnings.append("%s contiene al proyecto: no se monta de solo lectura." % destino)
            continue
        raiz = next((r for r in raices if _inside(destino, r) and not _inside(project, r)), None)
        candidatos.add(raiz or destino)
    elegidos = []
    for ruta in sorted(candidatos):
        if not any(_inside(ruta, otra) for otra in elegidos):
            elegidos.append(ruta)
    return elegidos


def _kit_dir():
    """La raíz del kit: cuatro carpetas por encima de este fichero (`<kit>/agent-sandbox/lib/agent_sandbox/vm.py`)."""
    return os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.realpath(__file__)))))


def _remove_tree(path):
    """Borra una carpeta temporal (la de --skills); si algo no se deja (permisos), lo intenta cambiando permisos."""

    def fix(func, p, exc_info):
        try:
            os.chmod(os.path.dirname(p), 0o700)
            os.chmod(p, 0o700)
            func(p)
        except OSError:
            pass

    shutil.rmtree(path, onerror=fix)


def compose_skills(folders, warnings):
    """Creates a temporary host folder with a copy of every entry of `folders` (`--skills`) and returns its path.

    Links are followed, so the copy is self contained: the VM would not see their targets. A broken link is skipped
    with a warning. Raises `VmError` (leaving no folder behind) if something cannot be copied. Names repeated between
    folders are rejected before (`prepare.validate_run`).
    """
    composed = tempfile.mkdtemp(prefix=SKILLS_PREFIX)
    try:
        os.chmod(composed, 0o755)  # mkdtemp gives 0700; the VM user has to read it
        for folder in folders:
            for name in sorted(os.listdir(folder)):
                source, target = os.path.join(folder, name), os.path.join(composed, name)
                if not os.path.exists(source):
                    warnings.append("El enlace %s está roto: no se copia." % source)
                elif os.path.isdir(source):
                    shutil.copytree(source, target, ignore_dangling_symlinks=True)
                else:
                    shutil.copy2(source, target)
    except OSError as e:  # shutil.Error too
        _remove_tree(composed)
        raise VmError("No se pueden copiar las carpetas de --skills: %s" % e)
    except BaseException:
        _remove_tree(composed)
        raise
    return composed


def plan_workspaces(ctx, *, home=None, kit=None, skills_dir=None):
    """Calcula los workspaces de `sbx create` (ver el docstring del módulo).

    Devuelve `(workspaces, warnings)`: la lista de textos `RUTA[:DESTINO][:ro]` (el proyecto, el
    primero) y los avisos para la persona (enlaces rotos, etc.). `home` y `kit` son para los tests;
    `skills_dir` es la carpeta compuesta con `--skills` (`compose_skills`), si la hay.
    Lanza `VmError` si una ruta imprescindible tiene `:` (sbx no la admitiría) o no se encuentra el
    `.git` del repositorio principal.
    """
    home = _real(home or os.path.expanduser("~"))
    kit = _real(kit) if kit else _kit_dir()
    project = ctx.project
    warnings = []

    def esencial(ruta):
        if ":" in ruta:
            raise VmError("La ruta «%s» tiene «:», que sbx no admite en un workspace." % ruta)
        return ruta

    workspaces = [esencial(project)]
    if ctx.git == "rw":  # no credentials either way, so the agent can never push
        for workspace in git_rw_workspaces(project, warnings):
            esencial(workspace[:-len(":ro")] if workspace.endswith(":ro") else workspace)
            workspaces.append(workspace)
    else:
        for ruta in git_paths(project):
            workspaces.append(esencial(ruta) + ":ro")
    if ctx.output != project and _inside(ctx.output, project):
        workspaces.append(esencial(ctx.output) + ":ro")

    if ctx.user_config:
        destinos = _link_targets(project, home, warnings)
        for ruta in reduce_mounts(destinos, project, kit, warnings):
            if any(_inside(ruta, folder) for folder in ctx.mounts):
                continue  # the --mount folder already brings it
            if ":" in ruta:
                warnings.append("La ruta «%s» tiene «:», que sbx no admite: no se monta." % ruta)
                continue
            if ruta not in workspaces and ruta + ":ro" not in workspaces:
                workspaces.append(ruta + ":ro")

    for ruta in sorted(ctx.mounts):
        _add_mount(workspaces, esencial(ruta), warnings)

    if not ctx.user_config:
        if skills_dir:
            workspaces.append("%s:%s/.claude/skills:ro" % (esencial(skills_dir), VM_HOME))
        return workspaces, warnings

    for sub in ("skills", "agents"):
        fuente = os.path.join(home, ".claude", sub)
        if os.path.isdir(fuente):
            fuente = os.path.realpath(fuente)
            if ":" in fuente:
                warnings.append("La ruta «%s» tiene «:», que sbx no admite: no se monta." % fuente)
                continue
            workspaces.append("%s:%s/.claude/%s:ro" % (fuente, VM_HOME, sub))
    return workspaces, warnings


def instructions_command(agent):
    """La orden (para `sh -c`) que añade lo que le llega por stdin al fichero de instrucciones del agente en la
    VM: `CLAUDE.md` con Claude y `AGENTS.md` de OpenCode (`/home/agent/.config/opencode/`) con OpenCode."""
    if agent == "opencode":  # la carpeta ya existe en la VM de OpenCode; el `mkdir` es solo por si acaso
        return "mkdir -p %s && cat >> %s" % (VM_OPENCODE_MD.rsplit("/", 1)[0], VM_OPENCODE_MD)
    return "cat >> " + VM_CLAUDE_MD


def claude_md_addition(home=None):
    """Lo que se añade al `CLAUDE.md` de la VM (o al `AGENTS.md` de OpenCode): una línea en blanco, un
    comentario que dice de dónde viene y el `~/.claude/CLAUDE.md` de la persona. `None` si no existe o está vacío."""
    ruta = os.path.join(_real(home or os.path.expanduser("~")), ".claude", "CLAUDE.md")
    try:
        with open(ruta, "rb") as f:
            contenido = f.read()
    except OSError:
        return None
    if not contenido.strip():
        return None
    cabecera = (
        "\n<!-- Instrucciones personales de la persona (~/.claude/CLAUDE.md de su ordenador), "
        "añadidas por agent-sandbox -->\n"
    ).encode("utf-8")
    if not contenido.endswith(b"\n"):
        contenido += b"\n"
    return cabecera + contenido


def remove_sbx_hooks_argv():
    """La orden (sin shell) que quita de `~/.claude/settings.json` de la VM los `hooks` y el `statusLine` de sbx."""
    return ["python3", "-c", REMOVE_SBX_HOOKS_SCRIPT, VM_CLAUDE_SETTINGS, *SBX_SETTINGS_KEYS]


def git_identity(project, environ=None):
    """The identity git would use on the host for `project`: `({"user.name": ..., "user.email": ...}, warnings)`.

    Each value comes from `GIT_AUTHOR_NAME` / `GIT_AUTHOR_EMAIL` and, without it, from `git config` read in the
    project. A value that is not found is left out, with a warning: no identity is made up.
    """
    environ = os.environ if environ is None else environ
    identity, missing = {}, []
    for key, variable in (("user.name", "GIT_AUTHOR_NAME"), ("user.email", "GIT_AUTHOR_EMAIL")):
        value = environ.get(variable) or _git(project, "config", "--get", key)
        if value:
            identity[key] = value
        else:
            missing.append(key)
    warnings = []
    if missing:
        warnings.append(
            "No hay %s de git para %s: no se configura en la VM y el agente no podrá hacer commits."
            % (" ni ".join(missing), project)
        )
    return identity, warnings


# --- la VM --------------------------------------------------------------------------------------


class Vm:
    """La VM de una ejecución. Gestor de contexto: `with Vm(ctx) as v:` la crea al entrar y la borra al salir.

    Atributos:
    - `name`: el nombre del sandbox (disponible desde el constructor);
    - `ctx`: el `RunContext`;
    - `agent`: el agente de sbx con el que se crea (`ctx.agent`, o `claude`);
    - `workspaces`, `warnings`: lo calculado en `create()` (los montajes y los avisos para la persona);
    - `created`, `destroyed`: en qué punto está;
    - `destroy_error`: la `VmError` de un borrado que ha fallado dentro de un `with` que ya
      propagaba otra excepción (para no taparla), o `None`.
    """

    def __init__(self, ctx, *, home=None, kit=None, name=None, agent=None):
        self.ctx = ctx
        self.agent = agent or getattr(ctx, "agent", None) or SBX_AGENT  # el agente de sbx: `claude` u `opencode`
        self.name = name or make_name(ctx.project)
        self.workspaces = []
        self.warnings = []
        self.created = False
        self.destroyed = False
        self.destroy_error = None
        self._home = home
        self._kit = kit
        self._skills_dir = None  # the composed --skills folder, while it exists
        self._touched = False  # se ha llegado a pedir algo a sbx: hay que limpiarlo

    @classmethod
    def adopt(cls, name):
        """La `Vm` de un sandbox que ya existe (o existió) y no se ha creado en este proceso, solo para
        `destroy()`: la de una ejecución huérfana (registry.py). No tiene `ctx`."""
        vm = cls(None, name=name)
        vm.created = True
        vm._touched = True
        return vm

    # --- crear ---

    def create(self):
        """Hace las comprobaciones previas, crea la VM con sus montajes, su red, la identidad de git (con
        `--git rw`) y el `CLAUDE.md`, y quita los hooks de sbx del `settings.json` de la VM.

        Idempotente (si ya está creada, no hace nada). Si algo falla a mitad, la borra antes de
        propagar el error (también con Ctrl+C). Las comprobaciones previas, que no tocan nada, no
        lanzan ni un borrado.
        """
        if self.destroyed:
            raise VmError("La VM %s ya se ha borrado." % self.name)
        if self.created:
            return self
        check_secrets()
        check_template()
        try:
            skills_warnings = []
            if self.ctx.skills:
                self._skills_dir = compose_skills(self.ctx.skills, skills_warnings)
            self.workspaces, planned_warnings = plan_workspaces(
                self.ctx, home=self._home, kit=self._kit, skills_dir=self._skills_dir
            )
            self.warnings = skills_warnings + planned_warnings
            identity = {}
            if self.ctx.git == "rw":  # without it `git commit` fails in the VM
                identity, identity_warnings = git_identity(self.ctx.project)
                self.warnings += identity_warnings
            addition = claude_md_addition(self._home) if self.ctx.user_config else None
            self._touched = True
            sbx.create(self.name, self.agent, self.workspaces, template=template.REF)
            sbx.policy_allow(self.name, ALLOW_ALL)
            sbx.policy_deny(self.name, DENIED_NETWORKS)
            sbx.exec_capture(self.name, remove_sbx_hooks_argv(), check=True)
            for key, value in identity.items():  # no shell: the value can hold any character
                sbx.exec_capture(self.name, ["git", "config", "--global", key, value], check=True)
            if addition is not None:
                sbx.exec_capture(
                    self.name, ["sh", "-c", instructions_command(self.agent)], stdin=addition, check=True
                )
        except BaseException:
            try:
                self.destroy()
            except VmError as e:  # no tapa el error original
                self.destroy_error = e
            raise
        self.created = True
        return self

    # --- borrar ---

    def destroy(self, *, clear_rules=True):
        """Quita las reglas del sandbox (`policy rm`, como la SF) y lo borra (`rm --force`).

        Idempotente: tras un borrado bien hecho, no hace nada; si falla (o lo interrumpe un Ctrl+C),
        se puede volver a llamar. Intenta `rm` aunque las reglas no se hayan podido quitar. Con
        `clear_rules=False` va directo al `rm` (sbx 0.55 ya borra con él las reglas del sandbox): es
        lo que se hace al segundo Ctrl+C, sin esperar. Lanza `VmError` si algo falla.
        """
        if self.destroyed or not self._touched:
            self._remove_skills()
            return
        errores = []
        if clear_rules:
            try:
                sbx.policy_clear(self.name)
            except sbx.SbxError as e:
                errores.append(e)
        try:
            sbx.rm(self.name)
        except sbx.SbxError as e:
            errores.append(e)
        self._remove_skills()
        if errores:
            raise VmError(
                "No se ha podido borrar la VM %s del todo (sbx rm --force %s a mano): %s"
                % (self.name, self.name, "; ".join(str(e) for e in errores))
            ) from errores[0]
        self.destroyed = True

    def _remove_skills(self):
        if self._skills_dir is not None:
            _remove_tree(self._skills_dir)
            self._skills_dir = None

    # --- gestor de contexto ---

    def __enter__(self):
        return self.create()

    def __exit__(self, exc_type, exc, tb):
        try:
            self.destroy()
        except VmError as e:
            self.destroy_error = e
            if exc_type is None:
                raise
        return False
