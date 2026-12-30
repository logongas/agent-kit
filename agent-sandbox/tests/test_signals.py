"""Ctrl+C, SIGTERM y SIGHUP (execution.py): señales reales a un `run` lanzado en un subproceso, con el sbx falso.

El primer SIGINT o SIGTERM equivale a `stop`: se deja de leer al agente, se recoge el gasto, se
escribe `result.json` con `stopped` (4) y se borra la VM. Un segundo SIGINT durante la recogida salta
la recogida y borra la VM sin esperar. También se prueban las señales que llegan antes de lanzar el
agente (creando la VM) y durante el borrado. SIGHUP (se cierra la ventana) equivale al primer Ctrl+C, nunca al segundo;
se prueba también cerrando un pty de verdad.
"""

import base64
import contextlib
import fcntl
import io
import os
import pty
import shutil
import signal
import subprocess
import sys
import tempfile
import termios
import threading
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx

from agent_sandbox import cli, execution, output, prepare, sbx, vm as vm_mod

PLANTILLA = "docker.io/library/agent-sandbox"
CLAUDE = "claude -p"
TAR = "tar -C /home/agent/.claude/projects"
CONVERSACION = {"-proyecto/1e7d7157.jsonl": '{"type":"user"}\n'}
# Un agente que da una línea de progreso y se queda esperando (hasta que lo matan).
AGENTE_A_MEDIAS = [{"say": "hola"}, {"sleep": 120, "say": "nunca llega"}]
ESPERA_S = 40


def con_sighup():
    """Para `preexec_fn`: si los tests se lanzan con `nohup`, el hijo heredaría SIGHUP ignorado."""
    signal.signal(signal.SIGHUP, signal.SIG_DFL)


class SubprocesoBase(unittest.TestCase):
    """Lanza `python -m agent_sandbox run` con el sbx falso en el PATH y le manda señales."""

    def setUp(self):
        self.fake = fakesbx.FakeSbx(self)
        self.fake.add_template(PLANTILLA)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.proyecto = os.path.join(self.root, "proyecto")
        os.makedirs(self.proyecto)
        self.out = os.path.join(self.root, "res")
        home = os.path.join(self.root, "home")
        os.makedirs(home)
        self.temporales = os.path.join(self.root, "tmp")  # lo que deje la ejecución en la carpeta de temporales
        os.makedirs(self.temporales)
        patch = unittest.mock.patch.dict(os.environ, {"HOME": home, "TMPDIR": self.temporales})
        patch.start()
        self.addCleanup(patch.stop)
        self.proc = None
        self.addCleanup(self._matar)

    def _matar(self):
        if self.proc is not None and self.proc.poll() is None:
            self.proc.kill()
            self.proc.wait()
        for f in getattr(self, "_logs", ()):
            f.close()

    def lanzar(self, *extra):
        env = dict(os.environ)
        env["PYTHONPATH"] = _path.LIB
        self._logs = [open(os.path.join(self.root, n), "w+", encoding="utf-8") for n in ("stdout", "stderr")]
        self.proc = subprocess.Popen(
            [sys.executable, "-m", "agent_sandbox", "run", "--output", self.out, "--prompt", "haz algo",
             "--project", self.proyecto, *extra],
            env=env, stdin=subprocess.DEVNULL, stdout=self._logs[0], stderr=self._logs[1],
            preexec_fn=con_sighup,
        )
        return self.proc

    def esperar(self, condicion, descripcion, limite=ESPERA_S):
        fin = time.monotonic() + limite
        while time.monotonic() < fin:
            if condicion():
                return
            if self.proc.poll() is not None:
                break
            time.sleep(0.05)
        self.fail("no pasó «%s»; stdout=%r stderr=%r" % (descripcion, self.salida(0), self.salida(1)))

    def salida(self, i):
        self._logs[i].flush()
        with open(self._logs[i].name, encoding="utf-8") as f:
            return f.read()

    def terminar(self, limite=ESPERA_S):
        try:
            codigo = self.proc.wait(timeout=limite)
        except subprocess.TimeoutExpired:
            self.fail("no acabó; stdout=%r stderr=%r" % (self.salida(0), self.salida(1)))
        self.stdout, self.stderr = self.salida(0), self.salida(1)
        return codigo

    def res(self, *partes):
        return os.path.join(self.out, *partes)

    def resultado(self):
        return output.read_json(self.res("result.json"))

    def agente_a_medias(self):
        """El agente falso ya ha dado su primera línea de progreso."""
        try:
            with open(self.res("progress.log"), encoding="utf-8") as f:
                return "hola" in f.read()
        except OSError:
            return False

    def llamo(self, command):
        return lambda: bool(self.fake.calls(command))

    def llamada_exec(self, texto):
        return lambda: any(texto in " ".join(c.exec["argv"]) for c in self.fake.calls("exec") if c.exec)

    def ordenes(self):
        """Las órdenes de sbx en orden: `exec` se desglosa en `agente`, `tar` u `otra`."""
        ordenes = []
        for c in self.fake.calls():
            if c.command == "exec":
                argv = c.exec["argv"]
                ordenes.append("tar" if argv[0] == "tar" else "agente" if "claude" in argv else "otra")
            else:
                ordenes.append(c.command)
        return ordenes

    def sin_vm(self):
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual([r for r in self.fake.rules() if r["applies_to"].startswith("sandbox:")], [])
        self.assertEqual(os.listdir(self.temporales), [])  # la conversación recogida se borra siempre

    def git_lento(self, subcomando, segundos=120):
        """Pone en el PATH un `git` que, al llamarlo con `subcomando`, deja una marca y se queda dormido
        (`self.marca`); lo demás va al git de verdad. Para mandar la señal mientras se lee la rama y el commit."""
        carpeta = os.path.join(self.root, "bin-git")
        os.makedirs(carpeta, exist_ok=True)
        self.marca = os.path.join(self.root, "git-marca-%s" % subcomando)
        script = os.path.join(carpeta, "git")
        with open(script, "w", encoding="utf-8") as f:
            f.write('#!/bin/sh\ncase " $* " in *" %s "*) touch "%s"; exec sleep %d;; esac\nexec "%s" "$@"\n' % (
                subcomando, self.marca, segundos, shutil.which("git"),
            ))
        os.chmod(script, 0o755)
        patch = unittest.mock.patch.dict(os.environ, {"PATH": carpeta + os.pathsep + os.environ["PATH"]})
        patch.start()
        self.addCleanup(patch.stop)

    def con_marca(self):
        return lambda: os.path.exists(self.marca)


