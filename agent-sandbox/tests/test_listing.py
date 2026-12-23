"""`list` (listing.py): las ejecuciones en marcha y los restos de sandboxes, sin sandboxes ni VM de verdad.

Todo con un `XDG_STATE_HOME` temporal (lo pone `FakeSbx`), entradas y `status.json` escritos por el test
(la base de `test_reporting.py`) y el sbx falso, que da `ls` y borra las VM de las huérfanas.
"""

import contextlib
import io
import os
import tempfile
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
from test_asking import PREGUNTA
from test_reporting import Base, NOW, SANDBOX, START

from agent_sandbox import cli, listing, output, registry, sbx, status


class ListBase(Base):
    def setUp(self):
        super().setUp()
        zona = unittest.mock.patch.dict(os.environ, {"TZ": "CET-1"})  # UTC+1 fijo: 10:00Z -> 11:00 local
        zona.start()
        time.tzset()
        self.addCleanup(time.tzset)
        self.addCleanup(zona.stop)

    def list(self, now=NOW):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err):  # también lo que avisa la limpieza de las huérfanas
            codigo = listing.list_run(stdout=out, stderr=err, now=now)
        return codigo, out.getvalue(), err.getvalue()

    def filas(self, out):
        """Las líneas de la tabla como listas de columnas (separadas por 2 o más espacios)."""
        import re
        return [re.split(r"\s{2,}", linea.strip()) for linea in out.splitlines() if linea.strip()]


