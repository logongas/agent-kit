import io
import json
import os
import pty
import signal
import subprocess
import tarfile
import tempfile
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx

from agent_sandbox import sbx


class Base(unittest.TestCase):
    def setUp(self):
        self.fake = fakesbx.FakeSbx(self)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)


class VersionTest(Base):
    def test_version_saca_el_numero(self):
        self.assertEqual(sbx.version(), "v0.55.0")
        self.assertEqual(self.fake.last_call().argv, ["--no-input", "version"])

    def test_version_sin_numero_da_el_texto(self):
        self.fake.set_version("rara")
        self.assertEqual(sbx.version(), "rara")


class LanzamientoTest(Base):
    def test_toda_orden_lleva_no_input_y_stdin_en_devnull(self):
        self.fake.add_sandbox("a")
        sbx.version()
        sbx.ls()
        sbx.secrets()
        sbx.template_ls()
        sbx.policy_allow("a", "**")
        sbx.exec_capture("a", ["true"])
        sbx.rm("a")
        llamadas = self.fake.calls()
        self.assertEqual(len(llamadas), 7)
        for c in llamadas:
            with self.subTest(c=c):
                self.assertTrue(c.no_input)
                self.assertEqual(c.argv[0], "--no-input")
                self.assertEqual(c.stdin_kind, "devnull")

    def test_sin_sbx_en_el_path_es_sbx_error(self):
        vacio = os.path.join(self.tmp.name, "vacio")
        os.mkdir(vacio)
        with unittest.mock.patch.dict(os.environ, {"PATH": vacio}):
            with self.assertRaises(sbx.SbxError) as ctx:
                sbx.version()
        self.assertIn("No se encuentra sbx", str(ctx.exception))

    def test_fallo_de_sbx_lleva_el_codigo_y_el_error(self):
        self.fake.respond("ls", code=3, stderr="error: boom\n")
        with self.assertRaises(sbx.SbxError) as ctx:
            sbx.ls()
        self.assertEqual(ctx.exception.returncode, 3)
        self.assertIn("boom", ctx.exception.stderr)
        self.assertIn("boom", str(ctx.exception))
        self.assertEqual(ctx.exception.command, ["ls", "--json"])

    def test_pasar_el_limite_es_sbx_error(self):
        self.fake.exec_script(match="dormir", sleep=10)
        with self.assertRaises(sbx.SbxError) as ctx:
            sbx.exec_capture("a", ["dormir"], timeout=0.5)
        self.assertIn("límite", str(ctx.exception))

    def test_el_falso_exige_no_input_y_su_carpeta(self):
        falso = os.path.join(fakesbx.FAKES_DIR, "sbx")
        r = subprocess.run([falso, "version"], capture_output=True, text=True, stdin=subprocess.DEVNULL)
        self.assertEqual(r.returncode, 97)
        env = {k: v for k, v in os.environ.items() if k != fakesbx.ENV_DIR}
        r = subprocess.run([falso, "--no-input", "version"], capture_output=True, text=True, env=env,
                           stdin=subprocess.DEVNULL)
        self.assertEqual(r.returncode, 98)


class LsTest(Base):
    def test_ls_vacio(self):
        self.assertEqual(sbx.ls(), [])
        self.assertFalse(sbx.exists("x"))

    def test_ls_con_sandboxes(self):
        self.fake.add_sandbox("uno", workspaces=["/p"])
        self.fake.add_sandbox("dos", status="stopped")
        listado = sbx.ls()
        self.assertEqual([s["name"] for s in listado], ["uno", "dos"])
        self.assertEqual(listado[0]["workspaces"], ["/p"])
        self.assertEqual(listado[1]["status"], "stopped")
        self.assertTrue(sbx.exists("uno"))
        self.assertEqual(self.fake.last_call("ls").rest, ["--json"])

    def test_salida_que_no_es_json_es_sbx_error(self):
        self.fake.respond("ls", stdout="esto no es json")
        with self.assertRaises(sbx.SbxError):
            sbx.ls()

    def test_salida_vacia_es_lista_vacia(self):
        self.fake.respond("ls", stdout="")
        self.assertEqual(sbx.ls(), [])

    def test_ls_que_no_es_lista_es_sbx_error(self):
        self.fake.respond("ls", stdout={"a": 1})
        with self.assertRaises(sbx.SbxError):
            sbx.ls()


