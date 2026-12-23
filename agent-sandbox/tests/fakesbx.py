"""Utilidad de tests para el sbx falso (`tests/fakes/sbx`): prepara el entorno y lee el log de llamadas.

Uso típico:

    import fakesbx

    class MiTest(unittest.TestCase):
        def setUp(self):
            self.sbx = fakesbx.FakeSbx(self)        # PATH y carpeta de estado listos; se limpia solo

        def test_algo(self):
            self.sbx.add_sandbox("agent-sandbox-x-1a2b3c")
            self.sbx.set_secrets(["anthropic", "github"])
            self.sbx.respond("rm", code=1, stderr="error: boom")
            self.sbx.claude(steps=[{"say": "hola"}, {"tool": "Bash", "input": {"command": "ls"}}])
            ... código que lanza sbx ...
            call = self.sbx.last_call("policy allow")
            self.assertEqual(call.rest, ["network", "--sandbox", "x", "**"])

`FakeSbx(test)` cambia `os.environ` (PATH con `tests/fakes` delante, AGENT_SANDBOX_FAKE_DIR y un
XDG_STATE_HOME propio, para que el registro y las fotos no toquen el `~/.local/state` real) mientras
dura el test, así que también lo ven los procesos hijos. Sin `test`, se usa como gestor de contexto
(`with FakeSbx() as sbx:`) o con `start()` y `stop()`. El detalle de lo que sabe hacer el falso
(config, guiones de `exec`, modo «claude falso», formato del log) está en el docstring de `tests/fakes/sbx`.
"""

import base64
import io
import json
import os
import shutil
import signal
import subprocess
import tarfile
import tempfile
from unittest import mock

FAKES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fakes")
ENV_DIR = "AGENT_SANDBOX_FAKE_DIR"


def make_tar(files, members=()):
    """Un tar (bytes) con `files` (`{ruta: texto}`) y los `members` extra (ver `FakeSbx.projects_tar`)."""
    buf = io.BytesIO()
    kinds = {"file": tarfile.REGTYPE, "dir": tarfile.DIRTYPE, "sym": tarfile.SYMTYPE, "hard": tarfile.LNKTYPE,
             "fifo": tarfile.FIFOTYPE}
    with tarfile.open(fileobj=buf, mode="w") as tar:
        info = tarfile.TarInfo(".")
        info.type, info.mode = tarfile.DIRTYPE, 0o755
        tar.addfile(info)
        for nombre, texto in files.items():
            datos = texto.encode("utf-8")
            info = tarfile.TarInfo("./" + nombre)
            info.size, info.mode = len(datos), 0o644
            tar.addfile(info, io.BytesIO(datos))
        for m in members:
            info = tarfile.TarInfo(m["name"])
            info.type = kinds[m.get("type", "file")]
            info.mode = m.get("mode", 0o644)
            info.linkname = m.get("linkname", "")
            datos = m.get("data", "").encode("utf-8") if info.type == tarfile.REGTYPE else b""
            info.size = len(datos)
            tar.addfile(info, io.BytesIO(datos) if datos else None)
    return buf.getvalue()


class Call:
    """Una llamada al sbx falso, ya reunida desde el log.

    - `argv`: lo que recibió (con `--no-input`); `args`: sin las opciones globales.
    - `command`: la clave de la orden (`ls`, `create`, `policy allow`, `exec`...); `rest`: los
      argumentos que siguen a la orden (en `policy allow` empiezan en `network`).
    - `index`: cuántas llamadas con esa clave hubo antes. `no_input`, `stdin_kind` (`devnull`,
      `pipe`...), `cwd`.
    - `exec`: en `exec`, un dict con `sandbox`, `argv` (lo que se lanza dentro), `interactive`,
      `workdir`, `env` (lista `K=V`) y `user`; si no, `None`.
    - `stdin_lines`: las líneas de stdin que leyó el falso; `stdin`: unidas con `\\n`.
    - `returncode`: el código con el que salió, o `None` si lo mataron o sigue vivo.
    """

    def __init__(self, record):
        self.seq = record["seq"]
        self.argv = record["argv"]
        self.args = record["args"]
        self.command = record["command"]
        self.rest = record["rest"]
        self.index = record["index"]
        self.no_input = record["no_input"]
        self.stdin_kind = record["stdin_kind"]
        self.cwd = record["cwd"]
        self.exec = None
        self.stdin_lines = []
        self.returncode = None

    @property
    def stdin(self):
        return "\n".join(self.stdin_lines)

    def stdin_messages(self):
        """Las líneas de stdin que son JSON, ya leídas (los mensajes que manda agent-sandbox a claude)."""
        mensajes = []
        for linea in self.stdin_lines:
            try:
                mensajes.append(json.loads(linea))
            except ValueError:
                pass
        return mensajes

    def __repr__(self):
        return "Call(%d, %s)" % (self.seq, " ".join(self.args))