class AgenteATest(SubprocesoBase):
    """La señal llega con el agente a medias."""

    def setUp(self):
        super().setUp()
        self.fake.projects_tar(CONVERSACION)
        self.fake.claude(match=CLAUDE, steps=AGENTE_A_MEDIAS, session_id="1e7d7157")

    def comprobar_parado(self, senal):
        codigo = self.terminar()
        self.assertEqual(codigo, 4, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), ("stopped", 4))
        self.assertEqual(r["error"], "Parado (%s)." % senal)
        self.assertIsNone(r["agent_exit_code"])
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "stopped")
        self.assertEqual(r["session_id"], "1e7d7157")  # del evento `init`: no llegó a haber `result`
        with open(self.res("progress.log"), encoding="utf-8") as f:
            self.assertIn("hola", f.read())
        ordenes = self.ordenes()
        self.assertNotIn("tar", ordenes)  # sin `--terminal` no hay nada que recoger
        self.assertLess(ordenes.index("agente"), ordenes.index("rm"))
        self.assertEqual(ordenes.count("rm"), 1)
        self.assertIn("Estado: stopped", self.stdout)
        self.sin_vm()

    def test_sigint_equivale_a_stop(self):
        self.lanzar()
        self.esperar(self.agente_a_medias, "el agente da su primera línea")
        self.proc.send_signal(signal.SIGINT)
        self.comprobar_parado("SIGINT")

    def test_sigterm_equivale_a_stop(self):
        self.lanzar()
        self.esperar(self.agente_a_medias, "el agente da su primera línea")
        self.proc.send_signal(signal.SIGTERM)
        self.comprobar_parado("SIGTERM")

    def test_sighup_equivale_a_stop_aunque_llegue_mas_de_una_vez(self):
        self.lanzar()
        self.esperar(self.agente_a_medias, "el agente da su primera línea")
        for _ in range(3):
            self.proc.send_signal(signal.SIGHUP)
            time.sleep(0.02)
        self.comprobar_parado("SIGHUP")
        self.assertIn("policy ls", self.ordenes())  # el borrado normal: no cuenta como segunda señal

    def test_con_nohup_sighup_no_para_nada(self):
        with unittest.mock.patch(__name__ + ".con_sighup", lambda: signal.signal(signal.SIGHUP, signal.SIG_IGN)):
            self.lanzar()
        self.esperar(self.agente_a_medias, "el agente da su primera línea")
        self.proc.send_signal(signal.SIGHUP)
        time.sleep(1)
        self.assertIsNone(self.proc.poll())
        self.assertFalse(os.path.exists(self.res("result.json")))
        self.proc.send_signal(signal.SIGTERM)
        self.comprobar_parado("SIGTERM")

    def test_la_señal_no_pasa_de_los_segundos(self):
        # Parar no espera al límite de nada: el agente dormía 120 s.
        self.lanzar()
        self.esperar(self.agente_a_medias, "el agente da su primera línea")
        t0 = time.monotonic()
        self.proc.send_signal(signal.SIGINT)
        self.terminar(limite=30)
        self.assertLess(time.monotonic() - t0, 30)

    def test_con_timeout_tambien_es_stopped(self):
        self.lanzar("--timeout", "600")
        self.esperar(self.agente_a_medias, "el agente da su primera línea")
        self.proc.send_signal(signal.SIGINT)
        self.assertEqual(self.terminar(), 4)
        self.assertEqual(self.resultado()["status"], "stopped")

    def test_dos_sigint_seguidos_con_el_agente_a_medias(self):
        # La segunda llega mientras el runner aún está parando: se borra sin esperar.
        self.lanzar()
        self.esperar(self.agente_a_medias, "el agente da su primera línea")
        self.proc.send_signal(signal.SIGINT)
        self.proc.send_signal(signal.SIGINT)
        self.assertEqual(self.terminar(), 4)
        r = self.resultado()
        self.assertEqual(r["status"], "stopped")
        self.assertNotIn("No se recogió la conversación", r["error"])  # no había nada que recoger
        self.sin_vm()


