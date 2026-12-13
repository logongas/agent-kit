"""Utilidades de los tests de integración (sbx de verdad, Haiku, repositorios de juguete en /tmp).

Solo se ejecutan con `AGENT_SANDBOX_IT=1` (`IT_ENABLED`); sin ella, cada clase se salta con
`unittest.skipUnless` y este módulo no toca sbx. Se importa como `import itsupport` (la carpeta
`tests/it/` es la raíz de `discover -s agent-sandbox/tests/it`; no es un paquete, así que
`discover -s agent-sandbox/tests` no la recorre).

`ItCase` hace de base:

- cada test tiene una carpeta temporal propia (`self.tmp`), que se borra al acabar;
- `self.run_agent(...)` lanza `bin/agent-sandbox.sh run` de verdad y devuelve un `Run`;
- `tearDown` comprueba que no queda ningún sandbox `agent-sandbox-*` en `sbx ls` ni reglas de red
  `sandbox:agent-sandbox-*` en `sbx policy ls` (si queda algo, lo borra y el test falla).
"""

import json
import os
import re
import shutil
import socket
import subprocess
import tempfile
import unittest

import _itpath  # noqa: F401  (pone agent-sandbox/ y agent-sandbox/tests/ en sys.path)

IT_ENABLED = os.environ.get("AGENT_SANDBOX_IT") == "1"
SKIP_REASON = "tests de integración: hace falta AGENT_SANDBOX_IT=1 (sbx de verdad, Haiku; cuestan unos céntimos)"

KIT = _itpath.KIT
LAUNCHER = os.path.join(KIT, "agent-sandbox", "bin", "agent-sandbox.sh")
PREFIX = "agent-sandbox-"
MODEL = "haiku"
RUN_LIMIT_S = 900  # límite de pared de cada `run` desde el test (por si algo se cuelga)

# Los git del test: sin la configuración global de la persona y sin tocar el índice al leerlo.
GIT_ENV = dict(
    os.environ,
    GIT_AUTHOR_NAME="it", GIT_AUTHOR_EMAIL="it@example.com",
    GIT_COMMITTER_NAME="it", GIT_COMMITTER_EMAIL="it@example.com",
    GIT_OPTIONAL_LOCKS="0",
)


def git(repo, *args, check=True):
    """Lanza `git <args>` en `repo` y devuelve su salida sin el salto final."""
    proc = subprocess.run(
        ["git", *args], cwd=repo, env=GIT_ENV, stdin=subprocess.DEVNULL, capture_output=True,
        text=True, encoding="utf-8", timeout=60,
    )
    if check and proc.returncode != 0:
        raise AssertionError("git %s falló (%s): %s" % (" ".join(args), proc.returncode, proc.stderr))
    return proc.stdout.rstrip("\n")


def make_repo(path, files=None):
    """Crea un repositorio de juguete en `path`, rama `main`, con un commit; devuelve `path`."""
    os.makedirs(path)
    git(path, "init", "-q", "-b", "main")
    for name, content in (files or {"a.txt": "one\n"}).items():
        with open(os.path.join(path, name), "w", encoding="utf-8") as f:
            f.write(content)
    git(path, "add", "-A")
    git(path, "commit", "-q", "-m", "initial")
    return path


def git_state(repo):
    """Lo que un commit, una rama o un stash cambiarían, leído con git (sin escribir nada)."""
    return {
        "head": git(repo, "rev-parse", "HEAD"),
        "branch": git(repo, "rev-parse", "--abbrev-ref", "HEAD"),
        "refs": git(repo, "for-each-ref", "--format=%(refname) %(objectname)"),
        "stash": git(repo, "stash", "list"),
        "log": git(repo, "log", "--all", "--format=%H"),
        "status": git(repo, "status", "--porcelain"),
    }


