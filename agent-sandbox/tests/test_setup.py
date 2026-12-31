"""`setup` (setup.py): los siete pasos, con el sbx y el docker falsos. Nada toca el sbx ni el docker de verdad.

Sin terminal por defecto (`interactive=False`): lo que pregunta `setup` se contesta con `Preguntas`, que apunta
cada pregunta y devuelve lo que el test haya preparado. El `/dev/kvm` y la plataforma se inyectan.
"""

import argparse
import contextlib
import io
import json
import os
import signal
import subprocess
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
from test_reporting import Base as RunBase

from agent_sandbox import cli, output, registry, sbx, setup, template

CADUCADO = "Failed to authenticate. API Error: 401 OAuth access token is invalid."
GITHUB = "sbx secret rm github --force"


class Preguntas:
    """El `ask` de los tests: apunta las preguntas y contesta con `respuestas` (en orden; `default` si se acaban)."""

    def __init__(self, *respuestas):
        self.respuestas = list(respuestas)
        self.hechas = []

    def __call__(self, pregunta, default):
        self.hechas.append((pregunta, default))
        return self.respuestas.pop(0) if self.respuestas else default


class SetupBase(RunBase):
    def setUp(self):
        super().setUp()
        self.kvm = os.path.join(self.root, "kvm")
        open(self.kvm, "w").close()
        self.cache = os.path.join(self.root, "cache")
        patch = unittest.mock.patch.dict(os.environ, {"XDG_CACHE_HOME": self.cache})
        patch.start()
        self.addCleanup(patch.stop)
        for objetivo, nombre, valor in (
            (setup, "KVM", self.kvm),
            (setup.platform, "system", lambda: "Linux"),
            (setup.platform, "machine", lambda: "x86_64"),
            # La salida de `docker build` (la que ve la persona) no va al informe de los tests.
            (template, "BUILD_OUTPUT", subprocess.DEVNULL),
        ):
            p = unittest.mock.patch.object(objetivo, nombre, valor)
            p.start()
            self.addCleanup(p.stop)
        self.contesta()

    def contesta(self, code=0, **result):
        """Lo que contesta Claude al «hola» que comprueba su login (por defecto, bien)."""
        self.sbx.clear_exec()
        self.sbx.exec_script("claude -p hola", stdout=json.dumps(dict(
            {"type": "result", "subtype": "success", "is_error": False, "api_error_status": None, "result": "hola"},
            **result)), code=code)

    def caducado(self):
        self.contesta(1, is_error=True, api_error_status=401, result=CADUCADO)

    def lanzar(self, *, interactive=False, ask=None, **kw):
        salida = []
        ask = ask if ask is not None else Preguntas()
        with contextlib.redirect_stderr(io.StringIO()):  # los avisos de la limpieza de huérfanas
            codigo = setup.run_setup(None, out=salida.append, ask=ask, interactive=interactive, **kw)
        return codigo, "\n".join(salida)

    def llamadas(self, orden):
        """Las llamadas a sbx, sin las del sandbox del «hola» que comprueba el login."""
        return [c for c in self.sbx.calls(orden) if not self.es_del_hola(c)]

    def del_hola(self, orden):
        return [c for c in self.sbx.calls(orden) if self.es_del_hola(c)]

    @staticmethod
    def es_del_hola(call):
        return any(a.startswith(setup.PROBE_PREFIX) for a in call.rest)


class RequisitosTest(SetupBase):
    def test_todo_listo(self):
        for nombre, ok, mensaje in setup.check_requirements():
            with self.subTest(nombre=nombre):
                self.assertTrue(ok, mensaje)

    def test_los_requisitos_en_orden(self):
        self.assertEqual([n for n, _, _ in setup.check_requirements()], ["plataforma", "kvm", "docker", "sbx", "git"])

    def test_plataforma_que_no_es_linux_x86_64(self):
        for sistema, maquina in (("Darwin", "x86_64"), ("Linux", "aarch64"), ("Windows", "AMD64")):
            with self.subTest(sistema=sistema, maquina=maquina):
                ok, mensaje = setup.check_platform(sistema, maquina)
                self.assertFalse(ok)
                self.assertIn("Linux x86_64", mensaje)
        self.assertTrue(setup.check_platform("Linux", "x86_64")[0])

    def test_kvm_que_no_existe(self):
        ok, mensaje = setup.check_kvm(os.path.join(self.root, "no-existe"))
        self.assertFalse(ok)
        self.assertIn("KVM", mensaje)
        self.assertIn("modprobe", mensaje)

    def test_kvm_sin_lectura_y_escritura(self):
        os.chmod(self.kvm, 0o400)
        if os.access(self.kvm, os.W_OK):
            self.skipTest("se ejecuta como root: no hay permisos que quitar")
        ok, mensaje = setup.check_kvm(self.kvm)
        self.assertFalse(ok)
        self.assertIn("leer y escribir", mensaje)
        self.assertIn("usermod -aG kvm", mensaje)

    def test_docker_que_falla(self):
        self.sbx.docker_respond("info", code=1, stderr="permission denied while trying to connect to the docker API")
        ok, mensaje = setup.check_docker()
        self.assertFalse(ok)
        self.assertIn("permission denied", mensaje)
        self.assertIn("sin sudo", mensaje)

    def sin_nada_en_el_path(self):
        vacio = os.path.join(self.root, "vacio")
        os.makedirs(vacio, exist_ok=True)
        return unittest.mock.patch.dict(os.environ, {"PATH": vacio})

    def test_docker_que_no_esta(self):
        with self.sin_nada_en_el_path():
            ok, mensaje = setup.check_docker()
        self.assertFalse(ok)
        self.assertIn("No se encuentra docker", mensaje)

    def test_sbx_que_no_esta_dice_donde_instalarlo(self):
        with self.sin_nada_en_el_path():
            ok, mensaje = setup.check_sbx()
        self.assertFalse(ok)
        self.assertIn("No se encuentra sbx", mensaje)
        self.assertIn("https://docs.docker.com/ai/sandboxes/", mensaje)

    def test_sbx_con_su_version(self):
        ok, mensaje = setup.check_sbx()
        self.assertTrue(ok)
        self.assertEqual(mensaje, "sbx v0.55.0")

    def test_git_que_no_esta(self):
        with self.sin_nada_en_el_path():
            ok, mensaje = setup.check_git()
        self.assertFalse(ok)
        self.assertIn("No se encuentra git", mensaje)

    def test_git_con_su_version(self):
        ok, mensaje = setup.check_git()
        self.assertTrue(ok)
        self.assertIn("git version", mensaje)


