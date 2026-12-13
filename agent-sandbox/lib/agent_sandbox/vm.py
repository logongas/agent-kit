"""La VM de una ejecución: nombre, montajes, red, `CLAUDE.md` de la persona y borrado garantizado.

Uso (lo que hace `run` por dentro):

    with vm.Vm(ctx) as v:             # comprueba, crea, pone la red y el CLAUDE.md
        ...  sbx.exec(v.name, vm.without_gh_token([...]), workdir=ctx.project, interactive=True)
    # al salir, pase lo que pase (también con excepciones y Ctrl+C), se quitan sus reglas y se borra

`Vm(ctx)` solo genera el nombre (`v.name` ya vale, p. ej. para `status.json`); nada se toca en sbx
hasta `create()` (que hace el `with` al entrar). `destroy()` es idempotente. Cualquier fallo de sbx
o de lo que se prepara es una `VmError`, que es una `SbxError`: quien llama la convierte en
`infra_error` (código 5) igual que las de `sbx.py`.

Qué se monta, todo en la misma ruta que en el host (el orden es el de `sbx create`; el primero es el
proyecto, el único con escritura):

1. el proyecto;
2. su `.git`, `:ro`. En un worktree `.git` es un fichero: ese fichero y el `git rev-parse
   --git-common-dir` (el `.git` del repositorio principal), `:ro`;
3. `--output`, `:ro`, si está dentro del proyecto (el agente no puede tocar sus resultados);
4. los destinos de los enlaces de `<proyecto>/.claude/{skills,agents}/*` y `~/.claude/{skills,agents}/*`
   que estén fuera del proyecto, `:ro`, reducidos a las carpetas mínimas (los del kit, a
   `<kit>/skills` y `<kit>/agents`);
5. `~/.claude/skills` y `~/.claude/agents`, `:ro`, en `/home/agent/.claude/...` (ahí los busca Claude).

Con `--agent opencode` la VM se crea igual pero con `sbx create ... opencode ...` (`Vm.agent`): los mismos montajes, red y
comprobaciones. OpenCode lee `~/.claude/skills` pero no `~/.claude/agents`; esos montajes se dejan igualmente (solo lectura,
sin coste, y los enlaces de `<proyecto>/.claude/agents` siguen apuntando a algo que existe). El `~/.claude/CLAUDE.md` de la
persona se añade al final de `/home/agent/.config/opencode/AGENTS.md` (donde OpenCode carga las instrucciones del kit de sbx),
con la misma cabecera de comentario.

La red es `allow **` y `deny` de las redes privadas, la local y los alias de la máquina real (ver
`DENIED_NETWORKS`). El `GH_TOKEN` del sandbox no se toca aquí: se quita al lanzar el agente con
`without_gh_token()`.

Las señales: un SIGINT llega como `KeyboardInterrupt` y el `with` (o el `create()` a medias) borra la
VM. Un SIGTERM no: quien lo quiera tratar (el vigilante de la ejecución) instala su manejador y
llama a `destroy()`.
"""

import os
import re
import secrets as _secrets
import subprocess

from . import sbx, template

# Prefijo de todos los sandboxes de agent-sandbox (los de la Software Factory no lo llevan).
NAME_PREFIX = "agent-sandbox-"
SLUG_MAX = 30
SLUG_EMPTY = "p"

# El agente de sbx con el que se crea la VM por defecto (la plantilla propia parte de la imagen de Claude).
# Con `--agent opencode` se crea con `opencode` (`sbx create ... opencode ...`): mismos montajes y red.
SBX_AGENT = "claude"

# Dónde buscan Claude y OpenCode las instrucciones dentro de la VM. La persona añade las suyas
# (`~/.claude/CLAUDE.md` del host) al final del fichero del agente que se lanza, sin tocar el del otro.
VM_HOME = "/home/agent"
VM_CLAUDE_MD = VM_HOME + "/.claude/CLAUDE.md"
VM_OPENCODE_MD = VM_HOME + "/.config/opencode/AGENTS.md"