TERMINAL = "claude --dangerously-skip-permissions"


class TerminalBase(SubprocesoBase):
    """Un `run --terminal` con el TUI de Claude abierto (el `sbx exec -it` falso se queda esperando).

    El vigilante necesita una terminal de verdad (`--terminal` exige que stdin y stdout lo sean): va en un pty.
    """

    def setUp(self):
        super().setUp()
        self.fake.terminal_claude(sleep=120, writes={os.path.join(self.proyecto, "nuevo.txt"): "nuevo\n"})
        self.addCleanup(self._cerrar_pty)
        self.pty = None

    def _cerrar_pty(self):
        if self.pty is not None:
            os.close(self.pty)
            self.pty = None

    def lanzar(self, *extra):
        env = dict(os.environ)
        env["PYTHONPATH"] = _path.LIB
        self._logs = [open(os.path.join(self.root, n), "w+", encoding="utf-8") for n in ("stdout", "stderr")]
        maestro, esclavo = pty.openpty()
        self.pty = maestro
        try:
            self.proc = subprocess.Popen(
                [sys.executable, "-m", "agent_sandbox", "run", "--output", self.out, "--terminal",
                 "--project", self.proyecto, *extra],
                env=env, stdin=esclavo, stdout=esclavo, stderr=self._logs[1], preexec_fn=con_sighup,
            )
        finally:
            os.close(esclavo)
        return self.proc

    def salida(self, i):
        if i == 0:  # lo que salió por la terminal (el pty)
            trozos = []
            try:
                os.set_blocking(self.pty, False)
                while True:
                    trozo = os.read(self.pty, 65536)
                    if not trozo:
                        break
                    trozos.append(trozo)
            except (BlockingIOError, OSError):
                pass
            self._salida_pty = getattr(self, "_salida_pty", b"") + b"".join(trozos)
            return self._salida_pty.decode("utf-8", "replace")
        return super().salida(i)

    def tui_abierto(self):
        return bool(self.fake.terminal_call())


class TerminalTest(TerminalBase):
    """La señal llega con el TUI abierto."""

    def setUp(self):
        super().setUp()
        self.fake.projects_tar(CONVERSACION)

    def comprobar_parado(self, senal):
        codigo = self.terminar()
        self.assertEqual(codigo, 4, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), ("stopped", 4))
        self.assertEqual(r["error"], "Parado (%s)." % senal)
        self.assertIsNone(r["agent_exit_code"])
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "stopped")
        # Con la primera señal se recoge la conversación, como siempre.
        self.assertEqual(r["session_id"], "1e7d7157")
        self.assertFalse(os.path.exists(self.res("prompt.md")))
        with open(self.res("progress.log"), encoding="utf-8") as f:
            self.assertIn("Claude parado (%s)" % senal, f.read())
        ordenes = self.ordenes()
        self.assertLess(ordenes.index("agente"), ordenes.index("tar"))
        self.assertLess(ordenes.index("tar"), ordenes.index("rm"))
        self.assertEqual(ordenes.count("rm"), 1)
        # El `sbx exec` se terminó (no salió con un código) y el vigilante no se mató a sí mismo.
        self.assertIsNone(self.fake.terminal_call().returncode)
        self.assertIn("Estado: stopped", self.salida(0))
        self.sin_vm()

    def test_sigterm_equivale_a_stop(self):
        self.lanzar()
        self.esperar(self.tui_abierto, "se abre el TUI")
        self.proc.send_signal(signal.SIGTERM)
        self.comprobar_parado("SIGTERM")

    def test_sighup_equivale_a_stop(self):
        self.lanzar()
        self.esperar(self.tui_abierto, "se abre el TUI")
        self.proc.send_signal(signal.SIGHUP)
        self.comprobar_parado("SIGHUP")

    def test_un_sigint_mandado_a_mano_tambien_para(self):
        self.lanzar()
        self.esperar(self.tui_abierto, "se abre el TUI")
        self.proc.send_signal(signal.SIGINT)
        self.comprobar_parado("SIGINT")

    def test_la_parada_no_espera_a_lo_que_dura_el_sbx_exec(self):
        # El `sbx exec` falso dormía 120 s.
        self.lanzar()
        self.esperar(self.tui_abierto, "se abre el TUI")
        t0 = time.monotonic()
        self.proc.send_signal(signal.SIGTERM)
        self.terminar(limite=30)
        self.assertLess(time.monotonic() - t0, 30)

    def test_stop_desde_otra_terminal_para_el_run(self):
        self.lanzar()
        self.esperar(self.tui_abierto, "se abre el TUI")
        env = dict(os.environ)
        env["PYTHONPATH"] = _path.LIB
        parar = subprocess.run(
            [sys.executable, "-m", "agent_sandbox", "stop", self.out], env=env, capture_output=True, text=True,
            timeout=90, stdin=subprocess.DEVNULL,
        )
        self.assertEqual(parar.returncode, 0, parar.stderr)
        self.comprobar_parado("SIGTERM")

    def test_sin_prompt_no_hay_prompt_md_y_la_orden_no_lleva_prompt(self):
        self.lanzar()
        self.esperar(self.tui_abierto, "se abre el TUI")
        self.assertEqual(
            self.fake.terminal_call().exec["argv"], ["env", "-u", "GH_TOKEN", "AGENT_KIT_SITIO=sandbox", "claude", "--dangerously-skip-permissions"])
        self.assertFalse(os.path.exists(self.res("prompt.md")))
        self.proc.send_signal(signal.SIGTERM)
        self.terminar()

    def test_con_prompt_y_modelo(self):
        self.lanzar("--prompt", "haz algo", "--model", "haiku")
        self.esperar(self.tui_abierto, "se abre el TUI")
        self.assertEqual(
            self.fake.terminal_call().exec["argv"][-4:], ["--model", "haiku", "--", "haz algo"])
        self.proc.send_signal(signal.SIGTERM)
        self.assertEqual(self.terminar(), 4)