class PasosTest(SetupBase):
    def test_enseña_los_siete_pasos_en_orden(self):
        _, salida = self.lanzar()
        lineas = [linea for linea in salida.splitlines() if linea[:1].isdigit()]
        self.assertEqual(
            [linea.split(" ", 1)[0] for linea in lineas], ["%d/7" % n for n in range(1, 8)],
        )
        self.assertEqual(
            lineas[1:6],
            ["2/7 Daemon de sbx", "3/7 Secreto «github» de sbx", "4/7 Login de Claude", "5/7 OpenCode",
             "6/7 Restos de sandboxes"],
        )

    def test_todo_listo_construye_y_sale_con_0(self):
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 0, salida)
        self.assertEqual(len(self.sbx.docker_calls("build")), 1)
        self.assertTrue(template.exists())
        self.assertIn("✓ Linux x86_64", salida)
        self.assertIn("✓ sbx v0.55.0", salida)
        self.assertIn("✓ git version", salida)
        self.assertIn("docker.io/library/agent-sandbox:latest lista en sbx", salida)
        self.assertIn("pesa 1,0 MB en sbx", salida)
        self.assertTrue(salida.rstrip().endswith("Todo listo: ya puedes aplicar planes en el sandbox con «/do-plan-aplicar»."))

    def test_sin_terminal_no_pregunta_nada(self):
        ask = Preguntas()
        self.sbx.add_sandbox("agent-sandbox-viejo-a1b2c3")
        self.sbx.configure(secrets=[])
        self.lanzar(ask=ask)
        self.assertEqual(ask.hechas, [])

    def test_la_orden_setup_esta_registrada_en_la_cli(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), unittest.mock.patch.object(setup, "is_terminal", lambda: False):
            codigo = cli.main(["setup"])
        self.assertEqual(codigo, 0, out.getvalue())
        self.assertIn("Plantilla", out.getvalue())
        self.assertTrue(template.exists())

    def test_sin_interactive_mira_si_stdin_y_stdout_son_terminal(self):
        with unittest.mock.patch.object(setup, "is_terminal", lambda: False):
            ask = Preguntas()
            salida = []
            self.sbx.configure(secrets=[])
            setup.run_setup(None, out=salida.append, ask=ask)
        self.assertEqual(ask.hechas, [])
        self.assertIn("✗ Falta el login de Claude", "\n".join(salida))

    def test_is_terminal(self):
        falso = unittest.mock.Mock()
        falso.isatty.return_value = True
        with unittest.mock.patch.object(setup.sys, "stdin", falso), unittest.mock.patch.object(setup.sys, "stdout", falso):
            self.assertTrue(setup.is_terminal())
        sin = unittest.mock.Mock()
        sin.isatty.return_value = False
        with unittest.mock.patch.object(setup.sys, "stdin", sin), unittest.mock.patch.object(setup.sys, "stdout", falso):
            self.assertFalse(setup.is_terminal())


class RequisitosFaltanTest(SetupBase):
    def test_si_falta_un_requisito_no_sigue_y_sale_con_1(self):
        os.remove(self.kvm)
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("✗ No existe", salida)
        self.assertIn("Faltan requisitos", salida)
        self.assertNotIn("2/7", salida)
        self.assertEqual(self.sbx.docker_calls("build"), [])
        self.assertEqual(self.llamadas("secret ls"), [])

    def test_comprueba_todos_los_requisitos_aunque_falle_uno(self):
        os.remove(self.kvm)
        self.sbx.docker_respond("info", code=1, stderr="boom")
        _, salida = self.lanzar()
        self.assertEqual(salida.count("✗"), 2)

    def test_cada_fallo_dice_que_hacer(self):
        os.remove(self.kvm)
        self.sbx.docker_respond("info", code=1, stderr="boom")
        _, salida = self.lanzar()
        self.assertIn("modprobe", salida)
        self.assertIn("usermod -aG docker", salida)