class CreateTest(Base):
    def test_create_con_todo(self):
        sbx.create(
            "agent-sandbox-p-1a2b3c", "claude", ["/p", "/p/.git:ro", "/h/.claude/skills:/home/agent/.claude/skills:ro"],
            template="docker.io/library/agent-sandbox:latest",
        )
        c = self.fake.last_call("create")
        self.assertEqual(c.rest, [
            "--name", "agent-sandbox-p-1a2b3c", "--skills", "off", "--pull", "never", "--no-progress",
            "-t", "docker.io/library/agent-sandbox:latest", "claude",
            "/p", "/p/.git:ro", "/h/.claude/skills:/home/agent/.claude/skills:ro",
        ])
        sandbox = self.fake.sandboxes()[0]
        self.assertEqual(sandbox["name"], "agent-sandbox-p-1a2b3c")
        self.assertEqual(sandbox["workspaces"], ["/p", "/p/.git", "/h/.claude/skills"])
        self.assertEqual(sandbox["mounts"], [
            "/p:/p", "/p/.git:/p/.git:ro", "/h/.claude/skills:/home/agent/.claude/skills:ro"])

    def test_create_sin_plantilla_y_con_progreso(self):
        sbx.create("n", "claude", ["/p"], progress=True, skills=None, pull=None)
        self.assertEqual(self.fake.last_call("create").rest, ["--name", "n", "claude", "/p"])

    def test_create_de_uno_que_existe_falla(self):
        sbx.create("n", "claude", ["/p"])
        with self.assertRaises(sbx.SbxError) as ctx:
            sbx.create("n", "claude", ["/p"])
        self.assertIn("already exists", str(ctx.exception))

    def test_create_que_falla(self):
        self.fake.respond("create", code=1, stderr="error: template not found\n")
        with self.assertRaises(sbx.SbxError):
            sbx.create("n", "claude", ["/p"])
        self.assertEqual(self.fake.sandboxes(), [])


class RmTest(Base):
    def test_rm_borra_y_dice_que_lo_ha_hecho(self):
        self.fake.add_sandbox("n")
        self.assertTrue(sbx.rm("n"))
        self.assertEqual(self.fake.last_call("rm").rest, ["--force", "n"])
        self.assertEqual(self.fake.sandboxes(), [])

    def test_rm_de_uno_que_no_existe_no_hace_nada(self):
        # sbx de verdad: código 1 y «error: sandbox '<n>' not found» por stderr.
        self.assertFalse(sbx.rm("no-existe"))
        self.assertFalse(sbx.rm("no-existe"))

    def test_rm_con_otro_fallo_es_sbx_error(self):
        self.fake.add_sandbox("n")
        self.fake.respond("rm", code=1, stderr="error: daemon not running\n")
        with self.assertRaises(sbx.SbxError):
            sbx.rm("n")

    def test_rm_quita_las_reglas_del_sandbox(self):
        sbx.create("n", "claude", ["/p"])
        sbx.policy_allow("n", "**")
        self.assertEqual(len(self.fake.rules()), 1)
        sbx.rm("n")
        self.assertEqual(self.fake.rules(), [])