class SegundaSenalEnLaRecogidaTest(TerminalBase):
    def setUp(self):
        super().setUp()
        # La recogida tarda 120 s: da tiempo a mandar la segunda señal.
        tar = fakesbx.make_tar(CONVERSACION)
        self.fake.exec_script(
            match=TAR, stdout_b64=base64.b64encode(tar).decode("ascii"), sleep=120, read_stdin=False,
        )

    def test_la_segunda_sigint_borra_la_vm_sin_esperar(self):
        self.lanzar()
        self.esperar(self.tui_abierto, "se abre el TUI")
        self.proc.send_signal(signal.SIGINT)
        self.esperar(self.llamada_exec(TAR), "empieza la recogida")
        self.proc.send_signal(signal.SIGINT)
        codigo = self.terminar(limite=20)
        self.assertEqual(codigo, 4, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), ("stopped", 4))
        self.assertIn("Parado (SIGINT).", r["error"])
        self.assertIn("No se recogió la conversación", r["error"])
        self.assertIsNone(r["session_id"])
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "stopped")
        # Tras la recogida cortada, solo el `rm` (sin `policy ls` ni `policy rm`, que son esperas de más).
        ordenes = self.ordenes()
        despues = ordenes[ordenes.index("tar") + 1:]
        self.assertEqual(despues[0], "rm")
        self.assertNotIn("policy ls", despues)
        self.assertNotIn("policy rm", despues)
        self.sin_vm()

    def test_una_sola_sigint_espera_a_la_recogida(self):
        # Con una sola señal, la recogida sigue (aquí 120 s): no acaba pronto.
        self.lanzar()
        self.esperar(self.tui_abierto, "se abre el TUI")
        self.proc.send_signal(signal.SIGINT)
        self.esperar(self.llamada_exec(TAR), "empieza la recogida")
        time.sleep(1.0)
        self.assertIsNone(self.proc.poll())
        self.proc.send_signal(signal.SIGINT)
        self.assertEqual(self.terminar(limite=20), 4)

    def test_sigterm_tambien_cuenta_como_segunda_senal(self):
        self.lanzar()
        self.esperar(self.tui_abierto, "se abre el TUI")
        self.proc.send_signal(signal.SIGINT)
        self.esperar(self.llamada_exec(TAR), "empieza la recogida")
        self.proc.send_signal(signal.SIGTERM)
        self.assertEqual(self.terminar(limite=20), 4)
        self.assertIn("No se recogió la conversación", self.resultado()["error"])
        self.sin_vm()


class SighupEnLaRecogidaTest(TerminalBase):
    def test_un_segundo_sighup_no_corta_la_recogida(self):
        tar = fakesbx.make_tar(CONVERSACION)
        self.fake.exec_script(
            match=TAR, stdout_b64=base64.b64encode(tar).decode("ascii"), sleep=2, read_stdin=False,
        )
        self.lanzar()
        self.esperar(self.tui_abierto, "se abre el TUI")
        self.proc.send_signal(signal.SIGHUP)
        self.esperar(self.llamada_exec(TAR), "empieza la recogida")
        self.proc.send_signal(signal.SIGHUP)
        self.assertEqual(self.terminar(), 4)
        r = self.resultado()
        self.assertEqual((r["status"], r["error"], r["session_id"]), ("stopped", "Parado (SIGHUP).", "1e7d7157"))
        self.sin_vm()


