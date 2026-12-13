"""`status <dir>` (reporting.py): el estado de una ejecución desde otra terminal, sin sandboxes ni VM de verdad.

Todo con un `XDG_STATE_HOME` temporal (lo pone `FakeSbx`) y el sbx falso para el borrado de las VM huérfanas.
"""

import argparse
import contextlib
import io
import os
import socket
import subprocess
import sys
import tempfile
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx
from test_asking import DOS, PREGUNTA

from agent_sandbox import cli, output, prepare, questions, registry, reporting, result as result_mod, status

START = "2026-12-12T10:00:00Z"
NOW = "2026-12-12T10:03:07Z"
SANDBOX = "agent-sandbox-proyecto-3fa9c1"


def args(**kw):
    base = dict(output=None, prompt="haz algo", prompt_file=None, agent="claude", model=None, timeout=None,
                project=None, answerer=None, wait=None)
    base.update(kw)
    return argparse.Namespace(**base)


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.sbx = fakesbx.FakeSbx(self)  # PATH y XDG_STATE_HOME temporales
        self.proyecto = os.path.join(self.root, "proyecto")
        os.makedirs(self.proyecto)
        os.makedirs(os.path.join(self.root, "otro"))
        self.n = 0
        self.vivos = []
        self.addCleanup(self._matar)

    def _matar(self):
        for p in self.vivos:
            p.kill()
            p.wait()

    def pid_muerto(self):
        proc = subprocess.Popen([sys.executable, "-c", "pass"])
        proc.wait()
        return proc.pid

    def proceso_vivo(self):
        proc = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
        self.vivos.append(proc)
        return status.watcher_info(proc.pid)

    def ejecucion(self, estado=status.RUNNING, *, watcher=None, registrada=True, pregunta=None, sandbox=SANDBOX,
                  host=None, model=None, proyecto=None):
        """Una ejecución con su carpeta de resultados, su `status.json` y (si `registrada`) su entrada, con un
        vigilante vivo (el de este proceso) salvo que se dé otro. Devuelve `(ctx, entry)`."""
        self.n += 1
        salida = os.path.join(self.root, "resultados", "r%d" % self.n)
        ctx = prepare.validate_run(args(output=salida, project=proyecto or self.proyecto, model=model))
        watcher = watcher or status.watcher_info()
        entry = registry.claim(ctx, watcher=watcher, now=START).entry if registrada else None
        prepare.create_run(ctx, now=START)
        st = status.Status(ctx, sandbox, started_at=START, watcher={**watcher, "host": host or socket.gethostname()})
        st.update(estado, pending_question=pregunta)
        if sandbox:
            self.sbx.add_sandbox(sandbox, workspaces=[self.proyecto])
            if entry is not None:
                registry.Claim(entry).set_sandbox(sandbox)
                entry.sandbox = sandbox
        return ctx, entry

    def acabada(self, estado="completed", *, exit_code=None, error=None, **extra):
        """Una ejecución acabada (sin entrada en el registro, como tras un `run`) con su `result.json`."""
        ctx, _ = self.ejecucion(estado, registrada=False)
        datos = result_mod.build_result(
            ctx, estado=estado, error=error, started_at=START, finished_at=NOW, duration_ms=187000,
            files_changed=extra.pop("files_changed", 3),
        )
        datos["cost_usd"] = 1.2345
        datos["models_used"] = ["claude-opus-5-5"]
        if exit_code is not None:
            datos["exit_code"] = exit_code
        datos.update(extra)
        result_mod.write_result(ctx, datos)
        return ctx

    def pregunta(self, ctx, entrada=PREGUNTA):
        return questions.write_question(questions.questions_dir(ctx.output), {"questions": entrada}, "main")

    def status(self, ctx_o_ruta, now=NOW):
        ruta = getattr(ctx_o_ruta, "output", ctx_o_ruta)
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err):  # también lo que avisa la limpieza de las huérfanas
            codigo = reporting.status_run(ruta, stdout=out, stderr=err, now=now)
        return codigo, out.getvalue(), err.getvalue()

    @staticmethod
    def bytes(ruta):
        with open(ruta, "rb") as f:
            return f.read()