class SinEjecuciones(ListBase):
    def test_lo_dice_y_sale_con_0(self):
        codigo, out, err = self.list()
        self.assertEqual((codigo, out, err), (0, "No hay ejecuciones en marcha.\n", ""))

    def test_por_la_cli(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(cli.main(["list"]), 0)
        self.assertEqual(out.getvalue(), "No hay ejecuciones en marcha.\n")

    def test_list_no_acepta_argumentos(self):
        with contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as cm:
                cli.main(["list", "algo"])
        self.assertEqual(cm.exception.code, 2)

    def test_una_ejecucion_acabada_no_sale(self):
        self.acabada()  # sin entrada en el registro, como tras un `run`
        codigo, out, _ = self.list()
        self.assertEqual((codigo, out), (0, "No hay ejecuciones en marcha.\n"))


class Tabla(ListBase):
    def test_enseña_cada_ejecucion(self):
        ctx, _ = self.ejecucion()
        codigo, out, err = self.list()
        self.assertEqual((codigo, err), (0, ""))
        filas = self.filas(out)
        self.assertEqual(filas[0], list(listing.HEADERS))
        self.assertEqual(filas[1], [ctx.output, self.proyecto, "claude", "running",
                                    "2026-12-12 11:00:00 (hace 3 min 07 s)"])
        self.assertEqual(len(filas), 2)
        self.assertNotIn("espera respuesta", out)

    def test_las_columnas_estan_alineadas(self):
        self.ejecucion()
        self.ejecucion(proyecto=os.path.join(self.root, "otro"))
        _, out, _ = self.list()
        lineas = out.splitlines()
        self.assertEqual(len(lineas), 3)
        columna = lineas[0].index("PROYECTO")
        for linea in lineas[1:]:
            self.assertEqual(linea[columna - 2:columna], "  ")
            self.assertNotEqual(linea[columna], " ")

    def test_por_orden_de_inicio(self):
        a, _ = self.ejecucion()
        b, _ = self.ejecucion(proyecto=os.path.join(self.root, "otro"))
        entry_a = registry.find_entry(a.output)
        entry_a.started_at = "2026-12-12T10:30:00Z"  # la primera empezó después
        registry._write_entry(entry_a)
        _, out, _ = self.list()
        self.assertEqual([f[0] for f in self.filas(out)[1:]], [b.output, a.output])

    def test_hora_local_y_hace_x(self):
        self.ejecucion()
        _, out, _ = self.list(now="2026-12-12T11:02:05Z")
        self.assertIn("2026-12-12 11:00:00 (hace 1 h 02 min)", out)

    def test_la_carpeta_personal_va_como_tilde(self):
        ctx, _ = self.ejecucion()
        with unittest.mock.patch.dict(os.environ, {"HOME": self.root}):
            _, out, _ = self.list()
        fila = self.filas(out)[1]
        self.assertEqual(fila[0], "~/resultados/r1")
        self.assertEqual(fila[1], "~/proyecto")

    def test_status_ilegible_es_desconocido_y_no_rompe_la_tabla(self):
        a, _ = self.ejecucion()
        b, _ = self.ejecucion(proyecto=os.path.join(self.root, "otro"))
        with open(a.path(output.STATUS), "w") as f:
            f.write("{roto")
        codigo, out, err = self.list()
        self.assertEqual((codigo, err), (0, ""))
        estados = {f[0]: f[3] for f in self.filas(out)[1:]}
        self.assertEqual(estados, {a.output: listing.UNKNOWN, b.output: "running"})

    def test_sin_status_json_es_desconocido(self):
        a, _ = self.ejecucion()
        os.unlink(a.path(output.STATUS))
        _, out, _ = self.list()
        self.assertEqual(self.filas(out)[1][3], listing.UNKNOWN)

    def test_no_cambia_nada_si_el_vigilante_vive(self):
        ctx, _ = self.ejecucion()
        antes = (self.bytes(ctx.path(output.STATUS)), [e.output for e in registry.load_entries()])
        self.list()
        despues = (self.bytes(ctx.path(output.STATUS)), [e.output for e in registry.load_entries()])
        self.assertEqual(antes, despues)
        self.assertEqual(self.sbx.sandbox_names(), [SANDBOX])
        self.assertFalse(os.path.exists(ctx.path(output.RESULT)))


class EsperandoRespuesta(ListBase):
    def test_resalta_el_estado_y_enseña_la_pregunta(self):
        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="001")
        self.pregunta(ctx)
        otra, _ = self.ejecucion(proyecto=os.path.join(self.root, "otro"))
        codigo, out, err = self.list()
        self.assertEqual((codigo, err), (0, ""))
        estados = {f[0]: f[3] for f in self.filas(out)[1:3]}
        self.assertEqual(estados[ctx.output], "waiting_answer ← espera respuesta")
        self.assertEqual(estados[otra.output], "running")
        self.assertIn("Esperan una respuesta:", out)
        self.assertIn("Pregunta 001: %s" % PREGUNTA[0]["question"], out)
        self.assertIn("Para contestar: agent-sandbox.sh answer %s" % ctx.output, out)
        self.assertNotIn(otra.output + "\n    Pregunta", out)

    def test_sin_fichero_de_pregunta_no_rompe(self):
        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="001")
        codigo, out, _ = self.list()
        self.assertEqual(codigo, 0)
        self.assertIn("waiting_answer ← espera respuesta", out)
        self.assertIn("Pregunta 001 (no se encuentra su fichero en questions/).", out)

    def test_una_pregunta_larga_se_recorta(self):
        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="001")
        larga = [{"question": "x" * 300, "header": "h", "multiSelect": False, "options": []}]
        self.pregunta(ctx, larga)
        _, out, _ = self.list()
        linea = [l for l in out.splitlines() if "Pregunta 001:" in l][0]
        self.assertTrue(linea.endswith("…"))
        self.assertLess(len(linea), 150)