class VentanaCerradaTest(SubprocesoBase):
    """Se cierra la ventana de verdad: la ejecución tiene un pty como terminal de control (entrada, salida y error) y se
    cierra el otro extremo. Los SIGHUP los manda el sistema y desde entonces escribir en la terminal da un error."""

    def lanzar(self, *extra, delante=()):
        """`delante`: la orden que lanza a la ejecución y es la dueña de la ventana (sin ella, la propia ejecución)."""
        maestro, esclavo = pty.openpty()
        self._logs = ()

        def preparar():
            con_sighup()
            fcntl.ioctl(0, termios.TIOCSCTTY, 0)

        self.addCleanup(self.cerrar_ventana)
        self.pty = maestro
        try:
            self.proc = subprocess.Popen(
                [*delante, sys.executable, "-m", "agent_sandbox", "run", "--output", self.out,
                 "--project", self.proyecto, *extra],
                env=dict(os.environ, PYTHONPATH=_path.LIB), stdin=esclavo, stdout=esclavo, stderr=esclavo,
                start_new_session=True, preexec_fn=preparar,
            )
        finally:
            os.close(esclavo)

    def cerrar_ventana(self):
        if self.pty is not None:
            os.close(self.pty)
            self.pty = None

    def salida(self, i):
        return ""

    def comprobar_parado(self, error="Parado (SIGHUP)."):
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"], r["error"]), ("stopped", 4, error))
        self.assertIsNone(r["agent_exit_code"])
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "stopped")
        self.sin_vm()

    def test_creando_la_vm(self):
        self.fake.delay("create", 120)
        self.lanzar("--prompt", "haz algo")
        self.esperar(self.llamo("create"), "empieza el create")
        self.cerrar_ventana()
        self.assertEqual(self.terminar(limite=20), 4)
        self.assertNotIn("agente", self.ordenes())
        self.comprobar_parado("Interrumpido (Ctrl+C) antes de acabar.")

    def test_con_el_agente_trabajando(self):
        self.fake.claude(match=CLAUDE, steps=AGENTE_A_MEDIAS, session_id="1e7d7157")
        self.lanzar("--prompt", "haz algo")
        self.esperar(self.agente_a_medias, "el agente da su primera línea")
        self.cerrar_ventana()
        self.assertEqual(self.terminar(), 4)  # y no el 120 de Python si no puede vaciar stdout al salir
        self.comprobar_parado()

    def test_con_una_pregunta_en_la_terminal(self):
        self.fake.claude(match=CLAUDE, steps=[{"ask": [
            {"question": "¿Cuál?", "header": "Elige", "multiSelect": False,
             "options": [{"label": "A", "description": ""}, {"label": "B", "description": ""}]}]}])
        self.lanzar("--prompt", "haz algo")
        self.esperar(lambda: os.path.exists(self.res("questions", "001.question.json")), "pregunta")
        self.cerrar_ventana()
        self.assertEqual(self.terminar(), 4)
        self.comprobar_parado()

    def test_con_el_tui_abierto(self):
        self.fake.terminal_claude(sleep=120)
        self.fake.projects_tar(CONVERSACION)
        self.lanzar("--terminal")
        self.esperar(lambda: bool(self.fake.terminal_call()), "se abre el TUI")
        self.cerrar_ventana()
        self.assertEqual(self.terminar(), 4)
        self.assertEqual(self.resultado()["session_id"], "1e7d7157")
        self.comprobar_parado()

    def test_con_el_tui_abierto_y_lanzada_desde_otro_programa(self):
        # El dueño de la ventana es el `sh`: muere y el sistema manda SIGHUP a todo el grupo, también al `sbx exec`.
        self.fake.terminal_claude(sleep=120)
        self.fake.projects_tar(CONVERSACION)
        self.lanzar("--terminal", delante=("sh", "-c", '"$@"; exit $?', "sh"))
        self.esperar(lambda: bool(self.fake.terminal_call()), "se abre el TUI")
        self.cerrar_ventana()
        self.terminar()  # el `sh`; la ejecución acaba después
        fin = time.monotonic() + ESPERA_S
        while not os.path.exists(self.res("result.json")) and time.monotonic() < fin:
            time.sleep(0.05)
        self.assertEqual(self.resultado()["session_id"], "1e7d7157")
        self.comprobar_parado()

    def test_el_tui_acaba_antes_de_que_llegue_la_senal(self):
        # `sbx exec` ve cerrada su terminal y sale solo, con el código que sea: no es que Claude acabara.
        self.fake.terminal_claude(sleep=2, code=1)
        self.fake.projects_tar(CONVERSACION)
        # El `sh` no muere al cerrarse la ventana, así que a la ejecución no le llega ningún SIGHUP.
        self.lanzar("--terminal", delante=("sh", "-c", 'trap : HUP; "$@"', "sh"))
        self.esperar(lambda: bool(self.fake.terminal_call()), "se abre el TUI")
        self.cerrar_ventana()
        self.assertEqual(self.terminar(), 4)
        r = self.resultado()
        self.assertEqual((r["status"], r["error"], r["agent_exit_code"]), ("stopped", "Parado (SIGHUP).", 1))
        self.sin_vm()


class AntesDeLanzarElAgenteTest(SubprocesoBase):
    """La señal llega mientras se crea la VM: se borra lo creado, sin lanzar el agente."""

    def comprobar(self, senal=signal.SIGINT):
        self.proc.send_signal(senal)
        codigo = self.terminar(limite=20)
        self.assertEqual(codigo, 4, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), ("stopped", 4))
        self.assertIn("Interrumpido", r["error"])
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "stopped")
        ordenes = self.ordenes()
        self.assertNotIn("agente", ordenes)
        self.assertNotIn("tar", ordenes)
        self.assertEqual(ordenes.count("rm"), 1)
        self.sin_vm()

    def test_durante_la_red(self):
        self.fake.delay("policy allow", 120)
        self.lanzar()
        self.esperar(self.llamo("policy allow"), "empieza a poner la red")
        self.comprobar()

    def test_durante_el_create(self):
        self.fake.delay("create", 120)
        self.lanzar()
        self.esperar(self.llamo("create"), "empieza el create")
        self.comprobar()
        self.assertNotIn("Aviso", self.stderr)  # el create no llegó a terminar: la limpieza no falla

    def test_sigterm_durante_la_creacion(self):
        self.fake.delay("policy deny", 120)
        self.lanzar()
        self.esperar(self.llamo("policy deny"), "empieza a denegar la red local")
        self.comprobar(signal.SIGTERM)

    def test_sighup_durante_la_creacion(self):
        self.fake.delay("create", 120)
        self.lanzar()
        self.esperar(self.llamo("create"), "empieza el create")
        self.proc.send_signal(signal.SIGHUP)
        self.comprobar(signal.SIGHUP)

    def test_sigint_antes_de_crear_nada(self):
        # Mientras `check_secrets` espera: aún no hay VM que borrar.
        self.fake.delay("secret ls", 120)
        self.lanzar()
        self.esperar(self.llamo("secret ls"), "empieza a mirar los secretos")
        self.proc.send_signal(signal.SIGINT)
        self.assertEqual(self.terminar(limite=20), 4)
        self.assertEqual(self.resultado()["status"], "stopped")
        self.assertEqual(self.fake.calls("create"), [])
        self.sin_vm()