class NoEsUnaEjecucion(Base):
    def assertUso(self, ruta):
        with self.assertRaises(cli.UsageError) as cm:
            reporting.status_run(ruta, stdout=io.StringIO(), stderr=io.StringIO())
        self.assertIn("no es una carpeta de resultados de agent-sandbox", str(cm.exception))

    def test_carpeta_que_no_existe(self):
        self.assertUso(os.path.join(self.root, "nada"))

    def test_un_fichero(self):
        ruta = os.path.join(self.root, "f")
        open(ruta, "w").close()
        self.assertUso(ruta)

    def test_sin_status_json(self):
        self.assertUso(self.root)

    def test_status_roto(self):
        with open(os.path.join(self.root, output.STATUS), "w") as f:
            f.write("{roto")
        self.assertUso(self.root)

    def test_por_la_cli_sale_con_2(self):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.assertEqual(cli.main(["status", self.root]), 2)
        self.assertIn("no es una carpeta de resultados", err.getvalue())

    def test_sin_argumento_sale_con_2(self):
        with contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as cm:
                cli.main(["status"])
        self.assertEqual(cm.exception.code, 2)

    def test_no_toca_nada(self):
        reporting_dir = os.path.join(self.root, "x")
        os.makedirs(reporting_dir)
        with self.assertRaises(cli.UsageError):
            reporting.status_run(reporting_dir, stdout=io.StringIO(), stderr=io.StringIO())
        self.assertEqual(os.listdir(reporting_dir), [])


class EnMarcha(Base):
    def test_enseña_el_estado_y_sale_con_0(self):
        ctx, _ = self.ejecucion()
        codigo, out, err = self.status(ctx)
        self.assertEqual(codigo, 0)
        self.assertEqual(err, "")
        self.assertIn("Estado: running (en marcha)", out)
        self.assertIn("Agente: claude", out)
        self.assertIn("Proyecto: %s" % self.proyecto, out)
        self.assertIn("Resultados: %s" % ctx.output, out)
        self.assertIn("Sandbox: %s" % SANDBOX, out)
        self.assertIn("Empezó: %s (hace 3 min 07 s)" % START, out)
        self.assertIn("Vigilante: pid %d" % os.getpid(), out)
        self.assertNotIn("Pregunta", out)
        self.assertNotIn("Coste", out)

    def test_la_cli_sale_con_0(self):
        ctx, _ = self.ejecucion()
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(cli.main(["status", ctx.output]), 0)
        self.assertIn("Estado: running", out.getvalue())

    def test_acepta_una_ruta_con_enlaces(self):
        ctx, _ = self.ejecucion()
        enlace = os.path.join(self.root, "enlace")
        os.symlink(ctx.output, enlace)
        codigo, out, _ = self.status(enlace)
        self.assertEqual(codigo, 0)
        self.assertIn("Resultados: %s" % ctx.output, out)

    def test_no_cambia_nada_si_el_vigilante_vive(self):
        ctx, entry = self.ejecucion()
        antes = (self.bytes(ctx.path(output.STATUS)), [e.output for e in registry.load_entries()])
        self.status(ctx)
        despues = (self.bytes(ctx.path(output.STATUS)), [e.output for e in registry.load_entries()])
        self.assertEqual(antes, despues)
        self.assertEqual(self.sbx.sandbox_names(), [SANDBOX])
        self.assertFalse(os.path.exists(ctx.path(output.RESULT)))

    def test_un_vigilante_de_otro_proceso_vivo(self):
        ctx, _ = self.ejecucion(watcher=self.proceso_vivo())
        codigo, out, err = self.status(ctx)
        self.assertEqual((codigo, err), (0, ""))
        self.assertIn("running", out)

    def test_sin_sandbox_todavia(self):
        ctx, _ = self.ejecucion(sandbox=None)
        codigo, out, _ = self.status(ctx)
        self.assertEqual(codigo, 0)
        self.assertNotIn("Sandbox", out)

    def test_otra_ejecucion_en_el_registro_no_se_toca(self):
        ctx, _ = self.ejecucion()
        otra, otra_entry = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 1}, sandbox="agent-sandbox-otro-aaaaaa",
                                         proyecto=os.path.join(self.root, "otro"))
        self.assertEqual(self.status(ctx)[0], 0)
        self.assertEqual(len(registry.load_entries()), 2)  # solo se limpia la que se mira
        self.assertFalse(os.path.exists(otra.path(output.RESULT)))


