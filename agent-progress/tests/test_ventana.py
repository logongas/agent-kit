"""Tests de ventana.py sin abrir ventanas: se sustituyen `which`, el entorno,
`subprocess.Popen` (`lanzar`) y la espera."""

import io
import subprocess
import sys
import unittest
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP / "lib"))

import ventana  # noqa: E402

PYTHON = "/venv/bin/python"
PROGRESO = "/kit/agent-progress/progreso.py"
FICHERO = "/planes/tareas.md"


def which_de(*programas):
    return lambda nombre: f"/usr/bin/{nombre}" if nombre in programas else None


GRAFICO = {"DISPLAY": ":0"}
HERDR = {"DISPLAY": ":0", "HERDR_PANE_ID": "wZ:p1",
         "HERDR_SOCKET_PATH": "/tmp/herdr.sock", "HERDR_BIN_PATH": "/opt/herdr"}


class DecidirTest(unittest.TestCase):
    def test_linux_con_display_y_terminal_abre_ventana(self):
        self.assertEqual(ventana.decidir("posix", GRAFICO, which_de("x-terminal-emulator"), True),
                         ventana.VENTANA)

    def test_linux_con_wayland_abre_ventana(self):
        self.assertEqual(ventana.decidir("posix", {"WAYLAND_DISPLAY": "wayland-0"},
                                         which_de("x-terminal-emulator"), False),
                         ventana.VENTANA)

    def test_linux_sin_entorno_grafico_usa_esta_terminal(self):
        self.assertEqual(ventana.decidir("posix", {}, which_de("x-terminal-emulator"), True),
                         ventana.TERMINAL)

    def test_linux_sin_x_terminal_emulator_usa_esta_terminal(self):
        self.assertEqual(ventana.decidir("posix", GRAFICO, which_de(), True), ventana.TERMINAL)

    def test_sin_ventana_ni_terminal_es_error(self):
        self.assertEqual(ventana.decidir("posix", {}, which_de(), False), ventana.ERROR)
        self.assertEqual(ventana.decidir("posix", GRAFICO, which_de(), False), ventana.ERROR)

    def test_en_esta_terminal_no_abre_ventana_aunque_pueda(self):
        self.assertEqual(ventana.decidir("posix", GRAFICO, which_de("x-terminal-emulator"),
                                         True, en_esta_terminal=True), ventana.TERMINAL)
        self.assertEqual(ventana.decidir("posix", GRAFICO, which_de("x-terminal-emulator"),
                                         False, en_esta_terminal=True), ventana.ERROR)

    def test_windows_siempre_abre_ventana(self):
        self.assertEqual(ventana.decidir("nt", {}, which_de(), False), ventana.VENTANA)
        self.assertEqual(ventana.decidir("nt", {}, which_de("wt.exe"), True), ventana.VENTANA)

    def test_windows_con_en_esta_terminal(self):
        self.assertEqual(ventana.decidir("nt", {}, which_de(), True, en_esta_terminal=True),
                         ventana.TERMINAL)


class PanelTest(unittest.TestCase):
    def test_herdr_pane_id_da_el_panel(self):
        self.assertEqual(ventana.panel_de(None, {"HERDR_PANE_ID": "wZ:p1"}), "wZ:p1")

    def test_un_panel_explicito_manda_sobre_herdr_pane_id(self):
        self.assertEqual(ventana.panel_de("otro:p9", {"HERDR_PANE_ID": "wZ:p1"}), "otro:p9")

    def test_sin_herdr_no_hay_panel_aunque_este_herdr_pane_id(self):
        self.assertIsNone(ventana.panel_de(None, {"HERDR_PANE_ID": "wZ:p1"}, sin_herdr=True))

    def test_sin_nada_no_hay_panel(self):
        self.assertIsNone(ventana.panel_de(None, {}))
        self.assertIsNone(ventana.panel_de("", {"HERDR_PANE_ID": ""}))

    def test_variables_de_herdr_solo_con_panel_y_si_estan_definidas(self):
        self.assertEqual(ventana.variables_herdr(HERDR, "wZ:p1"),
                         ["HERDR_SOCKET_PATH=/tmp/herdr.sock", "HERDR_BIN_PATH=/opt/herdr"])
        self.assertEqual(ventana.variables_herdr(HERDR, None), [])
        self.assertEqual(ventana.variables_herdr({"HERDR_BIN_PATH": "/opt/herdr"}, "p"),
                         ["HERDR_BIN_PATH=/opt/herdr"])
        self.assertEqual(ventana.variables_herdr({}, "p"), [])


