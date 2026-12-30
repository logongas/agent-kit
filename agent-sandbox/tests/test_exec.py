"""`exec` (exec_cmd.py) with the fake sbx: every exit code, its results folder, and `status`, `stop` and `list`."""

import contextlib
import io
import os
import pty
import signal
import subprocess
import sys
import tempfile
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx

from agent_sandbox import VERSION, cli, execution, output, registry

PLANTILLA = "docker.io/library/agent-sandbox"
MARCA = "verificar"
PREFIJO = ["env", "-u", "GH_TOKEN", "sh", "-c", 'exec "$@" 2>&1', "sh"]
ESPERA_S = 40
CAMPOS_RESULT = [
    "schema_version", "status", "exit_code", "command_exit_code", "error", "started_at", "finished_at",
    "duration_ms", "project", "git_branch", "git_commit", "host", "executor_version", "sbx_version",
]


class Base(unittest.TestCase):
    def setUp(self):
        self.fake = fakesbx.FakeSbx(self)
        self.fake.add_template(PLANTILLA)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.proyecto = os.path.join(self.root, "proyecto")
        os.makedirs(self.proyecto)
        self.home = os.path.join(self.root, "home")
        os.makedirs(os.path.join(self.home, ".claude", "skills", "uno"))
        with open(os.path.join(self.home, ".claude", "CLAUDE.md"), "w", encoding="utf-8") as f:
            f.write("personal\n")
        patch = unittest.mock.patch.dict(os.environ, {"HOME": self.home})
        patch.start()
        self.addCleanup(patch.stop)
        self.out = os.path.join(self.root, "res")

    def argv(self, *opciones, orden=("sh", MARCA)):
        return ["exec", "--output", self.out, "--project", self.proyecto, *opciones, "--", *orden]

    def lanzar(self, *argv):
        stdout, stderr = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            codigo = cli.main(list(argv))
        self.stdout, self.stderr = stdout.getvalue(), stderr.getvalue()
        return codigo

    def ejecutar(self, *opciones, **kw):
        return self.lanzar(*self.argv(*opciones, **kw))

    def leer(self, nombre):
        with open(os.path.join(self.out, nombre), encoding="utf-8") as f:
            return f.read()

    def resultado(self):
        return output.read_json(os.path.join(self.out, "result.json"))

    def estado(self):
        return output.read_json(os.path.join(self.out, "status.json"))

    def llamada(self, texto=MARCA):
        return next(c for c in self.fake.calls("exec") if texto in c.exec["argv"])

    def sin_vm(self):
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual([r for r in self.fake.rules() if r["applies_to"].startswith("sandbox:")], [])
        self.assertEqual(registry.load_entries(), [])

    def comprobar(self, codigo, estado, codigo_orden):
        datos = self.resultado()
        self.assertEqual(list(datos), CAMPOS_RESULT)
        self.assertEqual((datos["status"], datos["exit_code"], datos["command_exit_code"]), (estado, codigo, codigo_orden))
        self.assertEqual(self.estado()["state"], estado)
        self.sin_vm()
        return datos