class DaemonTest(SetupBase):
    REINICIO = (
        "Docker Sandboxes has been updated and needs to restart; all running sandboxes will be stopped\n"
        "error: daemon restart declined by user; run sbx daemon restart\n"
    )

    def test_responde(self):
        codigo, salida = self.lanzar()
        self.assertIn("✓ El daemon de sbx responde.", salida)
        self.assertEqual(codigo, 0)

    def test_si_pide_reinicio_lo_dice_da_la_orden_y_no_la_lanza(self):
        self.sbx.respond("ls", code=1, stderr=self.REINICIO)
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("✗ sbx pide reiniciar su daemon", salida)
        self.assertIn("  sbx daemon restart", salida)
        self.assertEqual(self.llamadas("daemon restart"), [])
        self.assertEqual(self.llamadas("rm"), [])

    def test_si_pide_reinicio_no_sigue(self):
        self.sbx.respond("ls", code=1, stderr=self.REINICIO)
        _, salida = self.lanzar()
        self.assertNotIn("3/7", salida)
        self.assertEqual(self.llamadas("secret ls"), [])
        self.assertEqual(self.sbx.docker_calls("build"), [])

    def test_el_aviso_puede_salir_por_stdout(self):
        self.sbx.respond("ls", code=1, stdout=self.REINICIO)
        _, salida = self.lanzar()
        self.assertIn("pide reiniciar su daemon", salida)

    def test_si_no_responde_por_otra_razon(self):
        self.sbx.respond("ls", code=1, stderr="error: cannot connect to sandboxd")
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("✗ El daemon de sbx no responde", salida)
        self.assertIn("cannot connect to sandboxd", salida)
        self.assertIn("sbx daemon start", salida)
        self.assertNotIn("3/7", salida)

    def test_daemon_state(self):
        self.assertEqual(sbx.daemon_state(), ("ok", ""))
        self.sbx.respond("ls", code=1, stderr=self.REINICIO)
        estado, detalle = sbx.daemon_state()
        self.assertEqual(estado, "restart")
        self.assertIn("needs to restart", detalle)
        self.sbx.respond("ls", code=1, stderr=self.SIN_SESION)
        self.assertEqual(sbx.daemon_state()[0], "login")

    # La sesión de Docker

    SIN_SESION = "error: not signed in to Docker\n  try: sbx login\n"

    def sin_sesion(self, *respuestas, code=0, entra=True):
        """Lanza setup con terminal y sin sesión de Docker. `entra`: si el login la inicia."""
        self.sbx.respond("ls", code=1, stderr=self.SIN_SESION)
        logins = []

        def login():
            logins.append(1)
            if entra:
                self.sbx.respond_seq("ls", [{}])  # lo normal
            return code

        ask = Preguntas(*respuestas)
        codigo, salida = self.lanzar(interactive=True, ask=ask, docker_login=login)
        return codigo, salida, logins, ask

    def test_sin_sesion_y_sin_terminal_dice_como_iniciarla(self):
        self.sbx.respond("ls", code=1, stderr=self.SIN_SESION)
        codigo, salida = self.lanzar(docker_login=lambda: self.fail("no debe lanzar el login"))
        self.assertEqual(codigo, 1)
        self.assertIn("✗ Falta iniciar la sesión de Docker", salida)
        self.assertIn("sbx login", salida)
        self.assertNotIn("no responde", salida)
        self.assertNotIn("3/7", salida)

    def test_sin_sesion_y_con_terminal_la_inicia_y_sigue(self):
        codigo, salida, logins, ask = self.sin_sesion()
        self.assertEqual(ask.hechas[0], ("¿Iniciar la sesión de Docker ahora?", True))
        self.assertEqual(len(logins), 1)
        self.assertIn("✓ El daemon de sbx responde.", salida)
        self.assertEqual(codigo, 0, salida)

    def test_si_no_quiere_iniciar_la_sesion_no_sigue(self):
        codigo, salida, logins, _ = self.sin_sesion(False)
        self.assertEqual((codigo, logins), (1, []))
        self.assertNotIn("3/7", salida)

    def test_si_el_login_de_docker_no_se_acaba_no_sigue(self):
        codigo, salida, logins, _ = self.sin_sesion(code=1, entra=False)
        self.assertEqual((codigo, len(logins)), (1, 1))
        self.assertIn("código 1", salida)
        self.assertIn("✗ sbx sigue sin la sesión de Docker", salida)
        self.assertNotIn("3/7", salida)

    def test_el_login_de_docker_es_sbx_login(self):
        with unittest.mock.patch.object(sbx, "run_interactive", return_value=0) as lanzado:
            self.assertEqual(setup.login_docker(), 0)
        lanzado.assert_called_once_with(["login"])


class GithubTest(SetupBase):
    def test_sin_secreto_github(self):
        _, salida = self.lanzar()
        self.assertIn("✓ sbx no tiene el secreto «github»", salida)

    def test_con_secreto_github_avisa_que_run_no_funcionara_y_como_quitarlo(self):
        self.sbx.set_secrets(["anthropic", "github"])
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("✗ sbx tiene un secreto global «github»", salida)
        self.assertIn("«run» no funcionará", salida)
        self.assertIn(GITHUB, salida)

    def test_con_github_sigue_con_los_demas_pasos(self):
        self.sbx.set_secrets(["anthropic", "github"])
        _, salida = self.lanzar()
        self.assertIn("7/7", salida)
        self.assertTrue(template.exists())

    def test_no_lo_quita_el_mismo(self):
        self.sbx.set_secrets(["anthropic", "github"])
        self.lanzar(interactive=True)
        self.assertEqual(self.llamadas("secret rm"), [])

    def test_si_no_se_pueden_leer_los_secretos(self):
        self.sbx.respond("secret ls", code=1, stderr="error: boom")
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("✗ No se han podido leer los secretos de sbx", salida)
        self.assertIn("No se puede comprobar: no se leen los secretos de sbx.", salida)
        self.assertEqual(salida.count("✗"), 1)  # los pasos 4 y 5 no suman otro fallo