class ExecCaptureTest(Base):
    def setUp(self):
        super().setUp()
        self.fake.add_sandbox("n")

    def test_devuelve_la_salida_y_el_codigo_de_dentro(self):
        self.fake.exec_script(match="echo", stdout=["uno", "dos"], stderr=["aviso"], code=3)
        r = sbx.exec_capture("n", ["echo", "x"], workdir="/p", env={"A": "1"}, user="root")
        self.assertEqual((r.returncode, r.stdout, r.stderr), (3, "uno\ndos\n", "aviso\n"))
        c = self.fake.last_call("exec")
        self.assertEqual(c.rest, ["-w", "/p", "-u", "root", "-e", "A=1", "n", "echo", "x"])
        self.assertEqual(
            c.exec, {"sandbox": "n", "argv": ["echo", "x"], "interactive": False, "workdir": "/p",
                     "env": ["A=1"], "user": "root"})
        self.assertEqual(c.stdin_kind, "devnull")

    def test_check_convierte_el_codigo_en_error(self):
        self.fake.exec_script(code=2, stderr=["mal"])
        with self.assertRaises(sbx.SbxError) as ctx:
            sbx.exec_capture("n", ["x"], check=True)
        self.assertEqual(ctx.exception.returncode, 2)

    def test_125_es_siempre_error(self):
        self.fake.exec_script(code=125, stderr=["error: sandbox 'n' not found"])
        with self.assertRaises(sbx.SbxError) as ctx:
            sbx.exec_capture("n", ["x"])
        self.assertEqual(ctx.exception.returncode, 125)

    def test_sandbox_que_no_existe_con_strict_exec(self):
        self.fake.configure(strict_exec=True)
        with self.assertRaises(sbx.SbxError):
            sbx.exec_capture("otro", ["x"])

    def test_con_stdin_va_interactivo_y_se_apunta(self):
        sbx.exec_capture("n", ["sh", "-c", "cat >> /f"], stdin="linea 1\nlinea 2\n")
        c = self.fake.last_call("exec")
        self.assertEqual(c.rest[:2], ["-i", "n"])
        self.assertTrue(c.exec["interactive"])
        self.assertEqual(c.stdin_lines, ["linea 1", "linea 2"])
        self.assertEqual(c.stdin_kind, "pipe")

    def test_bytes(self):
        import base64

        datos = bytes(range(256))
        self.fake.exec_script(match="tar", stdout_b64=base64.b64encode(datos).decode())
        r = sbx.exec_capture("n", ["tar", "-cf", "-", "."], text=False)
        self.assertEqual(r.stdout, datos)

    def test_el_guion_puede_escribir_ficheros_del_host(self):
        f = os.path.join(self.tmp.name, "sub", "a.txt")
        self.fake.exec_script(writes={f: "hola"})
        sbx.exec_capture("n", ["x"])
        with open(f) as fh:
            self.assertEqual(fh.read(), "hola")

    def test_times_y_orden_de_los_guiones(self):
        self.fake.exec_script(match="v", stdout=["primera"], times=1)
        self.fake.exec_script(stdout=["siguiente"])
        self.assertEqual(sbx.exec_capture("n", ["v"]).stdout, "primera\n")
        self.assertEqual(sbx.exec_capture("n", ["v"]).stdout, "siguiente\n")