def tree_state(path):
    """(ruta relativa, tamaño, mtime) de todo lo que hay bajo `path`, leído sin git (para ver que
    nadie ha escrito ni un fichero en un `.git`). Vale también para un fichero suelto."""
    if os.path.isfile(path):
        st = os.stat(path)
        return [(".", st.st_size, st.st_mtime_ns)]
    entradas = []
    for raiz, carpetas, ficheros in os.walk(path):
        carpetas.sort()
        for nombre in sorted(ficheros) + carpetas:
            ruta = os.path.join(raiz, nombre)
            st = os.lstat(ruta)
            entradas.append((os.path.relpath(ruta, path), st.st_size, st.st_mtime_ns))
    return entradas


def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def read_text(path):
    with open(path, encoding="utf-8", errors="replace") as f:
        return f.read()


def sbx_json(*args):
    proc = subprocess.run(
        ["sbx", "--no-input", *args], stdin=subprocess.DEVNULL, capture_output=True, text=True,
        encoding="utf-8", timeout=120,
    )
    if proc.returncode != 0:
        raise AssertionError("sbx %s falló (%s): %s" % (" ".join(args), proc.returncode, proc.stderr))
    return json.loads(proc.stdout) if proc.stdout.strip() else None


def leftover_sandboxes():
    """Los nombres de los sandboxes `agent-sandbox-*` que hay ahora en sbx."""
    return sorted(s["name"] for s in (sbx_json("ls", "--json") or []) if s.get("name", "").startswith(PREFIX))


def leftover_rules():
    """Las reglas de red de sbx que aplican a algún sandbox `agent-sandbox-*`: lista de (id, applies_to)."""
    datos = sbx_json("policy", "ls", "--json") or {}
    return sorted(
        (r.get("id"), r.get("applies_to"))
        for r in datos.get("rules", [])
        if str(r.get("applies_to", "")).startswith("sandbox:" + PREFIX)
    )


def clean_leftovers(keep_sandboxes=(), keep_rules=()):
    """Borra los sandboxes y reglas de agent-sandbox que no estén en `keep_*` (lo que había antes del
    test, p. ej. una ejecución real de la persona). Devuelve (sandboxes, reglas) que ha encontrado."""
    nombres = [n for n in leftover_sandboxes() if n not in keep_sandboxes]
    reglas = [r for r in leftover_rules() if r not in keep_rules]
    for nombre in nombres:
        subprocess.run(["sbx", "--no-input", "rm", "--force", nombre], stdin=subprocess.DEVNULL,
                       capture_output=True, timeout=120)
    for id_, aplica in reglas:
        subprocess.run(["sbx", "--no-input", "policy", "rm", "network", "--force", "--sandbox",
                        aplica[len("sandbox:"):], "--id", id_],
                       stdin=subprocess.DEVNULL, capture_output=True, timeout=120)
    return nombres, reglas


def lan_ip():
    """Una IP no loopback de esta máquina (la de la interfaz con la ruta por defecto), o `None`.

    Primero `ip route get 1.1.1.1` (el `src`), después un UDP «conectado» (no envía nada) y, por último,
    cualquier IPv4 no loopback que resuelva el nombre de la máquina.
    """
    try:
        salida = subprocess.run(["ip", "route", "get", "1.1.1.1"], capture_output=True, text=True,
                                timeout=10).stdout
        m = re.search(r"\bsrc (\d+\.\d+\.\d+\.\d+)", salida)
        if m:
            return m.group(1)
    except (OSError, subprocess.SubprocessError):
        pass
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("1.1.1.1", 80))
            ip = s.getsockname()[0]
            if not ip.startswith("127."):
                return ip
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            if not info[4][0].startswith("127."):
                return info[4][0]
    except OSError:
        pass
    return None