class LeyendoElGitTest(SubprocesoBase):
    """La señal llega mientras se lee la rama y el commit del proyecto, antes de crear la VM."""

    def setUp(self):
        super().setUp()
        if shutil.which("git") is None:
            self.skipTest("hace falta git")

    def comprobar_parado(self, senal):
        self.git_lento("symbolic-ref")
        self.lanzar()
        self.esperar(self.con_marca(), "se lee la rama")
        self.proc.send_signal(senal)
        self.assertEqual(self.terminar(limite=20), 4, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), ("stopped", 4))
        self.assertIn("Interrumpido", r["error"])
        self.assertEqual(self.fake.calls("create"), [])  # la VM ni se creó
        self.assertEqual((r["git_branch"], r["session_id"]), (None, None))
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "stopped")
        self.sin_vm()

    def test_sigint_para_antes_de_crear_la_vm(self):
        self.comprobar_parado(signal.SIGINT)

    def test_sigterm_para_antes_de_crear_la_vm(self):
        self.comprobar_parado(signal.SIGTERM)


class DuranteElBorradoTest(SubprocesoBase):
    def setUp(self):
        super().setUp()
        self.fake.projects_tar(CONVERSACION)

    def test_una_senal_durante_el_borrado_pasa_al_borrado_rapido(self):
        # El agente acaba bien; el primer `rm` tarda y lo corta la señal: el segundo `rm` es directo.
        self.fake.claude(match=CLAUDE, steps=[{"say": "hola"}], result={"result": "Hecho."})
        self.fake.delay("rm", [120, 0])
        self.lanzar()
        self.esperar(self.llamo("rm"), "empieza el borrado")
        self.proc.send_signal(signal.SIGINT)
        codigo = self.terminar(limite=20)
        # El agente había acabado bien: la señal no cambia su estado.
        self.assertEqual(codigo, 0, self.stderr)
        self.assertEqual(self.resultado()["status"], "completed")
        self.assertEqual(self.ordenes().count("rm"), 2)
        self.sin_vm()

    def test_la_senal_que_corta_el_borrado_de_una_ejecucion_parada(self):
        self.fake.claude(match=CLAUDE, steps=AGENTE_A_MEDIAS)
        self.fake.delay("rm", [120, 0])
        self.lanzar()
        self.esperar(self.agente_a_medias, "el agente da su primera línea")
        self.proc.send_signal(signal.SIGINT)
        self.esperar(self.llamo("rm"), "empieza el borrado")
        self.proc.send_signal(signal.SIGINT)
        self.assertEqual(self.terminar(limite=20), 4, self.stderr)
        r = self.resultado()
        self.assertEqual(r["status"], "stopped")
        self.assertEqual(self.ordenes().count("rm"), 2)
        self.sin_vm()

    def test_un_segundo_sighup_no_corta_el_borrado(self):
        self.fake.claude(match=CLAUDE, steps=AGENTE_A_MEDIAS)
        self.fake.delay("rm", 2)
        self.lanzar()
        self.esperar(self.agente_a_medias, "el agente da su primera línea")
        self.proc.send_signal(signal.SIGHUP)
        self.esperar(self.llamo("rm"), "empieza el borrado")
        self.proc.send_signal(signal.SIGHUP)
        self.assertEqual(self.terminar(limite=20), 4)
        self.assertEqual(self.ordenes().count("rm"), 1)
        self.sin_vm()

    def test_el_borrado_rapido_no_se_interrumpe(self):
        # Una tercera señal mientras el `rm` directo está en marcha no lo corta: se espera.
        self.fake.claude(match=CLAUDE, steps=[{"say": "hola"}])
        self.fake.delay("rm", [120, 3])
        self.lanzar()
        self.esperar(self.llamo("rm"), "empieza el borrado")
        self.proc.send_signal(signal.SIGINT)
        self.esperar(lambda: len(self.fake.calls("rm")) == 2, "empieza el borrado rápido")
        self.proc.send_signal(signal.SIGINT)
        self.proc.send_signal(signal.SIGTERM)
        self.assertEqual(self.terminar(limite=20), 0, self.stderr)
        self.assertIn("Borrando la VM", self.stderr)
        self.sin_vm()  # el segundo `rm` (3 s) acabó