class ExecPopenTest(Base):
    def setUp(self):
        super().setUp()
        self.fake.add_sandbox("n")

    def cerrar(self, p):
        for f in (p.stdin, p.stdout, p.stderr):
            if f and not f.closed:
                f.close()
        p.wait(10)

    def test_sin_interactivo_stdin_es_devnull(self):
        self.fake.exec_script(stdout=["a", "b"])
        p = sbx.exec("n", ["x"])
        self.assertIsNone(p.stdin)
        self.assertEqual(p.stdout.read(), "a\nb\n")
        self.assertEqual(p.wait(10), 0)
        self.cerrar(p)
        self.assertEqual(self.fake.last_call("exec").stdin_kind, "devnull")

    def test_claude_falso_habla_stream_json(self):
        self.fake.claude(
            steps=[
                {"say": "Voy a mirar"},
                {"tool": "Bash", "input": {"command": "ls"}, "output": "a.txt"},
                {"ask": [{"question": "¿Cuál?", "header": "Uno", "multiSelect": False,
                          "options": [{"label": "A", "description": "a"}]}]},
                {"say": "Listo"},
            ],
            session_id="sesion-1", model="claude-haiku-5-5",
        )
        p = sbx.exec(
            "n", ["env", "-u", "GH_TOKEN", "timeout", "300", "claude", "-p", "--output-format", "stream-json"],
            workdir="/proj", interactive=True)
        eventos = []

        def leer():
            return json.loads(p.stdout.readline())

        p.stdin.write(json.dumps({"type": "user", "message": {"role": "user", "content": "hola"}}) + "\n")
        p.stdin.flush()
        init = leer()
        self.assertEqual((init["type"], init["subtype"], init["session_id"], init["cwd"]),
                         ("system", "init", "sesion-1", "/proj"))
        eventos.append(leer())
        self.assertEqual(eventos[-1]["message"]["content"][0]["text"], "Voy a mirar")
        eventos.append(leer())
        self.assertEqual(eventos[-1]["message"]["content"][0]["type"], "tool_use")
        permiso = leer()
        self.assertEqual(permiso["type"], "control_request")
        self.assertEqual(permiso["request"]["subtype"], "can_use_tool")
        self.assertEqual(permiso["request"]["tool_name"], "Bash")
        allow = {"type": "control_response", "response": {
            "subtype": "success", "request_id": permiso["request_id"],
            "response": {"behavior": "allow", "updatedInput": permiso["request"]["input"]}}}
        p.stdin.write(json.dumps(allow) + "\n")
        p.stdin.flush()
        resultado = leer()
        self.assertEqual(resultado["message"]["content"][0]["content"], "a.txt")
        leer()  # el assistant con la pregunta
        pregunta = leer()
        self.assertEqual(pregunta["request"]["tool_name"], "AskUserQuestion")
        self.assertEqual(pregunta["request"]["input"]["questions"][0]["header"], "Uno")
        deny = {"type": "control_response", "response": {
            "subtype": "success", "request_id": pregunta["request_id"],
            "response": {"behavior": "deny", "message": "decide tú"}}}
        p.stdin.write(json.dumps(deny) + "\n")
        p.stdin.flush()
        r = leer()
        self.assertTrue(r["message"]["content"][0]["is_error"])
        self.assertEqual(r["message"]["content"][0]["content"], "decide tú")
        leer()  # assistant «Listo»
        final = leer()
        self.assertEqual((final["type"], final["subtype"], final["is_error"]), ("result", "success", False))
        self.assertEqual(final["result"], "Listo")
        self.assertEqual(final["session_id"], "sesion-1")
        self.assertIn("claude-haiku-5-5", final["modelUsage"])
        self.assertEqual(final["usage"]["output_tokens_details"]["thinking_tokens"], 5)
        p.stdin.close()
        self.assertEqual(p.wait(10), 0)
        self.cerrar(p)
        c = self.fake.last_call("exec")
        mensajes = c.stdin_messages()
        self.assertEqual(mensajes[0]["message"]["content"], "hola")
        self.assertEqual([m["type"] for m in mensajes], ["user", "control_response", "control_response"])
        self.assertEqual(c.returncode, 0)

    def test_claude_falso_con_error_de_cuota_y_escritura(self):
        f = os.path.join(self.tmp.name, "nuevo.txt")
        self.fake.claude(
            steps=[{"tool": "Write", "input": {"file_path": f}, "writes": {f: "x"}}],
            result={"is_error": True, "subtype": "success", "api_error": "usage_limit_reached",
                    "result": "You've hit your limit"},
            wait_eof=False,
        )
        p = sbx.exec("n", ["claude"], interactive=True)
        p.stdin.write(json.dumps({"type": "user", "message": {"role": "user", "content": "x"}}) + "\n")
        p.stdin.flush()
        lineas = []
        while True:
            linea = p.stdout.readline()
            if not linea:
                break
            ev = json.loads(linea)
            lineas.append(ev)
            if ev["type"] == "control_request":
                p.stdin.write(json.dumps({"type": "control_response", "response": {
                    "subtype": "success", "request_id": ev["request_id"],
                    "response": {"behavior": "allow", "updatedInput": ev["request"]["input"]}}}) + "\n")
                p.stdin.flush()
        self.assertEqual(p.wait(10), 0)
        self.cerrar(p)
        self.assertEqual(lineas[-1]["type"], "result")
        self.assertTrue(lineas[-1]["is_error"])
        self.assertEqual(lineas[-1]["api_error"], "usage_limit_reached")
        self.assertTrue(os.path.exists(f))

    def test_claude_falso_sin_result_y_con_salida_forzada(self):
        self.fake.claude(steps=[{"say": "a"}, {"raw": "esto no es json"}, {"exit": 7}])
        p = sbx.exec("n", ["claude"], interactive=True)
        p.stdin.write(json.dumps({"type": "user", "message": {"role": "user", "content": "x"}}) + "\n")
        p.stdin.flush()
        salida = p.stdout.read().splitlines()
        self.assertEqual(p.wait(10), 7)
        self.cerrar(p)
        self.assertEqual(salida[-1], "esto no es json")
        self.assertEqual(len(salida), 3)  # init, assistant, raw

    def test_se_puede_matar_el_proceso(self):
        self.fake.exec_script(sleep=30)
        p = sbx.exec("n", ["x"])
        for _ in range(100):  # espera a que el falso arranque y apunte la llamada
            if self.fake.last_call("exec") and self.fake.last_call("exec").exec:
                break
            time.sleep(0.05)
        p.terminate()
        self.assertNotEqual(p.wait(10), 0)
        self.cerrar(p)
        # Sin registro de salida: lo mataron.
        self.assertIsNone(self.fake.last_call("exec").returncode)