class OrdenAppTest(unittest.TestCase):
    def test_orden_minima(self):
        self.assertEqual(ventana.orden_app(PYTHON, PROGRESO, FICHERO),
                         [PYTHON, "-B", PROGRESO, "--en-esta-terminal", FICHERO])

    def test_sin_herdr_va_en_la_orden(self):
        self.assertEqual(ventana.orden_app(PYTHON, PROGRESO, FICHERO, sin_herdr=True),
                         [PYTHON, "-B", PROGRESO, "--en-esta-terminal", "--sin-herdr", FICHERO])

    def test_orden_completa_con_el_fichero_al_final(self):
        orden = ventana.orden_app(PYTHON, PROGRESO, FICHERO, refresco=2.5, panel="wZ:p1",
                                  variables=["HERDR_BIN_PATH=/opt/herdr"],
                                  arranque="/tmp/a.arranque")
        self.assertEqual(orden, [PYTHON, "-B", PROGRESO, "--en-esta-terminal",
                                 "--refresco", "2.5", "--panel", "wZ:p1",
                                 "--variable", "HERDR_BIN_PATH=/opt/herdr",
                                 "--arranque", "/tmp/a.arranque", FICHERO])

    def test_refresco_entero_sin_decimales(self):
        self.assertIn("10", ventana.orden_app(PYTHON, PROGRESO, FICHERO, refresco=10))


class OrdenLinuxTest(unittest.TestCase):
    def test_x_terminal_emulator_con_titulo(self):
        app = ventana.orden_app(PYTHON, PROGRESO, FICHERO)
        orden, con_wt = ventana.orden_de_ventana(app, "posix", GRAFICO,
                                                 which_de("x-terminal-emulator"))
        self.assertEqual(orden, ["x-terminal-emulator", "-T", "agent-progress", "-e"] + app)
        self.assertFalse(con_wt)

    def test_con_herdr_lleva_el_panel_y_las_variables_en_la_orden(self):
        panel = ventana.panel_de(None, HERDR)
        app = ventana.orden_app(PYTHON, PROGRESO, FICHERO, panel=panel,
                                variables=ventana.variables_herdr(HERDR, panel))
        orden, _ = ventana.orden_de_ventana(app, "posix", HERDR, which_de("x-terminal-emulator"))
        self.assertEqual(orden[:4], ["x-terminal-emulator", "-T", "agent-progress", "-e"])
        self.assertIn("--panel", orden)
        self.assertEqual(orden[orden.index("--panel") + 1], "wZ:p1")
        self.assertIn("HERDR_SOCKET_PATH=/tmp/herdr.sock", orden)
        self.assertIn("HERDR_BIN_PATH=/opt/herdr", orden)

    def test_sin_herdr_no_hay_panel_ni_variables(self):
        app = ventana.orden_app(PYTHON, PROGRESO, FICHERO, panel=ventana.panel_de(None, GRAFICO))
        self.assertNotIn("--panel", app)
        self.assertFalse([a for a in app if a.startswith("HERDR_")])


class OrdenWindowsTest(unittest.TestCase):
    def test_con_wt_abre_ventana_nueva(self):
        app = [r"C:\py\python.exe", "-B", r"C:\kit\progreso.py", "--en-esta-terminal", "p.md"]
        orden, con_wt = ventana.orden_de_ventana(app, "nt", {},
                                                 which_de("wt.exe"))
        self.assertTrue(con_wt)
        self.assertEqual(orden[0], "/usr/bin/wt.exe")
        self.assertEqual(orden[1:7], ["-w", "new", "new-tab", "--title", "agent-progress",
                                      app[0]])
        self.assertEqual(orden[6:], app)

    def test_wt_escapa_el_punto_y_coma(self):
        orden = ventana.orden_windows_terminal(["python", r"C:\a;b\p.md"])
        self.assertEqual(orden[-1], r"C:\a\;b\p.md")

    def test_sin_wt_ejecuta_la_orden_de_la_app_en_consola_nueva(self):
        app = ["python", "-B", "progreso.py", "--en-esta-terminal", "p.md"]
        orden, con_wt = ventana.orden_de_ventana(app, "nt", {}, which_de())
        self.assertEqual(orden, app)
        self.assertFalse(con_wt)