# Red: se permite todo y se deniega la red local y la máquina real (medido con sbx 0.55: `allow **`
# solo llegaba a `host.docker.internal:3000`, que es el `localhost:3000` del host). Un `deny` del
# mismo sandbox gana al `allow`. sbx acepta las tres formas de IPv6 tal cual.
ALLOW_ALL = "**"
DENIED_NETWORKS = (
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "169.254.0.0/16", "100.64.0.0/10",
    "fc00::/7", "fe80::/10", "::1/128",
    "host.docker.internal", "gateway.docker.internal", "localhost",
)

# El secreto global de sbx que no puede existir, y la orden que lo quita.
FORBIDDEN_SECRET = "github"
REMOVE_SECRET_COMMAND = "sbx secret rm github --force"

# Variable del entorno de la VM, de origen desconocido, que se quita al lanzar el agente.
GH_TOKEN_VAR = "GH_TOKEN"


class VmError(sbx.SbxError):
    """No se ha podido preparar o borrar la VM (o no se puede arrancar la ejecución en este estado).

    Es una `SbxError`: acaba en `infra_error` (5), igual que los fallos de `sbx.py`.
    """


def without_gh_token(argv):
    """`env -u GH_TOKEN <argv>`: la orden que lanza el agente sin el `GH_TOKEN` de la VM."""
    return ["env", "-u", GH_TOKEN_VAR, *argv]


# --- nombre -----------------------------------------------------------------------------------


def slug(project):
    """El nombre de la carpeta del proyecto en minúsculas, sin lo que no sea `[a-z0-9]` (cada racha
    es un `-`), sin guiones en los extremos, de 30 caracteres como mucho; `p` si queda vacío."""
    nombre = os.path.basename(os.path.normpath(project)).lower()
    nombre = re.sub(r"[^a-z0-9]+", "-", nombre).strip("-")
    return nombre[:SLUG_MAX].strip("-") or SLUG_EMPTY


def make_name(project):
    """`agent-sandbox-<slug>-<6 hex aleatorios>` (nunca pasa de 63 caracteres ni acaba en `-`)."""
    return "%s%s-%s" % (NAME_PREFIX, slug(project), _secrets.token_hex(3))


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


def git_readonly_paths(project):
    """Las rutas de git que van `:ro`: `[<proyecto>/.git]` en un repositorio normal;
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


def plan_workspaces(ctx, *, home=None, kit=None):
    """Calcula los workspaces de `sbx create` (ver el docstring del módulo).

    Devuelve `(workspaces, warnings)`: la lista de textos `RUTA[:DESTINO][:ro]` (el proyecto, el
    primero) y los avisos para la persona (enlaces rotos, etc.). `home` y `kit` son para los tests.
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
    for ruta in git_readonly_paths(project):
        workspaces.append(esencial(ruta) + ":ro")
    if ctx.output != project and _inside(ctx.output, project):
        workspaces.append(esencial(ctx.output) + ":ro")

    destinos = _link_targets(project, home, warnings)
    for ruta in reduce_mounts(destinos, project, kit, warnings):
        if ":" in ruta:
            warnings.append("La ruta «%s» tiene «:», que sbx no admite: no se monta." % ruta)
            continue
        if ruta not in workspaces and ruta + ":ro" not in workspaces:
            workspaces.append(ruta + ":ro")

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
        """Hace las comprobaciones previas, crea la VM con sus montajes, su red y el `CLAUDE.md`.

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
        self.workspaces, self.warnings = plan_workspaces(self.ctx, home=self._home, kit=self._kit)
        addition = claude_md_addition(self._home)
        self._touched = True
        try:
            sbx.create(self.name, self.agent, self.workspaces, template=template.REF)
            sbx.policy_allow(self.name, ALLOW_ALL)
            sbx.policy_deny(self.name, DENIED_NETWORKS)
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
        if errores:
            raise VmError(
                "No se ha podido borrar la VM %s del todo (sbx rm --force %s a mano): %s"
                % (self.name, self.name, "; ".join(str(e) for e in errores))
            ) from errores[0]
        self.destroyed = True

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