class ExecTerminalTest(Base):
    """`exec_terminal`: hereda la terminal (sin tuberías ni sesión nueva) y traduce el 125."""

    def setUp(self):
        super().setUp()
        self.fake.add_sandbox("n")
        # El test puede no tener tty en stdin: se le pone un pty de verdad como fd 0 mientras dura.
        maestro, esclavo = pty.openpty()
        self.addCleanup(os.close, maestro)
        self.addCleanup(os.close, esclavo)
        self.stdin_guardado = os.dup(0)
        os.dup2(esclavo, 0)
        self.addCleanup(self.restaurar_stdin)

    def restaurar_stdin(self):
        os.dup2(self.stdin_guardado, 0)
        os.close(self.stdin_guardado)

    def esperar_llamada(self):
        for _ in range(200):  # espera a que el falso arranque y apunte la llamada
            c = self.fake.last_call("exec")
            if c and c.exec:
                return c
            time.sleep(0.05)
        self.fail("el sbx falso no ha apuntado la llamada")

    def test_argumentos_y_hereda_la_terminal(self):
        self.fake.exec_script(read_stdin=False, code=0)
        p = sbx.exec_terminal("n", ["env", "-u", "GH_TOKEN", "claude", "hola mundo"], workdir="/proj")
        self.assertIsInstance(p, sbx.TerminalProcess)
        self.assertEqual(p.wait(10), 0)
        self.assertEqual(p.returncode, 0)
        c = self.fake.last_call("exec")
        self.assertEqual(c.argv[:2], ["--no-input", "exec"])
        self.assertEqual(c.rest, ["-it", "-w", "/proj", "n", "env", "-u", "GH_TOKEN", "claude", "hola mundo"])
        self.assertEqual(
            c.exec, {"sandbox": "n", "argv": ["env", "-u", "GH_TOKEN", "claude", "hola mundo"],
                     "interactive": True, "workdir": "/proj", "env": [], "user": None})
        self.assertTrue(c.no_input)
        # Ni /dev/null ni tubería: la terminal del que lo lanza.
        self.assertNotIn(c.stdin_kind, ("pipe", "devnull"))
        self.assertEqual(c.stdin_kind, "tty")

    def test_sin_workdir(self):
        self.fake.exec_script(read_stdin=False)
        self.assertEqual(sbx.exec_terminal("n", ["claude"]).wait(10), 0)
        self.assertEqual(self.fake.last_call("exec").rest, ["-it", "n", "claude"])

    def test_sin_tuberias_y_sin_sesion_nueva(self):
        self.fake.exec_script(read_stdin=False, sleep=30)
        p = sbx.exec_terminal("n", ["claude"], workdir="/p")
        try:
            self.esperar_llamada()
            self.assertIsNone(p.popen.stdin)
            self.assertIsNone(p.popen.stdout)
            self.assertIsNone(p.popen.stderr)
            # Misma sesión y mismo grupo que el test: el sbx exec conserva la terminal de control.
            self.assertEqual(os.getsid(p.pid), os.getsid(0))
            self.assertEqual(os.getpgid(p.pid), os.getpgid(0))
            self.assertIsNone(p.poll())
            self.assertIsNone(p.returncode)
        finally:
            p.kill()
            p.popen.wait(10)

    def test_el_codigo_de_dentro_se_devuelve(self):
        self.fake.exec_script(read_stdin=False, code=3)
        p = sbx.exec_terminal("n", ["claude"])
        self.assertEqual(p.wait(10), 3)
        self.assertEqual(p.poll(), 3)

    def test_125_es_sbx_error_al_esperar(self):
        self.fake.exec_script(read_stdin=False, code=125)
        p = sbx.exec_terminal("n", ["claude"], workdir="/p")
        with self.assertRaises(sbx.SbxError) as ctx:
            p.wait(10)
        self.assertEqual(ctx.exception.returncode, 125)
        self.assertEqual(ctx.exception.command, ["exec", "-it", "-w", "/p", "n", "claude"])
        self.assertEqual(p.returncode, 125)  # en bruto
        with self.assertRaises(sbx.SbxError):
            p.poll()

    def test_terminate_y_kill(self):
        self.fake.exec_script(read_stdin=False, sleep=30)
        p = sbx.exec_terminal("n", ["claude"])
        self.esperar_llamada()
        p.terminate()
        self.assertEqual(p.wait(10), -signal.SIGTERM)
        self.fake.exec_script(read_stdin=False, sleep=30)
        q = sbx.exec_terminal("n", ["claude"])
        q.kill()
        self.assertEqual(q.wait(10), -signal.SIGKILL)

    def test_wait_con_limite(self):
        self.fake.exec_script(read_stdin=False, sleep=30)
        p = sbx.exec_terminal("n", ["claude"])
        try:
            with self.assertRaises(subprocess.TimeoutExpired):
                p.wait(0.2)
        finally:
            p.kill()
            p.popen.wait(10)

    def test_sin_sbx_en_el_path_es_sbx_error(self):
        vacio = os.path.join(self.tmp.name, "vacio")
        os.mkdir(vacio)
        with unittest.mock.patch.dict(os.environ, {"PATH": vacio}):
            with self.assertRaises(sbx.SbxError) as ctx:
                sbx.exec_terminal("n", ["claude"])
        self.assertIn("No se encuentra sbx", str(ctx.exception))

    def test_otro_oserror_es_sbx_error(self):
        with unittest.mock.patch("subprocess.Popen", side_effect=PermissionError("denegado")):
            with self.assertRaises(sbx.SbxError) as ctx:
                sbx.exec_terminal("n", ["claude"])
        self.assertIn("denegado", str(ctx.exception))