class LoginTest(SetupBase):
    def setUp(self):
        super().setUp()
        self.sbx.add_template(template.REPOSITORY, template.TAG)
        self.sbx.set_secrets([])
        self.sbx.configure(run={"adds_secret": "anthropic"})

    def test_con_el_secreto_no_lanza_el_login(self):
        self.sbx.set_secrets(["anthropic"])
        ask = Preguntas()
        _, salida = self.lanzar(interactive=True, ask=ask)
        self.assertIn("✓ Claude ya tiene su login y funciona", salida)
        self.assertEqual(self.llamadas("run"), [])
        self.assertEqual([p for p, _ in ask.hechas if "login" in p], [])

    def test_sin_terminal_no_lo_lanza_y_dice_que_hacer(self):
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("✗ Falta el login de Claude", salida)
        self.assertIn("en una terminal", salida)
        self.assertIn("sbx secret set anthropic", salida)
        self.assertEqual(self.llamadas("run"), [])

    def test_con_terminal_lanza_sbx_run_claude_sobre_una_carpeta_vacia(self):
        codigo, salida = self.lanzar(interactive=True)
        self.assertEqual(codigo, 0, salida)
        llamadas = self.llamadas("run")
        self.assertEqual(len(llamadas), 1)
        llamada = llamadas[0]
        self.assertEqual(llamada.rest, ["claude", "--name", "agent-sandbox-login", "--rm"])
        self.assertFalse(llamada.no_input)  # es interactivo: sin --no-input
        self.assertTrue(os.path.basename(llamada.cwd).startswith("agent-sandbox-login-"))
        self.assertFalse(os.path.exists(llamada.cwd))  # la carpeta temporal se ha borrado
        self.assertIn("✓ Login hecho: sbx ya tiene el secreto «anthropic» y funciona.", salida)

    def test_explica_que_va_a_hacer_antes_de_lanzarlo(self):
        ask = Preguntas()
        _, salida = self.lanzar(interactive=True, ask=ask)
        self.assertIn("/login", salida)
        self.assertEqual(ask.hechas[0], ("¿Abrir Claude ahora para hacer el login?", True))

    def test_la_carpeta_esta_vacia_y_no_es_el_proyecto(self):
        vista = []

        def login(carpeta):
            vista.append((carpeta, os.listdir(carpeta)))
            self.sbx.configure(secrets=["anthropic"])
            return 0

        codigo, _ = self.lanzar(interactive=True, login=login)
        self.assertEqual(codigo, 0)
        self.assertEqual(vista[0][1], [])
        self.assertFalse(os.path.exists(vista[0][0]))

    def test_si_dice_que_no_no_lo_lanza(self):
        codigo, salida = self.lanzar(interactive=True, ask=Preguntas(False))
        self.assertEqual(codigo, 1)
        self.assertIn("✗ Sin el login de Claude", salida)
        self.assertEqual(self.llamadas("run"), [])

    def test_vuelve_a_comprobar_y_si_sigue_sin_secreto_falla(self):
        self.sbx.configure(run={})  # sbx run acaba bien pero no se hizo el login
        codigo, salida = self.lanzar(interactive=True)
        self.assertEqual(codigo, 1)
        self.assertIn("✗ Sigue sin estar el secreto «anthropic»", salida)
        self.assertEqual(len(self.llamadas("secret ls")), 2)

    def test_si_sbx_run_falla_pero_el_secreto_esta_vale(self):
        self.sbx.configure(run={"adds_secret": "anthropic", "code": 130})
        codigo, salida = self.lanzar(interactive=True)
        self.assertEqual(codigo, 0, salida)
        self.assertIn("! sbx ha acabado con el código 130.", salida)

    def test_si_no_se_puede_lanzar_sbx_run(self):
        def login(carpeta):
            raise sbx.SbxError("No se puede lanzar sbx: boom")

        codigo, salida = self.lanzar(interactive=True, login=login)
        self.assertEqual(codigo, 1)
        self.assertIn("! No se ha podido lanzar el login: No se puede lanzar sbx: boom", salida)
        self.assertIn("✗ Sigue sin estar el secreto", salida)

    def test_borra_el_sandbox_del_login_si_sbx_lo_deja(self):
        self.sbx.configure(run={"adds_secret": "anthropic", "leaves_sandbox": True})
        codigo, _ = self.lanzar(interactive=True)
        self.assertEqual(codigo, 0)
        self.assertEqual(self.sbx.sandbox_names(), [])
        self.assertEqual(self.llamadas("rm")[0].rest, ["--force", "agent-sandbox-login"])

    def test_si_sbx_borra_el_sandbox_el_rm_es_inocuo(self):
        codigo, salida = self.lanzar(interactive=True)
        self.assertEqual(codigo, 0, salida)
        self.assertNotIn("No se ha podido borrar", salida)

    def test_si_no_se_puede_borrar_el_sandbox_avisa(self):
        self.sbx.configure(run={"adds_secret": "anthropic", "leaves_sandbox": True})
        self.sbx.respond("rm", code=1, stderr="error: boom")
        codigo, salida = self.lanzar(interactive=True)
        self.assertIn("! No se ha podido borrar el sandbox agent-sandbox-login", salida)
        self.assertEqual(codigo, 0)

    def test_pregunta_hola_en_un_sandbox_que_borra(self):
        self.sbx.set_secrets(["anthropic"])
        self.lanzar()
        creado, borrado = self.del_hola("create"), self.del_hola("rm")
        self.assertEqual((len(creado), len(borrado)), (1, 1))
        self.assertIn(template.REF, creado[0].rest)
        carpeta = creado[0].rest[-1]
        self.assertTrue(os.path.basename(carpeta).startswith("agent-sandbox-login-"))
        self.assertFalse(os.path.exists(carpeta))
        self.assertEqual(self.sbx.sandbox_names(), [])
        hola = self.del_hola("exec")[0].exec
        self.assertEqual(hola["argv"], setup.PROBE_ARGV)
        self.assertTrue(hola["interactive"])  # con la entrada vacía, para que Claude no la espere

    def test_sin_el_secreto_no_pregunta_hola(self):
        self.lanzar()
        self.assertEqual(self.del_hola("create"), [])

    def test_caducado_sin_terminal_falla_y_dice_que_hacer(self):
        self.sbx.set_secrets(["anthropic"])
        self.caducado()
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("✗ El login de Claude ha caducado o no vale: " + CADUCADO, salida)
        self.assertIn("en una terminal", salida)
        self.assertEqual(self.sbx.sandbox_names(), [])

    def test_caducado_con_terminal_se_renueva_y_se_vuelve_a_comprobar(self):
        self.sbx.set_secrets(["anthropic"])
        self.caducado()

        def login(carpeta):
            self.contesta()
            return 0

        codigo, salida = self.lanzar(interactive=True, login=login)
        self.assertEqual(codigo, 0, salida)
        self.assertIn("· El login de Claude ha caducado", salida)
        self.assertIn("✓ Login hecho", salida)
        self.assertEqual(len(self.del_hola("create")), 2)

    def test_caducado_que_sigue_caducado_tras_el_login_falla(self):
        self.sbx.set_secrets(["anthropic"])
        self.caducado()
        codigo, salida = self.lanzar(interactive=True)
        self.assertEqual(codigo, 1)
        self.assertIn("✗ Claude sigue rechazando el login", salida)

    def test_si_no_se_puede_saber_avisa_y_no_falla(self):
        def sin_vm():
            self.sbx.respond("create", code=1, stderr="error: boom")

        casos = (
            (lambda: self.contesta(124), "no ha contestado"),
            (lambda: self.contesta(1, is_error=True, api_error_status=529, result="Overloaded"), "Overloaded"),
            (lambda: self.sbx.exec_script("claude -p hola", stdout="no es JSON"), "no se entiende"),
            (sin_vm, "boom"),
        )
        self.sbx.set_secrets(["anthropic"])
        for prepara, texto in casos:
            with self.subTest(texto=texto):
                self.sbx.clear_exec()
                prepara()
                codigo, salida = self.lanzar()
                self.assertEqual(codigo, 0, salida)
                self.assertIn("! Claude ya tiene su login", salida)
                self.assertIn(texto, salida)
                self.assertEqual(self.sbx.sandbox_names(), [])

    def test_sin_plantilla_no_se_comprueba(self):
        state = self.sbx.state()
        state["templates"] = []
        self.sbx._save_state(state)
        self.sbx.set_secrets(["anthropic"])
        _, salida = self.lanzar()
        self.assertIn("no se ha podido comprobar si ha caducado: falta la plantilla", salida)
        self.assertEqual(self.del_hola("create"), [])

    def test_sin_credenciales_en_la_vm_es_rechazado(self):
        respuesta = json.dumps({"is_error": True, "api_error_status": None, "result": "Not logged in · Please run /login"})
        self.assertEqual(setup.read_probe(1, respuesta)[0], setup.LOGIN_REJECTED)

    def test_run_interactive_restaura_el_ctrl_c(self):
        antes = signal.getsignal(signal.SIGINT)
        self.sbx.configure(run={"adds_secret": "anthropic"})
        self.assertEqual(sbx.run_interactive(["run", "claude", "--name", "x", "--rm"], cwd=self.root), 0)
        self.assertEqual(signal.getsignal(signal.SIGINT), antes)  # se restaura

    def test_un_login_que_no_se_encuentra_sbx_run(self):
        with unittest.mock.patch.dict(os.environ, {"PATH": os.path.join(self.root, "vacio")}):
            with self.assertRaises(sbx.SbxError):
                sbx.run_interactive(["run", "claude"], cwd=self.root)