class OpcionesPopenTest(unittest.TestCase):
    def test_linux_sesion_nueva_sin_entrada_ni_salida(self):
        o = ventana.opciones_popen("posix", False)
        self.assertTrue(o["start_new_session"])
        for flujo in ("stdin", "stdout", "stderr"):
            self.assertEqual(o[flujo], subprocess.DEVNULL)
        self.assertNotIn("creationflags", o)

    def test_windows_banderas_segun_haya_wt_o_no(self):
        con = ventana.opciones_popen("nt", True)
        sin = ventana.opciones_popen("nt", False)
        self.assertNotIn("start_new_session", con)
        self.assertEqual(con["creationflags"], getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))
        self.assertEqual(sin["creationflags"], getattr(subprocess, "CREATE_NEW_CONSOLE", 0))


class OrdenAManoTest(unittest.TestCase):
    def test_linux_entrecomilla_con_shlex(self):
        orden = ventana.orden_a_mano(["python", "-B", "p.py", "/mi plan/t.md"], "posix")
        self.assertEqual(orden, "python -B p.py '/mi plan/t.md'")

    def test_windows_entrecomilla_con_comillas_dobles(self):
        orden = ventana.orden_a_mano(["python", r"C:\mi plan\t.md"], "nt")
        self.assertEqual(orden, 'python "C:\\mi plan\\t.md"')

    def test_mensajes_de_rich_segun_sistema(self):
        self.assertEqual(ventana.mensaje_falta_rich("posix"), "falta Rich: lanza agent-kit-install.sh")
        self.assertEqual(ventana.mensaje_falta_rich("nt"), "falta Rich: lanza agent-kit-install")

    def test_mensaje_sin_terminal_lleva_la_orden_a_mano(self):
        mensaje = ventana.mensaje_sin_terminal(PYTHON, PROGRESO, FICHERO, panel="wZ:p1",
                                               sistema="posix")
        self.assertIn(f"{PYTHON} -B {PROGRESO} --en-esta-terminal --panel wZ:p1 {FICHERO}", mensaje)


class EsperarArranqueTest(unittest.TestCase):
    def test_arranca_y_sigue_vivo(self):
        dormidas = []
        self.assertTrue(ventana.esperar_arranque("x", existe=lambda r: True,
                                                 dormir=dormidas.append,
                                                 espera=0.5, margen=1.0))
        self.assertEqual(dormidas, [0.5, 1.0])

    def test_aparece_tras_unos_intentos(self):
        respuestas = iter([False, False, True, True])
        self.assertTrue(ventana.esperar_arranque("x", existe=lambda r: next(respuestas),
                                                 dormir=lambda s: None))

    def test_aparece_pero_muere_durante_el_margen(self):
        respuestas = iter([True, False])
        self.assertFalse(ventana.esperar_arranque("x", existe=lambda r: next(respuestas),
                                                  dormir=lambda s: None))

    def test_no_aparece_nunca(self):
        dormidas = []
        self.assertFalse(ventana.esperar_arranque("x", existe=lambda r: False,
                                                  dormir=dormidas.append, intentos=4))
        self.assertEqual(len(dormidas), 4)