class PolicyTest(Base):
    def setUp(self):
        super().setUp()
        self.fake.add_sandbox("n")

    def test_allow_y_deny(self):
        sbx.policy_allow("n", "**")
        sbx.policy_deny("n", ["10.0.0.0/8", "localhost"])
        self.assertEqual(self.fake.last_call("policy allow").rest, ["network", "--sandbox", "n", "**"])
        self.assertEqual(self.fake.last_call("policy deny").rest,
                         ["network", "--sandbox", "n", "10.0.0.0/8,localhost"])
        reglas = sbx.policy_rules("n")
        self.assertEqual([(r["decision"], r["resources"]) for r in reglas],
                         [("allow", ["**"]), ("deny", ["10.0.0.0/8", "localhost"])])

    def test_un_allow_contrario_a_un_deny_falla(self):
        sbx.policy_deny("n", "localhost")
        with self.assertRaises(sbx.SbxError) as ctx:
            sbx.policy_allow("n", "localhost")
        self.assertIn("conflicting", str(ctx.exception))

    def test_una_regla_repetida_no_se_duplica(self):
        sbx.policy_allow("n", "**")
        sbx.policy_allow("n", "**")
        self.assertEqual(len(sbx.policy_rules("n")), 1)

    def test_policy_de_un_sandbox_que_no_existe_falla(self):
        with self.assertRaises(sbx.SbxError):
            sbx.policy_allow("otro", "**")

    def test_clear_quita_solo_las_del_sandbox(self):
        self.fake.add_sandbox("m")
        sbx.policy_allow("n", "**")
        sbx.policy_allow("m", "**")
        self.fake.add_rule("n", "allow", "api.anthropic.com", editable=False)
        self.assertEqual(sbx.policy_clear("n"), 1)
        self.assertEqual(sbx.policy_rules("n"), [])
        self.assertEqual(len(sbx.policy_rules("m")), 1)
        self.assertEqual(len(self.fake.rules()), 2)  # la de m y la del kit (no editable)
        rm = self.fake.last_call("policy rm")
        self.assertIn("--force", rm.rest)
        self.assertIn("--sandbox", rm.rest)

    def test_clear_con_el_sandbox_ya_borrado(self):
        sbx.policy_allow("n", "**")
        # El falso (como sbx) borra las reglas con el sandbox; se siembra una a mano para ver que
        # policy_clear no necesita que el sandbox exista.
        self.fake.add_rule("ya-borrado", "deny", "localhost")
        self.assertEqual(sbx.policy_clear("ya-borrado"), 1)