class OpenCodeTest(SetupBase):
    def test_enseña_los_proveedores_con_secreto_sin_github(self):
        self.sbx.set_secrets(["anthropic", "openai", "github"])
        _, salida = self.lanzar()
        paso = salida.split("5/7")[1].split("6/7")[0]
        self.assertIn("Proveedores con secreto en sbx: anthropic, openai.", paso)
        self.assertNotIn("github", paso.replace("Proveedores que admite", ""))

    def test_dice_como_añadir_uno_y_la_lista_de_servicios_de_sbx(self):
        _, salida = self.lanzar()
        paso = salida.split("5/7")[1].split("6/7")[0]
        self.assertIn("sbx secret set <proveedor>", paso)
        self.assertIn("anthropic, copilot, cursor, devin, droid, google, groq, mistral, nebius, openai, openrouter, xai", paso)

    def test_la_lista_sale_de_la_ayuda_de_sbx(self):
        self.sbx.configure(secret_set_help="Available services: uno, dos\n")
        _, salida = self.lanzar()
        self.assertIn("Proveedores que admite sbx: uno, dos.", salida)

    def test_si_no_se_entiende_la_ayuda_usa_la_lista_conocida(self):
        self.sbx.configure(secret_set_help="algo distinto\n")
        self.assertEqual(sbx.secret_services(), list(sbx.KNOWN_SERVICES))
        self.sbx.respond("secret set", code=1, stderr="boom")
        self.assertEqual(sbx.secret_services(), list(sbx.KNOWN_SERVICES))

    def test_dice_que_los_modelos_opencode_gratis_no_necesitan_nada(self):
        _, salida = self.lanzar()
        self.assertIn("✓ Los modelos gratis de OpenCode (opencode/*) no necesitan nada.", salida)

    def test_sin_ningun_proveedor_no_es_un_fallo(self):
        self.sbx.set_secrets(["anthropic"])
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 0)
        self.assertIn("Proveedores con secreto en sbx: anthropic.", salida)
        self.sbx.set_secrets(["github"])
        _, salida = self.lanzar()
        self.assertIn("sbx no tiene ningún secreto de proveedor.", salida)

    def test_no_toca_los_secretos(self):
        self.lanzar(interactive=True)
        self.assertEqual(self.llamadas("secret rm"), [])
        self.assertEqual([c for c in self.llamadas("secret set") if "--help" not in c.rest], [])