class Esperando(Base):
    def test_enseña_la_pregunta_como_answer(self):
        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="001")
        self.pregunta(ctx)
        codigo, out, err = self.status(ctx)
        self.assertEqual((codigo, err), (0, ""))
        self.assertIn("Estado: waiting_answer (esperando una respuesta)", out)
        self.assertIn("Pregunta 001 (main) del agente:", out)
        self.assertIn("[BD] ¿Qué base de datos uso?", out)
        self.assertIn("  1) H2 - En memoria.", out)
        self.assertIn("  2) PostgreSQL - En un contenedor.", out)
        self.assertIn("answer %s" % ctx.output, out)

    def test_varias_preguntas_en_una(self):
        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="001")
        self.pregunta(ctx, DOS)
        out = self.status(ctx)[1]
        self.assertIn("(1 de 2)", out)
        self.assertIn("(2 de 2)", out)
        self.assertIn("[Extras] ¿Qué extras?", out)

    def test_la_misma_pregunta_que_contesta_answer(self):
        from agent_sandbox import human

        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="001")
        p = self.pregunta(ctx, DOS)
        out = self.status(ctx)[1]
        esperado = human.render_header(p) + human.render_question(DOS[0], 1, 2) + human.render_question(DOS[1], 2, 2)
        self.assertIn("\n".join(esperado), out)

    def test_enseña_la_mas_antigua_sin_contestar(self):
        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="002")
        qdir = questions.questions_dir(ctx.output)
        primera = self.pregunta(ctx)
        self.pregunta(ctx, DOS)
        resp = questions.build_answer(primera, [{"question": PREGUNTA[0]["question"], "selected": ["H2"], "text": None}],
                                      questions.FILE)
        questions.publish_answer(qdir, primera["id"], resp, primera)
        out = self.status(ctx)[1]
        self.assertIn("Pregunta 002 (main)", out)
        self.assertNotIn("Pregunta 001", out)

    def test_sin_fichero_de_pregunta_lo_dice_y_sale_con_0(self):
        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="001")
        codigo, out, _ = self.status(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("Pregunta pendiente: 001 (no se encuentra su fichero", out)

    def test_en_marcha_no_enseña_preguntas(self):
        ctx, _ = self.ejecucion()
        self.pregunta(ctx)
        self.assertNotIn("Pregunta", self.status(ctx)[1])


class Acabada(Base):
    def test_resumen_de_result_json_y_su_codigo(self):
        casos = [("completed", 0), ("failed", 1), ("timeout", 3), ("stopped", 4), ("infra_error", 5),
                 ("quota_exhausted", 7)]
        for estado, codigo_esperado in casos:
            with self.subTest(estado=estado):
                ctx = self.acabada(estado)
                codigo, out, err = self.status(ctx)
                self.assertEqual((codigo, err), (codigo_esperado, ""))
                self.assertIn("Estado: %s" % estado, out)
                self.assertIn("Código de salida: %d" % codigo_esperado, out)

    def test_enseña_coste_tiempo_modelo_y_ficheros(self):
        ctx = self.acabada("completed", files_changed=12)
        _, out, _ = self.status(ctx)
        self.assertEqual(out.split("\n")[:4], ["Estado: completed", "Coste: 1.2345 USD", "Tiempo: 3 min 07 s",
                                                "Modelo: claude-opus-5-5"])
        self.assertIn("Ficheros cambiados: 12", out)
        self.assertIn("Agente: claude", out)
        self.assertIn("Proyecto: %s" % self.proyecto, out)
        self.assertIn("Resultados: %s" % ctx.output, out)
        self.assertIn("Empezó: %s" % START, out)
        self.assertIn("Acabó: %s" % NOW, out)
        self.assertNotIn("Error:", out)
        self.assertNotIn("Vigilante", out)
        self.assertNotIn("hace", out)  # una acabada no tiene tiempo transcurrido

    def test_ficheros_cambiados_desconocidos(self):
        ctx = self.acabada("failed", files_changed=None)
        self.assertIn("Ficheros cambiados: ?", self.status(ctx)[1])

    def test_enseña_el_error(self):
        ctx = self.acabada("failed", error="el agente acabó con error: boom")
        self.assertIn("Error: el agente acabó con error: boom", self.status(ctx)[1])

    def test_el_codigo_es_el_exit_code_del_result(self):
        ctx = self.acabada("failed", exit_code=9)
        self.assertEqual(self.status(ctx)[0], 9)

    def test_un_exit_code_que_no_es_entero_usa_el_del_estado(self):
        ctx = self.acabada("timeout", exit_code="x")
        self.assertEqual(self.status(ctx)[0], 3)

    def test_no_la_cambia(self):
        ctx = self.acabada("completed")
        antes = self.bytes(ctx.path(output.RESULT)), self.bytes(ctx.path(output.STATUS))
        self.status(ctx)
        self.assertEqual(antes, (self.bytes(ctx.path(output.RESULT)), self.bytes(ctx.path(output.STATUS))))

    def test_sin_result_json_se_usa_status_json_y_se_avisa(self):
        ctx, _ = self.ejecucion("failed", registrada=False)
        codigo, out, err = self.status(ctx)
        self.assertEqual(codigo, 1)
        self.assertIn("Estado: failed", out)
        self.assertIn("Código de salida: 1", out)
        self.assertIn("Aviso", err)
        self.assertIn("result.json", err)

    def test_con_result_json_roto_se_usa_status_json_y_se_avisa(self):
        for contenido in ("{roto", "[]", '{"status": "raro"}'):
            with self.subTest(contenido=contenido):
                ctx, _ = self.ejecucion("quota_exhausted", registrada=False)
                with open(ctx.path(output.RESULT), "w") as f:
                    f.write(contenido)
                codigo, out, err = self.status(ctx)
                self.assertEqual(codigo, 7)
                self.assertIn("Estado: quota_exhausted", out)
                self.assertIn("result.json", err)

    def test_estado_final_desconocido_sale_con_5(self):
        ctx, _ = self.ejecucion("misterio", registrada=False)  # no es final ni en marcha: no hay entrada
        with unittest.mock.patch.object(reporting, "FINAL_STATES", reporting.FINAL_STATES | {"misterio"}):
            codigo, out, _ = self.status(ctx)
        self.assertEqual(codigo, 5)
        self.assertIn("Estado: misterio", out)

    def test_result_json_manda_si_status_json_va_atrasado(self):
        # El vigilante escribe `result.json` antes que `status.json`: en medio, status sigue en `running`.
        ctx, entry = self.ejecucion(status.RUNNING)
        datos = result_mod.build_result(ctx, estado="completed", error=None, started_at=START, finished_at=NOW,
                                        duration_ms=1000)
        result_mod.write_result(ctx, datos)
        codigo, out, _ = self.status(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("Estado: completed", out)
        self.assertNotIn("running", out)


class Huerfana(Base):
    def test_se_limpia_primero_y_enseña_el_estado_final(self):
        ctx, entry = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 12345})
        codigo, out, err = self.status(ctx)
        self.assertEqual(codigo, 5)
        self.assertIn("Estado: infra_error", out)
        self.assertIn("Código de salida: 5", out)
        self.assertIn("huérfana", out)  # el error de result.json
        self.assertIn("quedó huérfana", err)
        self.assertIn("infra_error", err)
        # Limpiada: VM borrada, entrada quitada, result.json y status.json finales.
        self.assertEqual(self.sbx.sandbox_names(), [])
        self.assertEqual(registry.load_entries(), [])
        self.assertEqual(output.read_json(ctx.path(output.RESULT))["status"], "infra_error")
        self.assertEqual(output.read_json(ctx.path(output.STATUS))["state"], "infra_error")

    def test_pid_reutilizado(self):
        ctx, _ = self.ejecucion(watcher={"pid": os.getpid(), "pid_start": status.proc_start() + 1})
        self.assertEqual(self.status(ctx)[0], 5)
        self.assertEqual(registry.load_entries(), [])

    def test_con_una_pregunta_sin_contestar_no_la_enseña_como_pendiente(self):
        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="001", watcher={"pid": self.pid_muerto(), "pid_start": 1})
        self.pregunta(ctx)
        codigo, out, err = self.status(ctx)
        self.assertEqual(codigo, 5)
        self.assertIn("Estado: infra_error", out)
        self.assertNotIn("Para contestar", out)
        self.assertIn("pregunta 001 sin contestar", out)

    def test_la_segunda_vez_ya_esta_limpia(self):
        ctx, _ = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 1})
        self.status(ctx)
        codigo, out, err = self.status(ctx)
        self.assertEqual((codigo, err), (5, ""))
        self.assertIn("Estado: infra_error", out)

    def test_si_falla_el_borrado_de_la_vm_se_dice_y_se_reintenta(self):
        ctx, entry = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 1})
        self.sbx.respond_seq("rm", [{"code": 1, "stderr": "error: boom"}, {}])
        codigo, out, err = self.status(ctx)
        self.assertEqual(codigo, 5)
        self.assertIn("Estado: infra_error", out)
        self.assertIn("no se ha podido borrar su VM", err)
        self.assertIn(SANDBOX, err)
        self.assertEqual(self.sbx.sandbox_names(), [SANDBOX])
        self.assertEqual([e.output for e in registry.load_entries()], [entry.output])  # retenida
        # La siguiente vez, sbx responde: se borra y la entrada se va.
        codigo, out, err = self.status(ctx)
        self.assertEqual(codigo, 5)
        self.assertEqual(self.sbx.sandbox_names(), [])
        self.assertEqual(registry.load_entries(), [])

    def test_un_result_json_que_ya_existia_no_se_pisa(self):
        ctx, _ = self.ejecucion(status.RUNNING, watcher={"pid": self.pid_muerto(), "pid_start": 1})
        datos = result_mod.build_result(ctx, estado="completed", error=None, started_at=START, finished_at=NOW,
                                        duration_ms=1000)
        result_mod.write_result(ctx, datos)
        escrito = self.bytes(ctx.path(output.RESULT))
        codigo, out, _ = self.status(ctx)
        self.assertEqual(codigo, 0)  # el vigilante murió justo al acabar: vale su estado
        self.assertIn("Estado: completed", out)
        self.assertEqual(self.bytes(ctx.path(output.RESULT)), escrito)