class Huerfanas(ListBase):
    def test_limpia_las_huerfanas_y_no_las_enseña(self):
        viva, _ = self.ejecucion()
        muerta, _ = self.ejecucion(watcher=status.watcher_info(self.pid_muerto()), sandbox="agent-sandbox-x-aaaaaa",
                                   proyecto=os.path.join(self.root, "otro"))
        codigo, out, err = self.list()
        self.assertEqual(codigo, 0)
        self.assertEqual([f[0] for f in self.filas(out)[1:]], [viva.output])
        self.assertEqual(self.sbx.sandbox_names(), [SANDBOX])  # su VM, borrada
        self.assertEqual([e.output for e in registry.load_entries()], [viva.output])
        self.assertEqual(output.read_json(muerta.path(output.RESULT))["status"], "infra_error")
        self.assertEqual(output.read_json(muerta.path(output.STATUS))["state"], "infra_error")

    def test_solo_huerfanas(self):
        self.ejecucion(watcher=status.watcher_info(self.pid_muerto()))
        codigo, out, _ = self.list()
        self.assertEqual((codigo, out), (0, "No hay ejecuciones en marcha.\n"))
        self.assertEqual(self.sbx.sandbox_names(), [])

    def test_pid_reutilizado(self):
        watcher = status.watcher_info()
        watcher["pid_start"] += 1  # el pid vive, pero es otro proceso
        self.ejecucion(watcher=watcher)
        _, out, _ = self.list()
        self.assertEqual(out, "No hay ejecuciones en marcha.\n")

    def test_si_no_se_puede_borrar_su_vm_se_dice_que_se_reintentara(self):
        muerta, _ = self.ejecucion(watcher=status.watcher_info(self.pid_muerto()))
        self.sbx.respond("rm", code=1, stderr="error: boom")
        codigo, out, err = self.list()
        self.assertEqual(codigo, 0)
        self.assertEqual(out, "No hay ejecuciones en marcha.\n")  # no cuenta como en marcha
        self.assertEqual([e.output for e in registry.load_entries()], [muerta.output])  # retenida
        self.assertIn("1 ejecución huérfana sigue en el registro", err)
        self.assertIn("se reintentará", err)
        self.assertIn("(VM %s)" % SANDBOX, err)
        self.assertNotIn("restos", err)  # su VM es «a reintentar», no un resto
        self.assertNotIn("setup", err)

    def test_se_reintenta_en_la_proxima_y_sale_del_registro(self):
        self.ejecucion(watcher=status.watcher_info(self.pid_muerto()))
        self.sbx.respond("rm", code=1, stderr="error: boom")
        self.list()
        self.sbx.respond_seq("rm", [None])  # vuelve a lo normal: borra de verdad
        _, out, err = self.list()
        self.assertEqual(registry.load_entries(), [])
        self.assertEqual(self.sbx.sandbox_names(), [])
        self.assertNotIn("sigue en el registro", err)


class Restos(ListBase):
    def test_un_sandbox_sin_entrada_es_un_resto(self):
        self.sbx.add_sandbox("agent-sandbox-viejo-a1b2c3")
        codigo, out, err = self.list()
        self.assertEqual(codigo, 0)
        self.assertEqual(out, "No hay ejecuciones en marcha.\n")
        self.assertIn("hay 1 sandbox de agent-sandbox que no es de ninguna ejecución en marcha", err)
        self.assertIn("  agent-sandbox-viejo-a1b2c3", err)
        self.assertIn("agent-sandbox.sh setup", err)

    def test_varios_restos_ordenados_y_tras_la_tabla(self):
        self.ejecucion()
        self.sbx.add_sandbox("agent-sandbox-b-000002")
        self.sbx.add_sandbox("agent-sandbox-a-000001")
        codigo, out, err = self.list()
        self.assertEqual(codigo, 0)
        self.assertIn("running", out)
        self.assertNotIn("Aviso", out)
        self.assertIn("hay 2 sandboxes", err)
        self.assertLess(err.index("agent-sandbox-a-000001"), err.index("agent-sandbox-b-000002"))
        self.assertNotIn(SANDBOX, err)

    def test_un_sandbox_de_una_ejecucion_en_marcha_no_es_un_resto(self):
        self.ejecucion()
        codigo, _, err = self.list()
        self.assertEqual((codigo, err), (0, ""))

    def test_solo_los_agent_sandbox_cuentan(self):
        for nombre in ("claude-proyecto", "otro-sandbox-1", "agent-sandbox", "agent-sandboxx-1", "Agent-Sandbox-x-1"):
            self.sbx.add_sandbox(nombre)
        codigo, out, err = self.list()
        self.assertEqual((codigo, err), (0, ""))

    def test_entrada_sin_sandbox_todavia_no_es_problema(self):
        ctx, entry = self.ejecucion(sandbox=None)  # un `run` que acaba de arrancar: sandbox null, sin VM
        self.assertIsNone(registry.find_entry(ctx.output).sandbox)
        self.sbx.add_sandbox("agent-sandbox-otro-ffffff")
        codigo, out, err = self.list()
        self.assertEqual(codigo, 0)
        self.assertEqual(self.filas(out)[1][0], ctx.output)  # sale en la tabla
        self.assertIn("agent-sandbox-otro-ffffff", err)  # y la VM sin entrada sigue siendo un resto

    def test_un_run_que_arranca_mientras_se_lista_no_deja_un_falso_resto(self):
        """`sbx ls` ve la VM de un `run` recién creada; su entrada (con el nombre desde antes de crearla) se lee
        después y la reconoce."""
        original = sbx.ls
        nuevo = "agent-sandbox-nuevo-123456"

        def ls_y_arranca():
            datos = original()
            if not getattr(ls_y_arranca, "hecho", False):
                ls_y_arranca.hecho = True
                self.ejecucion(sandbox=nuevo)  # el `run` apunta el nombre y crea la VM
                datos = original()
            return datos

        with unittest.mock.patch.object(sbx, "ls", ls_y_arranca):
            _, _, err = self.list()
        self.assertEqual(err, "")

    def test_un_run_que_acaba_mientras_se_lista_no_deja_un_falso_resto(self):
        """`sbx ls` ve su VM, pero al volver a mirar ya la ha borrado y quitado su entrada."""
        nombre = "agent-sandbox-acaba-654321"
        self.sbx.add_sandbox(nombre)
        llamadas = []

        def ls():
            llamadas.append(1)
            return [{"name": nombre}] if len(llamadas) == 1 else []

        with unittest.mock.patch.object(sbx, "ls", ls):
            _, _, err = self.list()
        self.assertEqual(err, "")
        self.assertEqual(len(llamadas), 2)

    def test_la_tabla_sale_aunque_haya_restos(self):
        self.ejecucion()
        self.sbx.add_sandbox("agent-sandbox-viejo-a1b2c3")
        _, out, _ = self.list()
        self.assertEqual(len(self.filas(out)), 2)