class SecretosYPlantillasTest(Base):
    def test_secrets_por_defecto(self):
        self.assertEqual(sbx.secrets(), ["anthropic"])
        self.assertEqual(self.fake.last_call("secret ls").rest, ["-g", "--json"])

    def test_secrets_con_github(self):
        self.fake.set_secrets(["anthropic", "github"])
        self.assertEqual(sbx.secrets(), ["anthropic", "github"])

    def test_secrets_objeto_entero_con_el_formato_real(self):
        grabado = os.path.join(_path.RAIZ, "tests", "data", "sbx", "sbx-secret-ls.json")
        with open(grabado, encoding="utf-8") as f:
            self.fake.set_secrets(json.load(f))
        self.assertEqual(sbx.secrets(), ["anthropic", "ejemplo-servicio"])

    def test_secrets_sin_nada(self):
        self.fake.set_secrets([])
        self.assertEqual(sbx.secrets(), [])

    def test_template_ls_trae_la_base(self):
        plantillas = sbx.template_ls()
        self.assertEqual([(t["repository"], t["tag"]) for t in plantillas],
                         [("docker.io/docker/sandbox-templates", "claude-code")])

    def test_template_ls_con_una_sembrada(self):
        self.fake.add_template("docker.io/library/agent-sandbox", "latest", size=5 * 2**30)
        plantillas = sbx.template_ls()
        self.assertEqual(plantillas[-1]["repository"], "docker.io/library/agent-sandbox")
        self.assertEqual(plantillas[-1]["size"], 5 * 2**30)

    def tar_de_imagen(self, ruta, tags):
        manifest = json.dumps([{"Config": "x.json", "RepoTags": tags, "Layers": []}]).encode()
        with tarfile.open(ruta, "w") as tar:
            info = tarfile.TarInfo("manifest.json")
            info.size = len(manifest)
            tar.addfile(info, io.BytesIO(manifest))

    def test_template_load_lee_los_tags_del_tar(self):
        ruta = os.path.join(self.tmp.name, "imagen.tar")
        self.tar_de_imagen(ruta, ["agent-sandbox:latest"])
        sbx.template_load(ruta)
        self.assertEqual(self.fake.last_call("template load").rest, [ruta])
        self.assertIn(("docker.io/library/agent-sandbox", "latest"),
                      [(t["repository"], t["tag"]) for t in sbx.template_ls()])

    def test_template_load_sin_manifest_usa_el_config(self):
        ruta = os.path.join(self.tmp.name, "raro.tar")
        with open(ruta, "wb") as f:
            f.write(b"no es un tar")
        self.fake.configure(template_load=[{"repository": "docker.io/library/otra", "tag": "1"}])
        sbx.template_load(ruta)
        self.assertIn("docker.io/library/otra", [t["repository"] for t in sbx.template_ls()])

    def test_template_load_de_un_fichero_que_no_existe_falla(self):
        with self.assertRaises(sbx.SbxError):
            sbx.template_load(os.path.join(self.tmp.name, "no-existe.tar"))

    def test_template_ls_que_falla(self):
        self.fake.respond("template ls", code=1, stderr="error: daemon\n")
        with self.assertRaises(sbx.SbxError):
            sbx.template_ls()


class RespuestasPreparadasTest(Base):
    def test_una_respuesta_por_llamada(self):
        self.fake.respond_seq("version", [{"code": 1, "stderr": "caído"}, None, {"stdout": "sbx version v9.9.9"}])
        with self.assertRaises(sbx.SbxError):
            sbx.version()
        self.assertEqual(sbx.version(), "v0.55.0")  # `null`: lo normal
        self.assertEqual(sbx.version(), "v9.9.9")
        self.assertEqual(sbx.version(), "v9.9.9")  # la última se repite
        self.assertEqual(self.fake.commands(), ["version"] * 4)

    def test_orden_no_soportada(self):
        with self.assertRaises(sbx.SbxError) as ctx:
            sbx.run(["inventada"])
        self.assertEqual(ctx.exception.returncode, 99)

    def test_el_aviso_de_reinicio_del_daemon_es_sbx_error(self):
        ruta = os.path.join(_path.RAIZ, "tests", "data", "sbx", "sbx-daemon-restart.stderr")
        with open(ruta, encoding="utf-8") as f:
            self.fake.respond("ls", code=1, stderr=f.read())
        with self.assertRaises(sbx.SbxError) as ctx:
            sbx.ls()
        self.assertIn("restart", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