class SinRegistro(Base):
    """`status.json` dice que sigue pero la ejecución no está en el registro de esta máquina."""

    def test_vigilante_muerto_sale_con_5_y_lo_dice(self):
        pid = self.pid_muerto()
        ctx, _ = self.ejecucion(registrada=False, watcher={"pid": pid, "pid_start": 1})
        codigo, out, err = self.status(ctx)
        self.assertEqual(codigo, 5)
        self.assertIn("Estado: running", out)  # no se miente: es lo que dice status.json
        self.assertIn("no está en el registro", err)
        self.assertIn("murió sin acabar", err)
        self.assertIn("pid %d" % pid, err)
        self.assertEqual(self.sbx.sandbox_names(), [SANDBOX])  # sin entrada no se limpia nada

    def test_vigilante_vivo_sale_con_0_y_avisa(self):
        ctx, _ = self.ejecucion(registrada=False, watcher=self.proceso_vivo())
        codigo, out, err = self.status(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("Estado: running", out)
        self.assertIn("no está en el registro", err)
        self.assertIn("no se puede asegurar", err)

    def test_vigilante_de_otra_maquina_sale_con_0_y_avisa(self):
        ctx, _ = self.ejecucion(registrada=False, watcher={"pid": self.pid_muerto(), "pid_start": 1}, host="otra-maquina")
        codigo, out, err = self.status(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("no se puede asegurar", err)

    def test_esperando_enseña_la_pregunta_y_avisa(self):
        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="001", registrada=False, watcher=self.proceso_vivo())
        self.pregunta(ctx)
        codigo, out, err = self.status(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("Pregunta 001 (main)", out)
        self.assertIn("no está en el registro", err)

    def test_si_esta_en_el_registro_no_avisa(self):
        ctx, _ = self.ejecucion()
        self.assertEqual(self.status(ctx)[2], "")


class DespuesDeUnRun(Base):
    def test_status_de_un_run_de_verdad(self):
        self.sbx.add_template("docker.io/library/agent-sandbox")
        self.sbx.projects_tar({"-p/s.jsonl": "{}"})
        self.sbx.claude(match="claude -p", steps=[{"say": "hola"}], result={"result": "ok", "total_cost_usd": 0.5})
        salida = os.path.join(self.root, "res")
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(cli.main(["run", "--output", salida, "--prompt", "haz algo", "--project", self.proyecto]), 0)
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(cli.main(["status", salida]), 0)
        self.assertIn("Estado: completed", out.getvalue())
        self.assertIn("Coste: 0.5000 USD", out.getvalue())
        self.assertIn("Código de salida: 0", out.getvalue())
        self.assertIn("Proyecto: %s" % self.proyecto, out.getvalue())


class Ahora(Base):
    def test_sin_now_usa_la_hora_actual(self):
        ctx, _ = self.ejecucion()
        out, err = io.StringIO(), io.StringIO()
        self.assertEqual(reporting.status_run(ctx.output, stdout=out, stderr=err), 0)
        self.assertRegex(out.getvalue(), r"Empezó: 2026-12-12T10:00:00Z \(hace ")

    def test_started_at_roto_no_rompe(self):
        ctx, _ = self.ejecucion()
        datos = output.read_json(ctx.path(output.STATUS))
        datos["started_at"] = "ayer"
        datos.pop("schema_version")
        output.write_json_atomic(ctx.path(output.STATUS), datos)
        codigo, out, _ = self.status(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("Empezó: ayer\n", out)


if __name__ == "__main__":
    unittest.main()