class Run:
    """El resultado de un `run`: el proceso, la carpeta de resultados y lo que se lee de ella."""

    def __init__(self, proc, output):
        self.proc = proc
        self.output = output
        self.code = proc.returncode

    def path(self, *partes):
        return os.path.join(self.output, *partes)

    @property
    def result(self):
        return read_json(self.path("result.json"))

    @property
    def status(self):
        return read_json(self.path("status.json"))

    def stream(self):
        """Los eventos de `native/claude-stream.jsonl`, uno por línea."""
        eventos = []
        for linea in read_text(self.path("native", "claude-stream.jsonl")).splitlines():
            try:
                eventos.append(json.loads(linea))
            except ValueError:
                pass
        return eventos

    def init_event(self):
        for e in self.stream():
            if e.get("type") == "system" and e.get("subtype") == "init":
                return e
        raise AssertionError("no hay evento system/init en native/claude-stream.jsonl")

    def bash_commands(self):
        """Las órdenes que el agente lanzó con la herramienta Bash (de `tool_use` en el stream)."""
        ordenes = []
        for e in self.stream():
            if e.get("type") != "assistant":
                continue
            for bloque in (e.get("message") or {}).get("content") or []:
                if isinstance(bloque, dict) and bloque.get("type") == "tool_use" and bloque.get("name") == "Bash":
                    ordenes.append((bloque.get("input") or {}).get("command", ""))
        return ordenes

    def describe(self):
        """Un resumen para los mensajes de fallo."""
        return "código %s\n--- stdout ---\n%s\n--- stderr ---\n%s" % (
            self.code, self.proc.stdout[-3000:], self.proc.stderr[-3000:])


class ItCase(unittest.TestCase):
    """Base de los tests de integración (ver el docstring del módulo)."""

    def setUp(self):
        self.tmp = os.path.realpath(tempfile.mkdtemp(prefix="as-it-"))
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.output_seq = 0
        self.before_sandboxes = leftover_sandboxes()
        self.before_rules = leftover_rules()

    def tearDown(self):
        restos, reglas = clean_leftovers(self.before_sandboxes, self.before_rules)
        self.assertEqual([], restos, "Ha quedado algún sandbox agent-sandbox-* (borrado)")
        self.assertEqual([], reglas, "Han quedado reglas de red de agent-sandbox-* (borradas)")

    def new_output(self):
        """Una ruta de carpeta de resultados nueva, fuera de cualquier proyecto (no se crea)."""
        self.output_seq += 1
        return os.path.join(self.tmp, "out%d" % self.output_seq)

    def run_agent(self, prompt, project, *, output=None, timeout=None, model=MODEL, extra=()):
        """Lanza `agent-sandbox.sh run` de verdad. Devuelve un `Run` (no mira el código de salida)."""
        output = output or self.new_output()
        orden = [LAUNCHER, "run", "--output", output, "--prompt", prompt, "--project", project,
                 "--model", model]
        if timeout is not None:
            orden += ["--timeout", str(timeout)]
        orden += list(extra)
        proc = subprocess.run(
            orden, cwd=self.tmp, stdin=subprocess.DEVNULL, capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=RUN_LIMIT_S,
        )
        return Run(proc, output)

    def assert_completed(self, run):
        self.assertEqual(0, run.code, run.describe())
        self.assertEqual("completed", run.result["status"], run.describe())

    def script_prompt(self, script, reply="done"):
        """Un prompt que pide ejecutar un script de bash tal cual, en una sola llamada a Bash."""
        return (
            "Run exactly the following bash script with the Bash tool, in a single call, without "
            "changing it and without running anything else. Then reply with just the word '%s'.\n\n"
            "```bash\n%s\n```" % (reply, script.strip("\n"))
        )

    def read_probe(self, project, name="probe.txt"):
        """El fichero que el script del agente deja en el proyecto (falla con claridad si falta)."""
        ruta = os.path.join(project, name)
        self.assertTrue(os.path.exists(ruta), "el agente no ha dejado %s en el proyecto" % name)
        return read_text(ruta)

    @staticmethod
    def parse_exits(texto):
        """`{"clave": N}` a partir de las líneas `clave exit=N` (o `clave=N`) de la sonda."""
        return {m.group(1): int(m.group(2)) for m in re.finditer(r"^(\w+) exit=(\d+)\s*$", texto, re.M)}