class CodigosTest(Base):
    def test_orden_que_acaba_bien_sale_con_0(self):
        self.fake.exec_script(match=MARCA, stdout=["una", "dos"], stderr=["ojo"])
        self.assertEqual(self.ejecutar(), 0, self.stderr)
        datos = self.comprobar(0, "completed", 0)
        self.assertIsNone(datos["error"])
        self.assertIsNone(datos["git_commit"])
        self.assertEqual((datos["project"], datos["executor_version"]), (self.proyecto, VERSION))
        self.assertIsInstance(datos["duration_ms"], int)
        self.assertEqual(sorted(os.listdir(self.out)), ["exec.log", "request.json", "result.json", "status.json"])
        # stdout and stderr together, in the log and in the terminal; what agent-sandbox says, in stderr.
        self.assertEqual(self.leer("exec.log"), "ojo\nuna\ndos\n")
        self.assertEqual(self.stdout, "ojo\nuna\ndos\n")
        self.assertIn("Estado: completed", self.stderr)

        peticion = output.read_json(os.path.join(self.out, "request.json"))
        self.assertEqual((peticion["kind"], peticion["command"]), ("exec", ["sh", MARCA]))
        self.assertEqual((peticion["schema_version"], peticion["timeout_s"], peticion["git"]), (1, None, "ro"))

        llamada = self.llamada()
        self.assertEqual(llamada.exec["argv"], [*PREFIJO, "sh", MARCA])
        self.assertEqual(llamada.exec["workdir"], self.proyecto)
        self.assertFalse(llamada.exec["interactive"])
        self.assertEqual(len(self.fake.calls("exec")), 2)  # los hooks de sbx quitados y la orden: sin agente, recogida ni CLAUDE.md

    def test_orden_que_acaba_mal_sale_con_1(self):
        self.fake.exec_script(match=MARCA, code=3)
        self.assertEqual(self.ejecutar(), 1)
        datos = self.comprobar(1, "failed", 3)
        self.assertIn("código 3", datos["error"])

    def test_timeout_de_dentro_sale_con_3(self):
        self.fake.exec_script(match=MARCA, code=124)
        self.assertEqual(self.ejecutar("--timeout", "60"), 3)
        datos = self.comprobar(3, "timeout", 124)
        self.assertIn("--timeout", datos["error"])
        argv = self.llamada().exec["argv"]
        self.assertEqual(argv[:len(PREFIJO) + 1], [*PREFIJO, "timeout"])
        self.assertIn(int(argv[len(PREFIJO) + 1]), range(1, 61))
        self.assertEqual(argv[len(PREFIJO) + 2:], ["sh", MARCA])

    def test_un_124_sin_timeout_es_de_la_orden(self):
        self.fake.exec_script(match=MARCA, code=124)
        self.assertEqual(self.ejecutar(), 1)
        self.comprobar(1, "failed", 124)

    def test_limite_del_host_sale_con_3(self):
        self.fake.exec_script(match=MARCA, stdout=["empieza"], sleep=120)
        with unittest.mock.patch.object(execution, "HOST_MARGIN_S", 0):
            self.assertEqual(self.ejecutar("--timeout", "1"), 3)
        datos = self.comprobar(3, "timeout", None)
        self.assertIn("límite del host", datos["error"])
        self.assertEqual(self.leer("exec.log"), "empieza\n")

    def test_125_es_infra_error(self):
        self.fake.exec_script(match=MARCA, code=125)
        self.assertEqual(self.ejecutar(), 5)
        self.comprobar(5, "infra_error", 125)

    def test_fallo_de_sbx_es_infra_error(self):
        self.fake.respond("create", code=1, stderr="error: boom")
        self.assertEqual(self.ejecutar(), 5)
        datos = self.comprobar(5, "infra_error", None)
        self.assertIn("boom", datos["error"])
        self.assertEqual(self.leer("exec.log"), "")

    def test_proyecto_ocupado_sale_con_6_sin_tocar_output(self):
        otra = unittest.mock.Mock(output=os.path.join(self.root, "otra"), project=self.proyecto, agent="claude")
        with registry.claim(otra):
            self.assertEqual(self.ejecutar(), 6)
        self.assertFalse(os.path.exists(self.out))
        self.assertEqual(self.fake.calls(), [])

    def test_errores_de_uso_salen_con_2_sin_crear_nada(self):
        casos = [
            ["exec", "--project", self.proyecto, "--", "true"],
            ["exec", "--output", self.out, "--project", self.proyecto],
            ["exec", "--output", self.out, "--project", self.proyecto, "--"],
            self.argv("--timeout", "0"),
            self.argv("--mount", os.path.join(self.root, "no-existe")),
            ["exec", "--output", self.out, "--project", os.path.join(self.root, "no"), "--", "true"],
        ]
        for argv in casos:
            with self.subTest(argv=argv):
                self.assertEqual(self.lanzar(*argv), 2)
                self.assertFalse(os.path.exists(self.out))
        self.assertEqual(self.fake.calls(), [])

    def test_la_orden_va_tal_cual_tambien_con_mas_guiones(self):
        orden = ["git", "log", "--timeout", "1", "--", "fichero con espacios"]
        self.assertEqual(self.ejecutar(orden=orden), 0, self.stderr)
        self.assertEqual(self.llamada("git").exec["argv"], [*PREFIJO, *orden])


class VmTest(Base):
    def workspaces(self):
        crear = self.fake.last_call("create")
        return crear.rest[crear.rest.index("claude") + 1:]

    def test_sin_nada_de_la_persona_y_con_git_y_mounts(self):
        subprocess.run(["git", "init", "-q", "-b", "main", self.proyecto], check=True)
        subprocess.run(
            ["git", "-c", "user.name=a", "-c", "user.email=a@b", "commit", "-q", "--allow-empty", "-m", "uno"],
            cwd=self.proyecto, check=True,
        )
        extra = os.path.join(self.root, "extra")
        os.makedirs(extra)
        self.assertEqual(self.ejecutar("--mount", extra), 0, self.stderr)
        self.assertEqual(
            self.workspaces(), [self.proyecto, os.path.join(self.proyecto, ".git") + ":ro", extra + ":ro"])
        datos = self.resultado()
        self.assertEqual(datos["git_branch"], "main")
        self.assertRegex(datos["git_commit"], r"^[0-9a-f]{40}$")
        self.assertEqual([c.command for c in self.fake.calls() if c.command.startswith("policy")][:2],
                         ["policy allow", "policy deny"])

    def test_git_rw_monta_el_git_con_escritura(self):
        subprocess.run(["git", "init", "-q", self.proyecto], check=True)
        self.assertEqual(self.ejecutar("--git", "rw"), 0, self.stderr)
        self.assertIn(os.path.join(self.proyecto, ".git"), self.workspaces())


    def test_git_rw_en_una_subcarpeta_es_error_de_uso(self):
        subprocess.run(["git", "init", "-q", self.proyecto], check=True)
        subcarpeta = os.path.join(self.proyecto, "sub")
        os.makedirs(subcarpeta)
        argv = ["exec", "--output", self.out, "--project", subcarpeta, "--git", "rw", "--", "true"]
        self.assertEqual(self.lanzar(*argv), 2)
        self.assertIn("la raíz del repositorio o del worktree", self.stderr)
        self.assertFalse(os.path.exists(self.out))
        self.assertEqual(self.fake.calls(), [])