class FakeSbx:
    """El entorno del sbx falso de un test: carpeta de estado, PATH y accesos para preparar y leer."""

    def __init__(self, test=None):
        self.dir = tempfile.mkdtemp(prefix="fakesbx-")
        self._patch = None
        self._config = {}
        self._write_config()
        if test is not None:
            self.start()
            test.addCleanup(self.stop)

    # --- entorno -------------------------------------------------------------------------------

    def start(self):
        """Pone el sbx falso primero en el PATH y apunta AGENT_SANDBOX_FAKE_DIR a la carpeta."""
        if self._patch is None:
            path = FAKES_DIR + os.pathsep + os.environ.get("PATH", "")
            # XDG_STATE_HOME propio: el registro de ejecuciones y las fotos no tocan el ~/.local/state real.
            self._patch = mock.patch.dict(
                os.environ, {"PATH": path, ENV_DIR: self.dir, "XDG_STATE_HOME": os.path.join(self.dir, "state")},
            )
            self._patch.start()
        return self

    def stop(self):
        """Quita el entorno y borra la carpeta de estado."""
        if self._patch is not None:
            self._patch.stop()
            self._patch = None
        shutil.rmtree(self.dir, ignore_errors=True)

    def __enter__(self):
        return self.start()

    def __exit__(self, *exc):
        self.stop()

    # --- preparar respuestas (config.json) ----------------------------------------------------

    def _write_config(self):
        tmp = os.path.join(self.dir, "config.json.tmp")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self._config, f, indent=2)
        os.replace(tmp, os.path.join(self.dir, "config.json"))

    def configure(self, **valores):
        """Pone claves del config.json (`version`, `strict_exec`, `require_no_input`, `template_load`...)."""
        self._config.update(valores)
        self._write_config()

    def set_version(self, texto):
        """El texto que da `sbx version` (por defecto, `sbx version v0.55.0 <hash> (build ...)`)."""
        self.configure(version=texto)

    def set_secrets(self, secretos):
        """Los secretos globales de `secret ls -g --json`: una lista de nombres o el objeto entero."""
        self.configure(secrets=secretos)

    def respond(self, command, code=0, stdout="", stderr=""):
        """Hace que la orden `command` (`rm`, `policy allow`...) responda así, sin tocar el estado.

        `stdout` puede ser un objeto JSON. Reemplaza lo normal de esa orden.
        """
        self.respond_seq(command, [{"code": code, "stdout": stdout, "stderr": stderr}])

    def respond_seq(self, command, respuestas):
        """Una respuesta por llamada, en orden (la última se repite). `{}` o `None`: lo normal."""
        self._config.setdefault("responses", {})[command] = respuestas
        self._write_config()

    def delay(self, command, seconds):
        """Hace que la orden `command` (`rm`, `policy allow`...) espere `seconds` antes de hacer nada
        (una lista, un valor por llamada). Su llamada ya está en el log mientras espera."""
        self._config.setdefault("delays", {})[command] = seconds
        self._write_config()

    def exec_script(self, match=None, **campos):
        """Añade un guion de `exec`: `stdout`, `stderr`, `code`, `sleep`, `times`, `writes`, `sandbox`...

        `match` es un texto que debe estar en la orden de dentro. El primer guion que case manda.
        """
        guion = dict(campos)
        if match is not None:
            guion["match"] = match
        self._config.setdefault("exec", []).append(guion)
        self._write_config()

    def claude(self, steps=None, match="claude", **opciones):
        """Añade un guion de `exec` con el claude falso: `steps` y las `opciones` de su modo (ver
        el docstring de tests/fakes/sbx): `session_id`, `model`, `init`, `result`, `no_result`, `wait_eof`...
        """
        claude = dict(opciones)
        claude["steps"] = list(steps or [])
        self.exec_script(match=match, claude=claude)

    def terminal_claude(self, writes=None, code=0, **campos):
        """Añade un guion de `exec` para el `claude` sin `-p` de `run --terminal` (`claude --dangerously-skip-permissions ...`):
        no habla stream-json ni lee stdin (`read_stdin` falso: el `sbx exec -it` hereda la terminal), solo escribe los
        `writes` ({ruta: texto}) y sale con `code`. Con `sleep` (segundos) se queda esperando, para probar la parada."""
        campos.setdefault("read_stdin", False)
        self.exec_script(match="claude --dangerously-skip-permissions", writes=writes or {}, code=code, **campos)

    def opencode(self, steps=None, **opciones):
        """Activa el OpenCode falso (`tests/fakes/opencode_fake.py`): `opencode serve`, el `curl` a su API y `opencode
        --version` los atiende el falso. `steps` es lo que hace el agente al recibir el prompt y las `opciones`
        (`start_delay`, `outcome`, `error`, `never_idle`, `reject`...) están en el docstring de ese módulo."""
        oc = dict(opciones)
        oc["steps"] = list(steps or [])
        self.configure(opencode=oc)

    def opencode_state(self):
        """El estado del OpenCode falso (`password`, `sessions`, `events`, `requests`...)."""
        return self.state().get("opencode", {})

    def opencode_requests(self, method=None, path=None):
        """Las peticiones que recibió la API falsa (`{"method", "path", "body", "auth"}`), en orden; con `method` y/o
        `path` (un texto que debe estar en la ruta), solo esas."""
        peticiones = self.opencode_state().get("requests", [])
        return [r for r in peticiones if (method is None or r["method"] == method) and (path is None or path in r["path"])]

    def projects_tar(self, files=None, members=None, code=0, stderr="", raw=None):
        """Hace que `sbx exec <n> tar -C /home/agent/.claude/projects -cf - .` devuelva un tar.

        `files`: `{ruta relativa: texto}`. `members`: miembros extra, tal cual (lista de dicts con `name`,
        `type` (`file`, `dir`, `sym`, `hard`, `fifo`), `data` y `linkname`), para probar un tar hostil.
        `raw`: bytes que se devuelven tal cual, sin tar (p. ej. basura). `code` y `stderr`: la salida de la orden.
        """
        if raw is None:
            raw = make_tar(files or {}, members or [])
        self.exec_script(
            match="tar -C /home/agent/.claude/projects", stdout_b64=base64.b64encode(raw).decode("ascii"),
            code=code, stderr=stderr, read_stdin=False,
        )

    def clear_exec(self):
        self._config.pop("exec", None)
        self._write_config()

    # --- estado (state.json) ------------------------------------------------------------------

    def _state_path(self):
        return os.path.join(self.dir, "state.json")

    def state(self):
        try:
            with open(self._state_path(), encoding="utf-8") as f:
                return json.load(f)
        except FileNotFoundError:
            return {}

    def _save_state(self, state):
        tmp = self._state_path() + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(state, f, indent=2)
        os.replace(tmp, self._state_path())

    def add_sandbox(self, name, workspaces=(), status="running", agent="claude", mounts=None):
        """Siembra un sandbox existente en `sbx ls`."""
        state = self.state()
        state.setdefault("sandboxes", []).append({
            "name": name, "id": "seed-%s" % name, "agent": agent, "status": status,
            "last_used_at": "2026-12-12T10:00:00Z",
            "mounts": list(mounts) if mounts is not None else ["%s:%s" % (w, w) for w in workspaces],
            "workspaces": list(workspaces), "created_at": "2026-12-12T09:00:00Z",
        })
        self._save_state(state)

    def add_rule(self, sandbox, decision, resources, editable=True):
        """Siembra una regla de red de un sandbox (`policy ls`)."""
        state = self.state()
        rid = "seed-rule-%d" % (len(state.get("rules", [])) + 1)
        state.setdefault("rules", []).append({
            "id": rid, "name": rid, "policy_id": "policy-scoped", "scope": "sandbox",
            "applies_to": "sandbox:" + sandbox, "resource_type": "network", "decision": decision,
            "resources": [resources] if isinstance(resources, str) else list(resources),
            "origin": "local", "layer": "local", "status": "active", "editable": editable,
            "provenance": {"created_via": "added"}, "actions": ["connect"],
        })
        self._save_state(state)

    def add_template(self, repository, tag="latest", size=1048576, created_at="2026-12-12T09:00:00Z"):
        """Siembra una plantilla en `template ls` (el nombre ya con el `docker.io/library/...` de sbx)."""
        state = self.state()
        n = len(state.get("templates", [])) + 100
        state.setdefault("templates", self._default_templates()).append({
            "id": "sha256:%064x" % n, "repository": repository, "tag": tag, "digest": "sha256:%064x" % n,
            "flavor": "docker", "created_at": created_at, "size": size,
        })
        self._save_state(state)

    @staticmethod
    def _default_templates():
        # La plantilla base que trae sbx; la misma con la que arranca el falso.
        return [{
            "id": "sha256:30ec2b1bb76e3993aff912c553a5c249ad95b595249a32fde7158eafb71bda25",
            "repository": "docker.io/docker/sandbox-templates", "tag": "claude-code",
            "digest": "sha256:30ec2b1bb76e3993aff912c553a5c249ad95b595249a32fde7158eafb71bda25",
            "flavor": "claude-code", "created_at": "2026-10-21T14:08:46Z", "size": 1063645833,
        }]

    def sandboxes(self):
        """Los sandboxes que hay ahora en el falso (dicts como los de `sbx ls --json`)."""
        return self.state().get("sandboxes", [])

    def sandbox_names(self):
        return [s["name"] for s in self.sandboxes()]

    def rules(self):
        """Las reglas de red que hay ahora (dicts como los de `sbx policy ls --json`)."""
        return self.state().get("rules", [])

    def templates(self):
        return self.state().get("templates", self._default_templates())

    # --- leer el log de llamadas ----------------------------------------------------------------

    def calls(self, command=None):
        """Las llamadas hechas, en orden; con `command` (`"create"`, `"policy allow"`...), solo esas."""
        por_seq = {}
        try:
            with open(os.path.join(self.dir, "calls.jsonl"), encoding="utf-8") as f:
                registros = [json.loads(linea) for linea in f if linea.strip()]
        except FileNotFoundError:
            registros = []
        for r in registros:
            if r["event"] == "call":
                por_seq[r["seq"]] = Call(r)
        for r in registros:
            call = por_seq.get(r["seq"])
            if call is None:
                continue
            if r["event"] == "stdin":
                call.stdin_lines.append(r["data"])
            elif r["event"] == "exec":
                call.exec = r["exec"]
            elif r["event"] == "exit":
                call.returncode = r["code"]
        llamadas = [por_seq[k] for k in sorted(por_seq)]
        if command is not None:
            llamadas = [c for c in llamadas if c.command == command]
        return llamadas

    # --- el docker falso (tests/fakes/docker), con la misma carpeta de estado --------------------

    def docker_configure(self, **valores):
        """Pone claves de `docker` en el config.json (`server_version`, `image_size`, `build_sleep`,
        `save_writes_nothing`...). Ver el docstring de tests/fakes/docker."""
        self._config.setdefault("docker", {}).update(valores)
        self._write_config()

    def docker_respond(self, command, code=0, stdout="", stderr=""):
        """Hace que la orden de docker `command` (`build`, `image save`, `info`...) responda así,
        sin tocar el estado. Reemplaza lo normal de esa orden."""
        self.docker_respond_seq(command, [{"code": code, "stdout": stdout, "stderr": stderr}])

    def docker_respond_seq(self, command, respuestas):
        """Una respuesta por llamada, en orden (la última se repite). `{}` o `None`: lo normal."""
        self._config.setdefault("docker", {}).setdefault("responses", {})[command] = respuestas
        self._write_config()

    def docker_images(self):
        """Las imágenes que hay ahora en el docker falso: `{etiqueta: {"id", "size"}}`."""
        try:
            with open(os.path.join(self.dir, "docker-state.json"), encoding="utf-8") as f:
                return json.load(f).get("images", {})
        except FileNotFoundError:
            return {}

    def add_docker_image(self, tag, image_id=None, size=4096):
        """Siembra una imagen en el docker falso (p. ej. una construcción anterior)."""
        path = os.path.join(self.dir, "docker-state.json")
        try:
            with open(path, encoding="utf-8") as f:
                state = json.load(f)
        except FileNotFoundError:
            state = {}
        state.setdefault("images", {})[tag] = {"id": image_id or "sha256:%064x" % 999, "size": size}
        with open(path, "w", encoding="utf-8") as f:
            json.dump(state, f)

    def docker_calls(self, command=None):
        """Las llamadas a docker, en orden, como dicts (`argv`, `command`, `index`, `stdin_kind`, `cwd`,
        `build` en `build`, `code`); con `command` (`"build"`, `"image save"`...), solo esas."""
        por_seq, orden = {}, []
        try:
            with open(os.path.join(self.dir, "docker-calls.jsonl"), encoding="utf-8") as f:
                registros = [json.loads(linea) for linea in f if linea.strip()]
        except FileNotFoundError:
            registros = []
        for r in registros:
            if r["event"] == "call":
                por_seq[r["seq"]] = dict(r)
                orden.append(r["seq"])
        for r in registros:
            call = por_seq.get(r["seq"])
            if call is None:
                continue
            if r["event"] == "build":
                call["build"] = r["build"]
            elif r["event"] == "exit":
                call["code"] = r["code"]
        llamadas = [por_seq[k] for k in sorted(orden)]
        if command is not None:
            llamadas = [c for c in llamadas if c["command"] == command]
        return llamadas

    def commands(self):
        """Las claves de las órdenes lanzadas, en orden (`["version", "create", "policy allow", ...]`)."""
        return [c.command for c in self.calls()]

    def agent_call(self):
        """La llamada `exec` que lanza al agente (`claude -p ...`), o `None`. Hay más `exec` (el `tar` de
        la recogida, `claude --version`, el `CLAUDE.md`), así que `last_call("exec")` ya no es esa."""
        for call in self.calls("exec"):
            argv = call.exec["argv"]
            if "claude" in argv and "-p" in argv:
                return call
        return None

    def terminal_call(self):
        """La llamada `exec` que abre el TUI de Claude (`run --terminal`: `claude --dangerously-skip-permissions ...` sin
        `-p`), o `None`."""
        for call in self.calls("exec"):
            if call.exec is None:  # la llamada ya está en el log, pero el falso aún no ha apuntado su orden
                continue
            argv = call.exec["argv"]
            if "claude" in argv and "--dangerously-skip-permissions" in argv and "-p" not in argv:
                return call
        return None

    def opencode_tui_call(self):
        """La llamada `exec` que abre el TUI de OpenCode (`run --terminal`: `opencode --server ...`), o `None`."""
        for call in self.calls("exec"):
            if call.exec is not None and "opencode" in call.exec["argv"] and "--server" in call.exec["argv"]:
                return call
        return None

    def last_call(self, command=None):
        """La última llamada (de esa orden, si se da), o `None`."""
        llamadas = self.calls(command)
        return llamadas[-1] if llamadas else None


def descendants(pid):
    """`[(pid, línea de órdenes)]` de todos los descendientes de `pid` ahora mismo (por `ps`)."""
    tabla = subprocess.run(["ps", "-eo", "pid=,ppid=,args="], capture_output=True, text=True).stdout
    hijos, ordenes = {}, {}
    for linea in tabla.splitlines():
        partes = linea.split(None, 2)
        if len(partes) >= 2 and partes[0].isdigit() and partes[1].isdigit():
            hijos.setdefault(int(partes[1]), []).append(int(partes[0]))
            ordenes[int(partes[0])] = partes[2] if len(partes) > 2 else ""
    pendientes, vistos = [pid], []
    while pendientes:
        for h in hijos.get(pendientes.pop(), ()):
            vistos.append((h, ordenes[h]))
            pendientes.append(h)
    return vistos


def kill_pids(procesos):
    """Mata (SIGKILL) los procesos de una lista de `descendants`, si siguen vivos (para limpiar los huérfanos
    que deja un test que mata a un vigilante con SIGKILL)."""
    for pid, _ in procesos:
        try:
            os.kill(pid, signal.SIGKILL)
        except OSError:
            pass