class RestosTest(SetupBase):
    def test_sin_restos(self):
        _, salida = self.lanzar()
        self.assertIn("✓ No hay sandboxes de agent-sandbox sin ejecución.", salida)

    def test_sin_terminal_los_lista_y_no_los_borra(self):
        self.sbx.add_sandbox("agent-sandbox-b-000002")
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 0)  # no impiden usar `run`
        self.assertIn("Hay 2 sandboxes de agent-sandbox que no son de ninguna ejecución en marcha", salida)
        self.assertLess(salida.index("agent-sandbox-a-000001"), salida.index("agent-sandbox-b-000002"))
        self.assertIn("Sin terminal no los borro", salida)
        self.assertEqual(self.llamadas("rm"), [])
        self.assertEqual(sorted(self.sbx.sandbox_names()), ["agent-sandbox-a-000001", "agent-sandbox-b-000002"])

    def test_uno_solo_en_singular(self):
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        _, salida = self.lanzar()
        self.assertIn("Hay 1 sandbox de agent-sandbox que no es de ninguna ejecución", salida)

    def test_con_terminal_pregunta_y_los_borra(self):
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        self.sbx.add_sandbox("agent-sandbox-b-000002")
        self.sbx.add_rule("agent-sandbox-a-000001", "allow", "**")
        ask = Preguntas(True)
        codigo, salida = self.lanzar(interactive=True, ask=ask)
        self.assertEqual(codigo, 0, salida)
        self.assertIn(("¿Borrarlos?", True), ask.hechas)
        self.assertEqual(self.sbx.sandbox_names(), [])
        self.assertEqual(self.sbx.rules(), [])  # y sus reglas de red
        self.assertIn("✓ Borrado agent-sandbox-a-000001.", salida)
        self.assertIn("✓ Borrado agent-sandbox-b-000002.", salida)

    def test_con_terminal_y_no_se_quedan(self):
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        codigo, salida = self.lanzar(interactive=True, ask=Preguntas(False))
        self.assertEqual(codigo, 0)
        self.assertEqual(self.sbx.sandbox_names(), ["agent-sandbox-a-000001"])
        self.assertEqual(self.llamadas("rm"), [])
        self.assertIn("Se quedan donde están.", salida)

    def test_no_borra_las_vms_de_ejecuciones_en_marcha(self):
        self.ejecucion()  # viva, con su entrada y su VM
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        self.lanzar(interactive=True, ask=Preguntas(True))
        nombres = self.sbx.sandbox_names()
        self.assertEqual(len(nombres), 1)
        self.assertNotEqual(nombres[0], "agent-sandbox-a-000001")

    def test_solo_borra_los_que_siguen_siendo_restos_tras_la_pregunta(self):
        """Mientras se contesta, una ejecución puede apuntar su VM: no se borra."""
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        ctx, entry = self.ejecucion(sandbox=None)

        def ask(pregunta, default):
            if "Borrarlos" in pregunta:  # el `run` apunta su VM (nombre y entrada) mientras se contesta
                from agent_sandbox import registry
                registry.Claim(entry).set_sandbox("agent-sandbox-a-000001")
            return True

        self.lanzar(interactive=True, ask=ask)
        self.assertEqual(self.sbx.sandbox_names(), ["agent-sandbox-a-000001"])
        self.assertEqual(self.llamadas("rm"), [])

    def test_nunca_toca_sandboxes_que_no_son_suyos(self):
        for nombre in ("claude-educaflow", "otro-sandbox-1", "agent-sandbox", "agent-sandboxx-1"):
            self.sbx.add_sandbox(nombre)
        self.lanzar(interactive=True, ask=Preguntas(True))
        self.assertEqual(len(self.sbx.sandbox_names()), 4)
        self.assertEqual(self.llamadas("rm"), [])

    def test_el_login_en_curso_de_otro_setup_no_es_un_resto(self):
        self.sbx.add_sandbox("agent-sandbox-login", status="running")
        _, salida = self.lanzar(interactive=True, ask=Preguntas(True))
        self.assertIn("✓ No hay sandboxes", salida)
        self.assertEqual(self.sbx.sandbox_names(), ["agent-sandbox-login"])

    def test_el_hola_en_curso_de_otro_setup_no_es_un_resto_y_parado_si(self):
        for estado, texto in (("running", "No hay sandboxes"), ("stopped", "Hay 1 sandbox")):
            with self.subTest(estado=estado):
                state = self.sbx.state()
                state["sandboxes"] = []
                self.sbx._save_state(state)
                self.sbx.add_sandbox(setup.PROBE_PREFIX + "abc123", status=estado)
                self.assertIn(texto, self.lanzar()[1])

    def test_un_login_parado_si_es_un_resto(self):
        self.sbx.add_sandbox("agent-sandbox-login", status="stopped")
        self.lanzar(interactive=True, ask=Preguntas(True))
        self.assertEqual(self.sbx.sandbox_names(), [])

    def test_si_no_se_puede_borrar_falla(self):
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        self.sbx.respond("rm", code=1, stderr="error: boom")
        codigo, salida = self.lanzar(interactive=True, ask=Preguntas(True))
        self.assertEqual(codigo, 1)
        self.assertIn("✗ No se ha podido borrar agent-sandbox-a-000001", salida)

    def test_si_sbx_ls_falla(self):
        # `ls` responde bien al daemon (paso 2) y falla al buscar restos.
        self.sbx.respond_seq("ls", [{}, {"code": 1, "stderr": "error: boom"}])
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("✗ No se han podido comprobar los restos", salida)

    def test_una_huerfana_del_registro_se_limpia_y_su_vm_no_es_un_resto(self):
        self.ejecucion(watcher=dict(self.proceso_vivo(), pid=self.pid_muerto()))
        codigo, salida = self.lanzar(interactive=True, ask=Preguntas(True))
        self.assertEqual(codigo, 0, salida)
        self.assertEqual(self.sbx.sandbox_names(), [])  # la limpieza de huérfanas borró su VM
        self.assertNotIn("Hay 1 sandbox", salida)

    def test_una_huerfana_que_no_se_pudo_borrar_se_avisa(self):
        self.ejecucion(watcher=dict(self.proceso_vivo(), pid=self.pid_muerto()))
        self.sbx.respond("rm", code=1, stderr="error: boom")
        _, salida = self.lanzar()
        self.assertIn("! 1 ejecución huérfana sigue en el registro", salida)