class AbrirTest(unittest.TestCase):
    def abrir(self, env, sistema="posix", programas=("x-terminal-emulator",), esperar=None,
              lanzar=None, **kwargs):
        llamadas = []

        def falso_popen(orden, **opciones):
            llamadas.append((orden, opciones))

        resultado = ventana.abrir(PYTHON, PROGRESO, FICHERO, env=env, sistema=sistema,
                                  which=which_de(*programas),
                                  lanzar=lanzar or falso_popen,
                                  esperar=esperar or (lambda arranque: True), **kwargs)
        return resultado, llamadas

    def test_linux_lanza_x_terminal_emulator_y_devuelve_ok(self):
        (ok, mensaje), llamadas = self.abrir(GRAFICO)
        self.assertEqual((ok, mensaje), (True, ""))
        self.assertEqual(len(llamadas), 1)
        orden, opciones = llamadas[0]
        self.assertEqual(orden[:4], ["x-terminal-emulator", "-T", "agent-progress", "-e"])
        self.assertEqual(orden[4:7], [PYTHON, "-B", PROGRESO])
        self.assertEqual(orden[-1], FICHERO)
        self.assertIn("--arranque", orden)
        self.assertTrue(opciones["start_new_session"])

    def test_un_panel_explicito_manda_sobre_herdr_pane_id_en_la_orden(self):
        (ok, _), llamadas = self.abrir(HERDR, panel="otro:p9")
        orden = llamadas[0][0]
        self.assertTrue(ok)
        self.assertEqual(orden[orden.index("--panel") + 1], "otro:p9")
        self.assertIn("HERDR_SOCKET_PATH=/tmp/herdr.sock", orden)

    def test_windows_con_wt(self):
        (ok, _), llamadas = self.abrir({}, sistema="nt", programas=("wt.exe",))
        orden, opciones = llamadas[0]
        self.assertTrue(ok)
        self.assertEqual(orden[:6], ["/usr/bin/wt.exe", "-w", "new", "new-tab", "--title",
                                     "agent-progress"])
        self.assertEqual(opciones["creationflags"], getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))

    def test_windows_sin_wt(self):
        (ok, _), llamadas = self.abrir({}, sistema="nt", programas=())
        orden, opciones = llamadas[0]
        self.assertTrue(ok)
        self.assertEqual(orden[:3], [PYTHON, "-B", PROGRESO])
        self.assertEqual(opciones["creationflags"], getattr(subprocess, "CREATE_NEW_CONSOLE", 0))

    def test_el_fichero_de_arranque_se_le_pasa_a_la_app_y_se_borra_al_acabar(self):
        vistos = []
        (ok, _), llamadas = self.abrir(GRAFICO, esperar=lambda a: vistos.append(a) or True)
        orden = llamadas[0][0]
        arranque = orden[orden.index("--arranque") + 1]
        self.assertEqual(vistos, [arranque])
        self.assertFalse(Path(arranque).exists())

    def test_si_no_arranca_da_error_con_la_orden_a_mano(self):
        (ok, mensaje), _ = self.abrir(GRAFICO, esperar=lambda a: False)
        self.assertFalse(ok)
        self.assertIn("no ha arrancado", mensaje)
        self.assertIn(f"{PYTHON} -B {PROGRESO} --en-esta-terminal {FICHERO}", mensaje)
        self.assertNotIn("--arranque", mensaje)

    def test_si_no_se_puede_lanzar_da_error(self):
        def falla(orden, **opciones):
            raise OSError("no existe")

        (ok, mensaje), _ = self.abrir(GRAFICO, lanzar=falla)
        self.assertFalse(ok)
        self.assertIn("no he podido abrir la ventana (no existe)", mensaje)
        self.assertIn(FICHERO, mensaje)


class AbrirSinHerdrTest(unittest.TestCase):
    def test_la_ventana_recibe_sin_herdr_y_ninguna_variable(self):
        ordenes = []
        ok, _ = ventana.abrir(PYTHON, PROGRESO, FICHERO, env=HERDR, sin_herdr=True,
                              which=which_de("x-terminal-emulator"), sistema="posix",
                              lanzar=lambda orden, **_: ordenes.append(orden),
                              esperar=lambda _: True)
        self.assertTrue(ok)
        self.assertIn("--sin-herdr", ordenes[0])
        self.assertNotIn("--panel", ordenes[0])
        self.assertNotIn("--variable", ordenes[0])


class EsperarIntroTest(unittest.TestCase):
    def test_avisa_y_espera_un_intro(self):
        salida, llamadas = io.StringIO(), []
        ventana.esperar_intro(entrada=lambda: llamadas.append(1), salida=salida)
        self.assertEqual(llamadas, [1])
        self.assertIn("Pulsa Intro para cerrar.", salida.getvalue())

    def test_sin_entrada_o_con_ctrl_c_no_falla(self):
        for excepcion in (EOFError, KeyboardInterrupt):
            def entrada(excepcion=excepcion):
                raise excepcion()
            ventana.esperar_intro(entrada=entrada, salida=io.StringIO())


if __name__ == "__main__":
    unittest.main()