class SbxNoDisponible(ListBase):
    def test_sbx_ls_falla(self):
        ctx, _ = self.ejecucion()
        self.sbx.respond("ls", code=1, stderr="error: daemon not running")
        codigo, out, err = self.list()
        self.assertEqual(codigo, 0)
        self.assertEqual(self.filas(out)[1][0], ctx.output)  # la tabla ya se ha enseñado
        self.assertIn("no se han podido comprobar los restos", err)
        self.assertIn("daemon not running", err)

    def test_sbx_no_instalado(self):
        ctx, _ = self.ejecucion()
        with tempfile.TemporaryDirectory() as vacio:
            with unittest.mock.patch.dict(os.environ, {"PATH": vacio}):
                codigo, out, err = self.list()
        self.assertEqual(codigo, 0)
        self.assertIn(ctx.output, out)
        self.assertIn("no se han podido comprobar los restos", err)
        self.assertIn("No se encuentra sbx", err)

    def test_sin_ejecuciones_y_sin_sbx(self):
        self.sbx.respond("ls", code=1, stderr="boom")
        codigo, out, err = self.list()
        self.assertEqual((codigo, out), (0, "No hay ejecuciones en marcha.\n"))
        self.assertIn("no se han podido comprobar", err)

    def test_las_a_reintentar_se_dicen_aunque_ls_falle(self):
        self.ejecucion(watcher=status.watcher_info(self.pid_muerto()))
        self.sbx.respond("rm", code=1, stderr="error: boom")
        self.sbx.respond("ls", code=1, stderr="error: boom")
        codigo, _, err = self.list()
        self.assertEqual(codigo, 0)
        self.assertIn("no se han podido comprobar los restos", err)
        self.assertIn("sigue en el registro", err)

    def test_la_cli_sale_con_0(self):
        self.sbx.respond("ls", code=1, stderr="boom")
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(cli.main(["list"]), 0)


class Formato(unittest.TestCase):
    def test_format_started(self):
        with unittest.mock.patch.dict(os.environ, {"TZ": "CET-1"}):
            time.tzset()
            try:
                self.assertEqual(listing.format_started("2026-12-12T10:00:00Z", "2026-12-12T10:00:45Z"),
                                 "2026-12-12 11:00:00 (hace 45 s)")
                self.assertEqual(listing.format_started("2026-12-12T10:00:00Z", "2026-12-12T09:00:00Z"),
                                 "2026-12-12 11:00:00 (hace 0 s)")  # reloj hacia atrás: nunca negativo
                self.assertEqual(listing.format_started("2026-12-12T10:00:00Z", None), "2026-12-12 11:00:00")
                self.assertEqual(listing.format_started("raro", NOW), "raro")
                self.assertEqual(listing.format_started("", NOW), "?")
            finally:
                time.tzset()


if __name__ == "__main__":
    unittest.main()