class PlantillaTest(SetupBase):
    def setUp(self):
        super().setUp()
        self.sbx.add_template(template.REPOSITORY, template.TAG, size=3698912727, created_at="2026-12-10T09:00:00Z")

    def test_si_ya_esta_sin_terminal_no_la_reconstruye(self):
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 0, salida)
        self.assertEqual(self.sbx.docker_calls("build"), [])
        self.assertIn("✓ Ya está en sbx (pesa 3,4 GB en sbx, creada el 2026-12-10)", salida)
        self.assertIn("en una terminal", salida)

    def test_con_terminal_pregunta_si_la_reconstruye_y_por_defecto_no(self):
        ask = Preguntas()
        codigo, salida = self.lanzar(interactive=True, ask=ask)
        self.assertEqual(codigo, 0, salida)
        preguntas = [(p, d) for p, d in ask.hechas if "Reconstruirla" in p]
        self.assertEqual(len(preguntas), 1)
        self.assertFalse(preguntas[0][1])
        self.assertEqual(self.sbx.docker_calls("build"), [])

    def test_con_terminal_y_si_la_reconstruye(self):
        codigo, salida = self.lanzar(interactive=True, ask=Preguntas(True))
        self.assertEqual(codigo, 0, salida)
        self.assertEqual(len(self.sbx.docker_calls("build")), 1)
        self.assertIn("lista en sbx", salida)

    def test_si_falta_la_construye_sin_preguntar(self):
        self.sbx.configure()
        state = self.sbx.state()
        state["templates"] = [t for t in state["templates"] if t["repository"] != template.REPOSITORY]
        self.sbx._save_state(state)
        ask = Preguntas()
        codigo, _ = self.lanzar(interactive=True, ask=ask)
        self.assertEqual(codigo, 0)
        self.assertEqual(len(self.sbx.docker_calls("build")), 1)
        self.assertEqual([p for p, _ in ask.hechas if "Reconstruirla" in p], [])

    def test_si_falla_la_construccion_sale_con_1(self):
        self.sbx.docker_respond("build", code=1, stderr="ERROR: boom")
        codigo, salida = self.lanzar(interactive=True, ask=Preguntas(True))
        self.assertEqual(codigo, 1)
        self.assertIn("✗ No se ha podido construir la plantilla", salida)

    def test_si_falla_sbx_al_cargar_sale_con_1(self):
        self.sbx.respond("template load", code=1, stderr="error: boom")
        codigo, salida = self.lanzar(interactive=True, ask=Preguntas(True))
        self.assertEqual(codigo, 1)
        self.assertIn("No se ha podido construir la plantilla", salida)

    def test_si_sbx_template_ls_falla(self):
        self.sbx.respond("template ls", code=1, stderr="error: boom")
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("✗ No se ha podido mirar las plantillas de sbx", salida)


class CodigoDeSalidaTest(SetupBase):
    def test_con_todo_listo_0(self):
        self.sbx.add_template(template.REPOSITORY, template.TAG)
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 0)
        self.assertNotIn("✗", salida)

    def test_con_algo_que_falta_1_y_dice_cuantas_cosas(self):
        self.sbx.add_template(template.REPOSITORY, template.TAG)
        self.sbx.set_secrets(["github"])  # y falta el login
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertEqual(salida.count("✗"), 2)
        self.assertIn("Faltan 2 cosas:", salida)

    def test_una_sola_cosa(self):
        self.sbx.add_template(template.REPOSITORY, template.TAG)
        self.sbx.set_secrets([])
        _, salida = self.lanzar()
        self.assertIn("Falta 1 cosa:", salida)

    def test_los_avisos_no_cuentan(self):
        self.sbx.add_template(template.REPOSITORY, template.TAG)
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        codigo, salida = self.lanzar()
        self.assertEqual(codigo, 0)
        self.assertIn("!", salida)