class ManejadoresTest(unittest.TestCase):
    """El manejador en sí, fase por fase, sin procesos."""

    def setUp(self):
        self.fake = fakesbx.FakeSbx(self)
        self.fake.add_template(PLANTILLA)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = os.path.realpath(self.tmp.name)
        proyecto = os.path.join(root, "proyecto")
        os.makedirs(proyecto)
        self.out = os.path.join(root, "res")
        os.makedirs(self.out)
        self.ctx = prepare.RunContext(
            output=self.out, project=proyecto, prompt=b"haz algo", prompt_source="argument", prompt_file=None,
            agent="claude", model=None, timeout_s=None, answerer=None, wait_s=None,
            requested_at="2026-12-12T14:40:35Z",
        )
        self.ex = execution.Execution(self.ctx, terminal=io.StringIO())
        self.ex._tell = lambda texto: self.dichos.append(texto)
        self.dichos = []

    def senal(self, signum=signal.SIGINT):
        self.ex._on_signal(signum, None)

    def test_creando_fuera_de_la_ventana_queda_pendiente(self):
        self.ex.phase = execution.CREATE
        self.senal()
        self.assertEqual(self.ex.stop_pending, "SIGINT")
        with self.assertRaises(execution.StopRequested):
            self.ex._raise_if_stop_pending()

    def test_creando_dentro_de_la_ventana_corta(self):
        self.ex.phase = execution.CREATE
        with self.assertRaises(execution.StopRequested) as cm, self.ex._window():
            self.senal(signal.SIGTERM)
        self.assertEqual(cm.exception.signal_name, "SIGTERM")
        self.assertIsInstance(cm.exception, KeyboardInterrupt)
        self.assertFalse(self.ex._interruptible)  # la ventana se cierra sola

    def test_con_el_agente_en_marcha_pide_parar_al_runner(self):
        class Runner:
            pedidos = []

            def request_stop(self, detalle="stop"):
                self.pedidos.append(detalle)

        self.ex.phase, self.ex.runner = execution.RUN, Runner()
        self.senal()
        self.assertEqual(Runner.pedidos, ["SIGINT"])
        self.assertFalse(self.ex.abort_collect)
        self.senal(signal.SIGTERM)  # la segunda: no recoger
        self.assertEqual(Runner.pedidos, ["SIGINT"])
        self.assertTrue(self.ex.abort_collect)

    def test_recogiendo_la_primera_solo_avisa_y_la_segunda_corta(self):
        self.ex.phase = execution.COLLECT
        with self.ex._window():
            self.senal()  # la primera (la ejecución había acabado sola)
            self.assertFalse(self.ex.abort_collect)
            with self.assertRaises(execution.StopRequested):
                self.senal()
        self.assertTrue(self.ex.abort_collect)
        self.assertEqual(len(self.dichos), 1)

    def test_recogiendo_fuera_de_la_ventana_la_segunda_pide_saltarse_la_recogida(self):
        self.ex.phase = execution.COLLECT
        self.senal()
        self.senal()
        self.assertTrue(self.ex.abort_collect)

    def test_borrando_corta_el_borrado_normal_y_no_el_rapido(self):
        self.ex.phase = execution.DESTROY
        with self.assertRaises(execution.StopRequested), self.ex._window():
            self.senal()
        self.senal()  # fuera de la ventana: solo avisa
        self.assertIn("Borrando la VM", self.dichos[-1])

    def test_una_senal_ya_recibida_hace_que_la_primera_de_la_recogida_corte(self):
        self.ex.signals.append("SIGINT")  # la que paró al agente
        self.ex.phase = execution.COLLECT
        with self.assertRaises(execution.StopRequested), self.ex._window():
            self.senal()

    def test_sighup_nunca_es_la_segunda_senal_pero_si_la_primera(self):
        self.ex.phase = execution.COLLECT
        with self.ex._window():
            self.senal(signal.SIGHUP)
            self.senal(signal.SIGHUP)
            self.assertFalse(self.ex.abort_collect)
            with self.assertRaises(execution.StopRequested):
                self.senal(signal.SIGINT)  # una persona, o `stop`, sí puede tener prisa
        self.assertEqual(self.ex.signals, ["SIGHUP", "SIGINT"])

    def test_acabando_las_senales_no_hacen_nada(self):
        for fase in (None, execution.FINISH):
            self.ex.phase = fase
            with self.ex._window():
                self.senal()
        self.assertEqual(len(self.dichos), 2)

    def test_collect_corta_una_segunda_senal_y_lo_anota(self):
        self.ex.ctx.terminal = True
        self.fake.add_sandbox(self.ex.vm.name)
        self.ex.vm.created = self.ex.vm._touched = True

        carpetas = []

        def lenta(vm, dest):
            carpetas.append(dest)
            self.assertTrue(os.path.isdir(dest))
            self.senal()  # la primera
            self.senal()  # la segunda: corta
            self.fail("no tenía que seguir")

        self.ex.phase = execution.COLLECT
        with unittest.mock.patch.object(execution.collect_mod, "collect_native", lenta):
            self.ex.collect()
        self.assertTrue(self.ex.abort_collect)
        self.assertTrue(self.ex.interrupted)
        self.assertIn("No se recogió la conversación", " ".join(self.ex.notes))
        self.assertIsNone(self.ex.collection)
        self.assertFalse(os.path.exists(carpetas[0]))

    def test_collect_con_abort_no_lanza_nada(self):
        self.ex.ctx.terminal = True
        self.fake.add_sandbox(self.ex.vm.name)
        self.ex.vm.created = self.ex.vm._touched = True
        self.ex.abort_collect = True
        self.ex.signals.append("SIGINT")
        self.ex.collect()
        self.assertEqual(self.fake.calls("exec"), [])
        self.assertIn("No se recogió la conversación", " ".join(self.ex.notes))

    def test_destroy_vm_con_abort_va_directo_al_rm(self):
        self.fake.add_sandbox(self.ex.vm.name)
        self.ex.vm.created = self.ex.vm._touched = True
        self.ex.abort_collect = True
        self.ex._destroy_vm()
        self.assertEqual([c.command for c in self.fake.calls()], ["rm"])
        self.assertTrue(self.ex.vm.destroyed)