class OtraTerminalTest(Base):
    """`status`, `stop`, `list` and the signals on an `exec` launched in a subprocess."""

    def setUp(self):
        super().setUp()
        self.proc = None
        self.addCleanup(self._matar)
        self.fake.exec_script(match=MARCA, stdout=["empieza"], sleep=120)

    def _matar(self):
        if self.proc is not None:
            if self.proc.poll() is None:
                self.proc.kill()
            self.proc.communicate()

    def arrancar(self):
        env = dict(os.environ, PYTHONPATH=_path.LIB)
        self.proc = subprocess.Popen(
            [sys.executable, "-m", "agent_sandbox", *self.argv()], env=env, stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        )
        fin = time.monotonic() + ESPERA_S
        while time.monotonic() < fin:
            with contextlib.suppress(OSError):
                if "empieza" in self.leer("exec.log"):
                    return
            if self.proc.poll() is not None:
                break
            time.sleep(0.05)
        self.fail("la orden no arrancó")

    def test_status_list_y_stop(self):
        self.arrancar()
        self.assertEqual(self.lanzar("status", self.out), 0)
        self.assertIn("Estado: running", self.stdout)
        self.assertEqual(self.lanzar("list"), 0)
        self.assertRegex(self.stdout, r"exec\s+running")

        self.assertEqual(self.lanzar("stop", self.out), 0, self.stderr)
        self.assertEqual(self.proc.wait(timeout=ESPERA_S), 4)
        datos = self.comprobar(4, "stopped", None)
        self.assertEqual(datos["error"], "Parado (SIGTERM).")

        self.assertEqual(self.lanzar("status", self.out), 4)
        self.assertIn("Código de la orden: ?", self.stdout)
        self.assertNotIn("Coste", self.stdout)
        self.assertNotIn("Ficheros cambiados", self.stdout)

    def test_sigint_sale_con_4(self):
        self.arrancar()
        self.proc.send_signal(signal.SIGINT)
        self.assertEqual(self.proc.wait(timeout=ESPERA_S), 4)
        self.comprobar(4, "stopped", None)

    def test_cerrar_la_ventana_borra_la_vm_y_sale_con_4(self):
        """A real pty is closed: from then on its writes fail. The signal, as the kernel sends it, may be repeated."""
        maestro, esclavo = pty.openpty()
        self.proc = subprocess.Popen(
            [sys.executable, "-m", "agent_sandbox", *self.argv()], env=dict(os.environ, PYTHONPATH=_path.LIB),
            stdin=esclavo, stdout=esclavo, stderr=esclavo,
            preexec_fn=lambda: signal.signal(signal.SIGHUP, signal.SIG_DFL),  # the tests may run with nohup
        )
        os.close(esclavo)
        fin = time.monotonic() + ESPERA_S
        while time.monotonic() < fin and not (
                os.path.exists(os.path.join(self.out, "exec.log")) and "empieza" in self.leer("exec.log")):
            time.sleep(0.05)
        os.close(maestro)
        for _ in range(2):
            self.proc.send_signal(signal.SIGHUP)
            time.sleep(0.02)
        self.assertEqual(self.proc.wait(timeout=ESPERA_S), 4)
        self.assertEqual(self.comprobar(4, "stopped", None)["error"], "Parado (SIGHUP).")
        self.assertEqual(self.fake.sandbox_names(), [])

    def test_huerfana_deja_un_result_de_exec(self):
        self.arrancar()
        descendientes = fakesbx.descendants(self.proc.pid)
        self.addCleanup(fakesbx.kill_pids, descendientes)
        self.proc.kill()
        self.proc.wait(timeout=ESPERA_S)
        self.assertEqual(self.lanzar("status", self.out), 5, self.stderr)
        self.comprobar(5, "infra_error", None)


if __name__ == "__main__":
    unittest.main()