class CheckTest(SetupBase):
    """`setup --check`: las mismas comprobaciones sin cambiar nada; los ✗, a stderr, en una línea cada uno."""

    def setUp(self):
        super().setUp()
        self.sbx.add_template(template.REPOSITORY, template.TAG)

    def comprobar(self, *, interactive=False):
        salida, errores, ask = [], [], Preguntas()

        def login(carpeta):
            self.fail("--check no hace el login")

        codigo = setup.run_setup(
            argparse.Namespace(check=True), out=salida.append, err=errores.append, ask=ask, interactive=interactive,
            login=login,
        )
        self.assertEqual(ask.hechas, [])
        self.no_ha_cambiado_nada()
        return codigo, "\n".join(salida), errores

    def no_ha_cambiado_nada(self):
        for orden in ("run", "secret set", "secret rm", "rm", "stop", "create", "policy rm", "template load",
                      "daemon restart", "daemon start"):
            self.assertEqual(self.llamadas(orden), [], orden)
        for orden in ("build", "image save", "image rm"):
            self.assertEqual(self.sbx.docker_calls(orden), [], orden)
        self.assertFalse(os.path.exists(self.cache))

    def falta(self, *textos, **kw):
        """Sale con 1 y escribe en stderr una línea (solo una) que dice `textos`."""
        codigo, salida, errores = self.comprobar(**kw)
        self.assertEqual(codigo, 1, salida)
        self.assertEqual(len(errores), 1, errores)
        self.assertNotIn("\n", errores[0])
        self.assertTrue(errores[0].startswith("✗ "), errores[0])
        for texto in textos:
            self.assertIn(texto, errores[0])
        self.assertNotIn("✗", salida)
        return salida

    def test_todo_bien(self):
        codigo, salida, errores = self.comprobar()
        self.assertEqual((codigo, errores), (0, []), salida)
        self.assertIn("✓ Ya está en sbx", salida)
        self.assertNotIn("✗", salida)
        self.assertIn("Todo listo", salida)

    def test_con_terminal_tampoco_pregunta_ni_reconstruye(self):
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        codigo, salida, errores = self.comprobar(interactive=True)
        self.assertEqual((codigo, errores), (0, []), salida)
        self.assertNotIn("Reconstru", salida)

    def test_falta_la_plataforma(self):
        with unittest.mock.patch.object(setup.platform, "machine", lambda: "aarch64"):
            self.falta("Linux x86_64")

    def test_falta_kvm(self):
        os.remove(self.kvm)
        self.falta("No existe", "modprobe")

    def test_falta_docker(self):
        self.sbx.docker_respond("info", code=1, stderr="boom")
        self.falta("docker no está listo", "usermod -aG docker")

    def test_falta_sbx_o_git(self):
        for nombre, texto in (("check_sbx", "No se encuentra sbx"), ("check_git", "No se encuentra git")):
            with self.subTest(nombre=nombre):
                with unittest.mock.patch.object(setup, nombre, lambda: (False, texto)):
                    self.falta(texto)

    def test_el_daemon_no_responde(self):
        self.sbx.respond("ls", code=1, stderr="error: cannot connect\nto sandboxd")
        self.falta("El daemon de sbx no responde", "cannot connect to sandboxd", "sbx daemon start")

    def test_el_daemon_pide_reinicio_y_no_lo_reinicia(self):
        self.sbx.respond("ls", code=1, stderr=DaemonTest.REINICIO)
        self.falta("pide reiniciar su daemon", "sbx daemon restart")

    def test_falta_la_sesion_de_docker(self):
        self.sbx.respond("ls", code=1, stderr=DaemonTest.SIN_SESION)
        self.falta("Falta iniciar la sesión de Docker", "sbx login", interactive=True)

    def test_hay_secreto_github(self):
        self.sbx.set_secrets(["anthropic", "github"])
        self.falta("secreto global «github»", GITHUB)

    def test_falta_el_login_de_claude(self):
        self.sbx.set_secrets([])
        self.falta("Falta el login de Claude", "agent-sandbox.sh setup", interactive=True)

    def test_el_login_de_claude_ha_caducado(self):
        self.caducado()
        self.falta("El login de Claude ha caducado", "agent-sandbox.sh setup", interactive=True)
        self.assertEqual(self.sbx.sandbox_names(), [])

    def test_no_se_leen_los_secretos(self):
        self.sbx.respond("secret ls", code=1, stderr="error: boom")
        self.falta("No se han podido leer los secretos de sbx", "agent-sandbox.sh setup")

    def test_falta_la_plantilla_y_no_la_construye(self):
        state = self.sbx.state()
        state["templates"] = []
        self.sbx._save_state(state)
        self.falta("Falta la plantilla agent-sandbox:latest", "agent-sandbox.sh setup", interactive=True)

    def test_no_se_leen_las_plantillas(self):
        self.sbx.respond("template ls", code=1, stderr="error: boom")
        self.falta("No se ha podido mirar las plantillas de sbx", "agent-sandbox.sh setup")

    def test_sbx_ls_falla_al_mirar_los_restos(self):
        self.sbx.respond_seq("ls", [{}, {"code": 1, "stderr": "error: boom"}])
        self.falta("No se han podido comprobar los restos", "agent-sandbox.sh setup")

    def test_cada_cosa_que_falta_en_su_linea(self):
        self.sbx.set_secrets(["github"])
        state = self.sbx.state()
        state["templates"] = []
        self.sbx._save_state(state)
        codigo, salida, errores = self.comprobar()
        self.assertEqual(codigo, 1)
        self.assertEqual(len(errores), 3, errores)
        self.assertIn("Faltan 3 cosas", salida)

    def test_los_restos_solo_se_avisan(self):
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        codigo, salida, errores = self.comprobar()
        self.assertEqual((codigo, errores), (0, []), salida)
        self.assertIn("! Hay 1 sandbox", salida)
        self.assertIn("agent-sandbox-a-000001", salida)
        self.assertEqual(self.sbx.sandbox_names(), ["agent-sandbox-a-000001"])

    def test_no_cierra_las_huerfanas_ni_toca_el_registro(self):
        ctx, entry = self.ejecucion(watcher=dict(self.proceso_vivo(), pid=self.pid_muerto()))
        rota = os.path.join(registry.runs_dir(), "rota.json")
        with open(rota, "w", encoding="utf-8") as f:
            f.write("{")
        codigo, salida, errores = self.comprobar()
        self.assertEqual((codigo, errores), (0, []), salida)
        self.assertIn("! Hay 1 ejecución huérfana", salida)
        self.assertTrue(os.path.exists(entry.path))
        self.assertTrue(os.path.exists(rota))
        self.assertFalse(os.path.exists(ctx.path(output.RESULT)))
        self.assertEqual(len(self.sbx.sandbox_names()), 1)

    def test_los_proveedores_de_opencode_solo_se_avisan(self):
        self.sbx.set_secrets(["anthropic", "openai"])
        codigo, salida, _ = self.comprobar()
        self.assertEqual(codigo, 0)
        self.assertIn("Proveedores con secreto en sbx: anthropic, openai.", salida)

    def test_por_la_cli_los_fallos_salen_por_stderr(self):
        self.sbx.set_secrets([])
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            codigo = cli.main(["setup", "--check"])
        self.assertEqual(codigo, 1)
        self.assertEqual(len(err.getvalue().splitlines()), 1, err.getvalue())
        self.assertIn("Falta el login de Claude", err.getvalue())
        self.assertNotIn("✗", out.getvalue())
        self.no_ha_cambiado_nada()

    def test_la_ayuda_dice_la_opcion(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), self.assertRaises(SystemExit):
            cli.main(["setup", "--help"])
        self.assertIn("--check", out.getvalue())


class PreguntasTest(unittest.TestCase):
    def preguntar(self, respuesta, default):
        with unittest.mock.patch("builtins.input", return_value=respuesta), contextlib.redirect_stdout(io.StringIO()):
            return setup.ask_yes_no("¿Sí?", default)

    def test_respuestas(self):
        for respuesta, esperado in (("s", True), ("S", True), ("sí", True), ("si", True), ("y", True),
                                    ("n", False), ("No", False), ("NO", False)):
            with self.subTest(respuesta=respuesta):
                self.assertIs(self.preguntar(respuesta, not esperado), esperado)

    def test_intro_es_el_valor_por_defecto(self):
        self.assertTrue(self.preguntar("", True))
        self.assertFalse(self.preguntar("  ", False))

    def test_sin_entrada_es_el_valor_por_defecto(self):
        with unittest.mock.patch("builtins.input", side_effect=EOFError):
            self.assertFalse(setup.ask_yes_no("¿Sí?", False))
            self.assertTrue(setup.ask_yes_no("¿Sí?", True))

    def test_si_no_lo_entiende_vuelve_a_preguntar(self):
        out = io.StringIO()
        with unittest.mock.patch("builtins.input", side_effect=["quizá", "s"]), contextlib.redirect_stdout(out):
            self.assertTrue(setup.ask_yes_no("¿Sí?", False))
        self.assertIn("Contesta s o n.", out.getvalue())

    def test_el_sufijo_marca_el_valor_por_defecto(self):
        preguntas = []
        with unittest.mock.patch("builtins.input", side_effect=lambda p: preguntas.append(p) or ""):
            setup.ask_yes_no("¿A?", True)
            setup.ask_yes_no("¿B?", False)
        self.assertEqual(preguntas, ["¿A? [S/n] ", "¿B? [s/N] "])


if __name__ == "__main__":
    unittest.main()