class InstalarManejadoresTest(unittest.TestCase):
    def setUp(self):
        self.fake = fakesbx.FakeSbx(self)
        self.fake.add_template(PLANTILLA)
        self.fake.claude(match=CLAUDE, steps=[])
        self.fake.projects_tar(CONVERSACION)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = os.path.realpath(self.tmp.name)
        proyecto = os.path.join(root, "proyecto")
        os.makedirs(proyecto)
        os.makedirs(os.path.join(root, "res"))
        patch = unittest.mock.patch.dict(os.environ, {"HOME": root})
        patch.start()
        self.addCleanup(patch.stop)
        self.ctx = prepare.RunContext(
            output=os.path.join(root, "res"), project=proyecto, prompt=b"haz algo", prompt_source="argument",
            prompt_file=None, agent="claude", model=None, timeout_s=None, answerer=None, wait_s=None,
            requested_at="2026-12-12T14:40:35Z",
        )

    def ejecutar(self):
        with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
            return execution.Execution(self.ctx, terminal=io.StringIO()).execute()

    def test_los_manejadores_se_ponen_y_se_quitan(self):
        antes = {s: signal.getsignal(s) for s in (signal.SIGINT, signal.SIGTERM)}
        ex = execution.Execution(self.ctx, terminal=io.StringIO())
        with ex._signal_handlers():
            vistos = {s: signal.getsignal(s) for s in (signal.SIGINT, signal.SIGTERM)}
        despues = {s: signal.getsignal(s) for s in (signal.SIGINT, signal.SIGTERM)}
        self.assertEqual(despues, antes)
        for s in vistos:
            self.assertEqual(vistos[s], ex._on_signal)
        self.assertEqual(self.ejecutar(), 0)
        self.assertEqual({s: signal.getsignal(s) for s in antes}, antes)

    def test_sighup_se_captura_salvo_que_ya_se_ignorase(self):
        self.addCleanup(signal.signal, signal.SIGHUP, signal.getsignal(signal.SIGHUP))
        ex = execution.Execution(self.ctx, terminal=io.StringIO())
        for antes, dentro in ((signal.SIG_DFL, ex._on_signal), (signal.SIG_IGN, signal.SIG_IGN)):
            signal.signal(signal.SIGHUP, antes)
            with ex._signal_handlers():
                self.assertEqual(signal.getsignal(signal.SIGHUP), dentro)
            self.assertEqual(signal.getsignal(signal.SIGHUP), antes)

    def test_en_otro_hilo_no_se_tocan_las_senales(self):
        antes = signal.getsignal(signal.SIGINT)
        resultado = []
        hilo = threading.Thread(target=lambda: resultado.append(self.ejecutar()))
        hilo.start()
        hilo.join(60)
        self.assertEqual(resultado, [0])
        self.assertEqual(signal.getsignal(signal.SIGINT), antes)

    def test_un_keyboardinterrupt_sin_manejador_tambien_acaba_en_stopped(self):
        # Sin manejadores (otro hilo) el Ctrl+C sería un KeyboardInterrupt normal: también se trata.
        resultado = []

        def en_hilo():
            with unittest.mock.patch.object(execution.runner_mod.Runner, "run", side_effect=KeyboardInterrupt):
                resultado.append(self.ejecutar())

        hilo = threading.Thread(target=en_hilo)
        hilo.start()
        hilo.join(60)
        self.assertEqual(resultado, [4])
        self.assertEqual(output.read_json(os.path.join(self.ctx.output, "result.json"))["status"], "stopped")
        self.assertEqual(self.fake.sandbox_names(), [])

    def test_sbx_run_va_en_su_propia_sesion(self):
        # Para que el Ctrl+C de la terminal no mate un `sbx rm` en marcha.
        with unittest.mock.patch.object(sbx.subprocess, "run") as run:
            run.return_value = subprocess.CompletedProcess([], 0, b"", b"")
            sbx.run(["version"])
        self.assertTrue(run.call_args.kwargs["start_new_session"])

    def test_main_trata_un_ctrl_c_fuera_de_la_ejecucion(self):
        err = io.StringIO()
        with unittest.mock.patch.object(prepare, "validate_run", side_effect=KeyboardInterrupt):
            with contextlib.redirect_stderr(err):
                codigo = cli.main(["run", "--output", "x", "--prompt", "p"])
        self.assertEqual(codigo, 4)
        self.assertIn("Interrumpido", err.getvalue())


if __name__ == "__main__":
    unittest.main()
