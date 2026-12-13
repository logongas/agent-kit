"""`stop <dir>` (stopping.py): parar una ejecución desde otra terminal, sin sandboxes ni VM de verdad.

En proceso, con entradas y `status.json` escritos por el test, el sbx falso y vigilantes que son procesos
reales (un script de python que contesta al SIGTERM como queramos); y, al final, un `run` de verdad con un claude
falso lento al que se le lanza `stop` (SIGTERM real al vigilante). Todo con un `XDG_STATE_HOME` temporal.
"""

import contextlib
import io
import json
import os
import signal
import subprocess
import sys
import tempfile
import textwrap
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx
from test_reporting import Base, NOW, SANDBOX, START

from agent_sandbox import cli, output, registry, result as result_mod, status, stopping

PLANTILLA = "docker.io/library/agent-sandbox"
CLAUDE = "claude -p"
RAPIDO = dict(wait_s=0.4, poll_s=0.02, nudge_s=0.4, settle_s=0.5)  # los tiempos de `stop` para los tests


class StopBase(Base):
    def setUp(self):
        super().setUp()
        # Red de seguridad: si un test deja de parchear `os.kill` y el vigilante es este proceso, el SIGTERM no
        # mata al corredor de tests.
        self.recibidas = []
        previo = signal.signal(signal.SIGTERM, lambda signum, frame: self.recibidas.append(signum))
        self.addCleanup(signal.signal, signal.SIGTERM, previo)

    def parar(self, ctx_o_ruta, **tiempos):
        ruta = getattr(ctx_o_ruta, "output", ctx_o_ruta)
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err):
            codigo = stopping.stop_run(ruta, stdout=out, stderr=err, **{**RAPIDO, **tiempos})
        return codigo, out.getvalue(), err.getvalue()

    def vigilante(self, cuerpo, *, ruta_result=None, esperar_listo=True):
        """Un proceso de verdad que hace de vigilante. `cuerpo` es el código de su manejador de SIGTERM (sobre
        `signum`; puede usar `RESULT`, la ruta de `result.json`, y `LOG`, un fichero de marcas); sin él, el proceso
        no cambia el manejador. Devuelve `(proc, watcher_info)`."""
        listo = os.path.join(self.root, "listo-%d" % len(self.vivos))
        self.log = os.path.join(self.root, "senales-%d" % len(self.vivos))
        codigo = textwrap.dedent(
            """
            import json, os, signal, sys, time
            RESULT = %r
            LOG = %r

            def marcar(signum):
                with open(LOG, "a") as f:
                    f.write("%%d\\n" %% signum)

            def manejador(signum, frame):
                marcar(signum)
            %s

            signal.signal(signal.SIGTERM, manejador)
            open(%r, "w").close()
            time.sleep(120)
            """
        ) % (ruta_result or "", self.log, textwrap.indent(textwrap.dedent(cuerpo), "    "), listo)
        proc = subprocess.Popen([sys.executable, "-c", codigo])
        self.vivos.append(proc)
        if esperar_listo:
            fin = time.monotonic() + 20
            while not os.path.exists(listo) and time.monotonic() < fin:
                time.sleep(0.02)
            self.assertTrue(os.path.exists(listo), "el vigilante falso no arrancó")
        return proc, status.watcher_info(proc.pid)

    def senales(self):
        try:
            with open(self.log, encoding="utf-8") as f:
                return [int(x) for x in f.read().split()]
        except OSError:
            return []

    def estado(self, ctx):
        return output.read_json(ctx.path(output.STATUS))["state"]

    def resultado(self, ctx):
        return output.read_json(ctx.path(output.RESULT))

    def sin_vm(self):
        self.assertEqual(self.sbx.sandbox_names(), [])

    def sin_entradas(self):
        self.assertEqual(registry.load_entries(), [])


class NoEsUnaEjecucion(StopBase):
    def assertUso(self, ruta):
        with self.assertRaises(cli.UsageError) as cm:
            stopping.stop_run(ruta, stdout=io.StringIO(), stderr=io.StringIO())
        self.assertIn("no es una carpeta de resultados de agent-sandbox", str(cm.exception))

    def test_carpeta_que_no_existe(self):
        self.assertUso(os.path.join(self.root, "nada"))

    def test_sin_status_json(self):
        self.assertUso(self.root)

    def test_por_la_cli_sale_con_2_y_no_toca_nada(self):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.assertEqual(cli.main(["stop", self.root]), 2)
        self.assertIn("no es una carpeta de resultados", err.getvalue())
        self.assertEqual(self.sbx.calls(), [])

    def test_sin_argumento_sale_con_2(self):
        with contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as cm:
                cli.main(["stop"])
        self.assertEqual(cm.exception.code, 2)


class YaHabiaAcabado(StopBase):
    def comprobar_intacta(self, ctx, antes):
        despues = {n: self.bytes(ctx.path(n)) for n in antes}
        self.assertEqual(antes, despues)
        self.assertEqual(self.sbx.calls(), [])  # ni un `sbx rm`

    def snapshot(self, ctx):
        return {n: self.bytes(ctx.path(n)) for n in (output.STATUS, output.RESULT) if os.path.exists(ctx.path(n))}

    def test_completed(self):
        ctx = self.acabada("completed")
        antes = self.snapshot(ctx)
        codigo, out, err = self.parar(ctx)
        self.assertEqual((codigo, err), (0, ""))
        self.assertIn("ya había acabado", out)
        self.assertIn("estado completed, código de salida 0", out)
        self.assertIn("No se ha tocado nada", out)
        self.comprobar_intacta(ctx, antes)

    def test_failed_dice_su_codigo_pero_sale_con_0(self):
        ctx = self.acabada("failed")
        codigo, out, _ = self.parar(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("estado failed, código de salida 1", out)

    def test_ya_parada(self):
        ctx = self.acabada("stopped")
        codigo, out, _ = self.parar(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("ya había acabado: estado stopped, código de salida 4", out)

    def test_aunque_siga_en_el_registro_no_se_toca(self):
        # El vigilante acaba de escribir result.json y aún no ha quitado su entrada.
        ctx, entry = self.ejecucion(status.RUNNING, watcher={"pid": self.pid_muerto(), "pid_start": 1})
        result_mod.write_result(ctx, result_mod.build_result(
            ctx, estado="completed", error=None, started_at=START, finished_at=NOW, duration_ms=1000))
        codigo, out, _ = self.parar(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("ya había acabado", out)
        self.assertEqual([e.output for e in registry.load_entries()], [ctx.output])
        self.assertEqual(self.sbx.sandbox_names(), [SANDBOX])

    def test_status_final_sin_result_json_avisa(self):
        ctx, _ = self.ejecucion("failed", registrada=False)
        antes = self.snapshot(ctx)
        codigo, out, err = self.parar(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("Aviso: la ejecución ha acabado (failed) pero no hay result.json", err)
        self.assertIn("estado failed", out)
        self.comprobar_intacta(ctx, antes)

    def test_result_json_roto_con_status_final(self):
        ctx, _ = self.ejecucion("completed", registrada=False)
        with open(ctx.path(output.RESULT), "w") as f:
            f.write("{roto")
        codigo, out, err = self.parar(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("result.json no se puede leer", err)
        self.assertEqual(self.bytes(ctx.path(output.RESULT)), b"{roto")

    def test_la_cli_sale_con_0(self):
        ctx = self.acabada("completed")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(cli.main(["stop", ctx.output]), 0)
        self.assertIn("ya había acabado", out.getvalue())


class SinVigilante(StopBase):
    """No hay a quién mandar la parada: se limpia como huérfana, pero con `stopped`, sin señalar a nadie."""

    def setUp(self):
        super().setUp()
        patch = unittest.mock.patch.object(os, "kill", side_effect=AssertionError("no se debe señalar a nadie"))
        self.kill = patch.start()
        self.addCleanup(patch.stop)

    def comprobar_parada(self, ctx, codigo, out):
        self.assertEqual(codigo, 0)
        self.assertIn("La ejecución ha quedado parada: estado stopped, código de salida 4.", out)
        r = self.resultado(ctx)
        self.assertEqual((r["status"], r["exit_code"]), ("stopped", 4))
        self.assertIn("Parada con «stop»", r["error"])
        self.assertIn("Último estado conocido: running", r["error"])
        self.assertEqual(self.estado(ctx), "stopped")
        self.assertIsNone(output.read_json(ctx.path(output.STATUS))["pending_question"])
        self.sin_vm()
        self.sin_entradas()
        self.kill.assert_not_called()

    def test_vigilante_muerto_en_el_registro(self):
        ctx, entry = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 1})
        codigo, out, err = self.parar(ctx)
        self.comprobar_parada(ctx, codigo, out)
        self.assertIn("su vigilante (pid %d) ya no vive" % entry.pid, out)
        self.assertEqual(err, "")

    def test_pid_reutilizado_no_se_senala(self):
        # El pid existe, pero es otro proceso: su inicio no es el apuntado.
        info = self.proceso_vivo()
        ctx, _ = self.ejecucion(watcher={"pid": info["pid"], "pid_start": info["pid_start"] + 1000})
        codigo, out, _ = self.parar(ctx)
        self.comprobar_parada(ctx, codigo, out)
        self.assertIsNone(self.vivos[-1].poll())  # sigue vivo: no se le mandó nada

    def test_con_la_vm_y_sus_reglas_de_red(self):
        ctx, _ = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 1})
        self.sbx.add_rule(SANDBOX, "allow", "**")
        self.parar(ctx)
        self.sin_vm()
        self.assertEqual([r for r in self.sbx.rules() if r["applies_to"].startswith("sandbox:")], [])

    def test_sin_vm_todavia(self):
        ctx, _ = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 1}, sandbox=None)
        codigo, out, _ = self.parar(ctx)
        self.assertEqual(codigo, 0)
        self.assertEqual(self.resultado(ctx)["status"], "stopped")
        self.assertEqual(self.sbx.calls("rm"), [])

    def test_sin_entrada_con_vigilante_de_otra_maquina(self):
        proc, info = self.vigilante("pass")
        ctx, _ = self.ejecucion(watcher=info, registrada=False, host="otro-equipo")
        codigo, out, _ = self.parar(ctx)
        self.comprobar_parada(ctx, codigo, out)
        self.assertIn("su vigilante es de otra máquina (otro-equipo)", out)
        self.assertIn("otra máquina", self.resultado(ctx)["error"])
        self.assertIsNone(proc.poll())

    def test_sin_entrada_con_vigilante_que_ya_no_vive(self):
        ctx, _ = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 1}, registrada=False)
        codigo, out, _ = self.parar(ctx)
        self.comprobar_parada(ctx, codigo, out)
        self.assertIn("no está en el registro y su vigilante", out)

    def test_sin_entrada_y_sin_pid_start_en_status_no_se_confirma(self):
        proc, info = self.vigilante("pass")
        ctx, _ = self.ejecucion(watcher={"pid": info["pid"], "pid_start": None}, registrada=False)
        codigo, out, _ = self.parar(ctx)
        self.comprobar_parada(ctx, codigo, out)
        self.assertIn("no trae el inicio de su vigilante", out)
        self.assertIsNone(proc.poll())

    def test_sin_entrada_y_sin_vigilante_en_status(self):
        ctx, _ = self.ejecucion(registrada=False)
        data = output.read_json(ctx.path(output.STATUS))
        data["watcher"] = None
        output.write_json_atomic(ctx.path(output.STATUS), data)
        codigo, out, _ = self.parar(ctx)
        self.comprobar_parada(ctx, codigo, out)
        self.assertIn("status.json no dice quién la vigila", out)

    def test_si_no_se_puede_borrar_la_vm_sale_con_5_y_deja_la_entrada(self):
        self.sbx.respond("rm", code=1, stderr="error: boom")
        ctx, entry = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 1})
        codigo, out, err = self.parar(ctx)
        self.assertEqual(codigo, 5)
        self.assertIn("no se ha podido borrar su VM", err)
        self.assertIn("sbx rm --force %s" % SANDBOX, err)
        self.assertEqual(self.resultado(ctx)["status"], "stopped")  # ya está cerrada
        self.assertEqual(self.estado(ctx), "stopped")
        self.assertEqual([e.output for e in registry.load_entries()], [ctx.output])  # se reintentará

    def test_waiting_answer_deja_la_pregunta_sin_contestar_y_pending_a_null(self):
        ctx, _ = self.ejecucion(status.WAITING_ANSWER, pregunta="001", watcher={"pid": self.pid_muerto(), "pid_start": 1})
        self.pregunta(ctx)
        codigo, out, _ = self.parar(ctx)
        self.assertEqual(codigo, 0)
        self.assertEqual(self.resultado(ctx)["status"], "stopped")
        self.assertEqual(self.resultado(ctx)["questions"], 1)
        self.assertIn("waiting_answer", self.resultado(ctx)["error"])
        self.assertIsNone(output.read_json(ctx.path(output.STATUS))["pending_question"])

    def test_otra_ejecucion_en_el_registro_no_se_toca(self):
        ctx, _ = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 1})
        otra, otra_entry = self.ejecucion(watcher={"pid": self.pid_muerto(), "pid_start": 1},
                                         sandbox="agent-sandbox-otro-aaaaaa", proyecto=os.path.join(self.root, "otro"))
        self.parar(ctx)
        self.assertEqual([e.output for e in registry.load_entries()], [otra.output])  # solo la que se para
        self.assertFalse(os.path.exists(otra.path(output.RESULT)))
        self.assertEqual(self.sbx.sandbox_names(), ["agent-sandbox-otro-aaaaaa"])


class ConVigilanteVivo(StopBase):
    """Hay a quién mandar SIGTERM: solo a ese pid, y se espera a `result.json`."""

    # Un vigilante que contesta como el de verdad: deja result.json con stopped (4) y sale.
    ESCRIBE_STOPPED = """
        with open(RESULT, "w") as f:
            json.dump({"schema_version": 1, "status": "stopped", "exit_code": 4}, f)
        sys.exit(4)
    """

    def test_manda_sigterm_a_ese_pid_y_espera_a_result_json(self):
        ctx, _ = self.ejecucion(status.RUNNING)
        proc, info = self.vigilante(self.ESCRIBE_STOPPED, ruta_result=ctx.path(output.RESULT))
        self.registrar(ctx, info)
        with unittest.mock.patch.object(os, "killpg", side_effect=AssertionError("no al grupo")):
            codigo, out, err = self.parar(ctx, wait_s=20)
        self.assertEqual((codigo, err), (0, ""))
        self.assertIn("Mandado SIGTERM al vigilante (pid %d)" % info["pid"], out)
        self.assertIn("La ejecución ha quedado parada: estado stopped, código de salida 4.", out)
        self.assertEqual(self.senales(), [signal.SIGTERM])
        self.assertEqual(proc.wait(timeout=20), 4)
        # El `result.json` es el del vigilante: `stop` no lo pisa (si murió dejando su entrada, la limpia después).
        self.assertEqual(self.resultado(ctx), {"schema_version": 1, "status": "stopped", "exit_code": 4})
        self.assertEqual(self.recibidas, [])  # y este proceso no recibió nada

    def registrar(self, ctx, info):
        """Pone a `info` como el vigilante de la entrada del registro (y de status.json)."""
        entry = registry.find_entry(ctx.output)
        entry.watcher = {"pid": info["pid"], "pid_start": info["pid_start"]}
        registry._write_entry(entry)
        data = output.read_json(ctx.path(output.STATUS))
        data["watcher"] = dict(info, host=data["watcher"]["host"])
        output.write_json_atomic(ctx.path(output.STATUS), data)

    def test_solo_se_manda_a_un_pid(self):
        ctx, _ = self.ejecucion(status.RUNNING)
        proc, info = self.vigilante(self.ESCRIBE_STOPPED, ruta_result=ctx.path(output.RESULT))
        self.registrar(ctx, info)
        with unittest.mock.patch.object(os, "kill", wraps=os.kill) as kill:
            self.parar(ctx, wait_s=20)
        # Solo SIGTERM, solo al pid del vigilante (las demás llamadas de `kill` son comprobaciones con señal 0).
        envios = [c.args for c in kill.call_args_list if c.args[1] != 0]
        self.assertEqual(envios, [(info["pid"], signal.SIGTERM)])

    def test_sin_entrada_usa_el_pid_de_status_json_si_es_de_esta_maquina_y_vive(self):
        ctx, _ = self.ejecucion(status.RUNNING, registrada=False)
        proc, info = self.vigilante(self.ESCRIBE_STOPPED, ruta_result=ctx.path(output.RESULT))
        self.registrar_solo_status(ctx, info)
        codigo, out, _ = self.parar(ctx, wait_s=20)
        self.assertEqual(codigo, 0)
        self.assertEqual(self.senales(), [signal.SIGTERM])
        self.assertIn("estado stopped, código de salida 4", out)

    def registrar_solo_status(self, ctx, info):
        data = output.read_json(ctx.path(output.STATUS))
        data["watcher"] = dict(info, host=data["watcher"]["host"])
        output.write_json_atomic(ctx.path(output.STATUS), data)

    def test_el_vigilante_acaba_con_otro_estado(self):
        ctx, _ = self.ejecucion(status.RUNNING)
        proc, info = self.vigilante(
            """
            with open(RESULT, "w") as f:
                json.dump({"schema_version": 1, "status": "completed", "exit_code": 0}, f)
            sys.exit(0)
            """, ruta_result=ctx.path(output.RESULT))
        self.registrar(ctx, info)
        codigo, out, _ = self.parar(ctx, wait_s=20)
        self.assertEqual(codigo, 0)
        self.assertIn("ya estaba acabando cuando llegó la parada: estado completed, código de salida 0", out)

    def test_si_muere_sin_escribir_result_json_se_limpia_con_stopped(self):
        ctx, _ = self.ejecucion(status.RUNNING)
        proc, info = self.vigilante("sys.exit(1)")
        self.registrar(ctx, info)
        codigo, out, err = self.parar(ctx, wait_s=20)
        self.assertEqual(codigo, 0, err)
        self.assertIn("murió sin dejar result.json", out)
        r = self.resultado(ctx)
        self.assertEqual((r["status"], r["exit_code"]), ("stopped", 4))
        self.assertIn("murió sin acabarla", r["error"])
        self.assertEqual(self.estado(ctx), "stopped")
        self.sin_vm()
        self.sin_entradas()

    def test_si_muere_sin_result_json_y_no_se_borra_la_vm_sale_con_5(self):
        self.sbx.respond("rm", code=1, stderr="error: boom")
        ctx, _ = self.ejecucion(status.RUNNING)
        proc, info = self.vigilante("sys.exit(1)")
        self.registrar(ctx, info)
        codigo, _, err = self.parar(ctx, wait_s=20)
        self.assertEqual(codigo, 5)
        self.assertIn("no se ha podido borrar su VM", err)
        self.assertEqual(len(registry.load_entries()), 1)

    def test_el_que_no_responde_no_se_mata_y_se_limpia_con_stopped(self):
        ctx, _ = self.ejecucion(status.RUNNING)
        proc, info = self.vigilante("pass")  # solo anota las señales: nunca acaba
        self.registrar(ctx, info)
        codigo, out, err = self.parar(ctx)
        self.assertEqual(codigo, 0, err)
        # SIGTERM al empezar y un segundo SIGTERM pasada la espera; nada más (ni SIGKILL).
        self.assertEqual(self.senales(), [signal.SIGTERM, signal.SIGTERM])
        self.assertIsNone(proc.poll())  # sigue vivo
        self.assertIn("segundo SIGTERM", err)
        self.assertIn("sigue vivo pero no responde: no se mata", err)
        self.assertIn("La ejecución ha quedado parada: estado stopped", out)
        r = self.resultado(ctx)
        self.assertEqual((r["status"], r["exit_code"]), ("stopped", 4))
        self.assertIn("no respondió al SIGTERM", r["error"])
        self.assertEqual(self.estado(ctx), "stopped")
        self.sin_vm()
        self.sin_entradas()

    def test_si_result_json_aparece_en_el_ultimo_momento_no_se_pisa(self):
        # Pasada la espera y justo antes de limpiar, el vigilante lo escribe: vale el suyo.
        ctx, _ = self.ejecucion(status.RUNNING)
        proc, info = self.vigilante("pass")
        self.registrar(ctx, info)
        original = stopping._wait_for_result

        def escribe_y_se_rinde(*a, **kw):
            result_mod.write_result(ctx, result_mod.build_result(
                ctx, estado="stopped", error="Parado (SIGTERM).", started_at=START, finished_at=NOW, duration_ms=5))
            return "unresponsive"

        with unittest.mock.patch.object(stopping, "_wait_for_result", escribe_y_se_rinde):
            codigo, out, _ = self.parar(ctx)
        self.assertEqual(codigo, 0)
        self.assertEqual(self.resultado(ctx)["error"], "Parado (SIGTERM).")
        self.assertIn("La ejecución ha quedado parada", out)

    def test_permiso_denegado_sale_con_1_sin_tocar_nada(self):
        ctx, entry = self.ejecucion(status.RUNNING)  # su vigilante es este proceso, vivo
        antes = self.bytes(ctx.path(output.STATUS))
        with unittest.mock.patch.object(os, "kill", side_effect=PermissionError):
            codigo, _, err = self.parar(ctx)
        self.assertEqual(codigo, 1)
        self.assertIn("es de otro usuario", err)
        self.assertEqual(self.bytes(ctx.path(output.STATUS)), antes)
        self.assertEqual(self.sbx.sandbox_names(), [SANDBOX])
        self.assertEqual(len(registry.load_entries()), 1)

    def test_el_vigilante_muere_justo_antes_de_mandarle_la_señal(self):
        ctx, _ = self.ejecucion(status.RUNNING)
        with unittest.mock.patch.object(os, "kill", side_effect=ProcessLookupError):
            codigo, out, _ = self.parar(ctx)
        self.assertEqual(codigo, 0)
        self.assertIn("ya no vive", out)
        self.assertEqual(self.resultado(ctx)["status"], "stopped")
        self.sin_vm()

    def test_ctrl_c_esperando_deja_de_esperar_y_sale_con_1(self):
        ctx, _ = self.ejecucion(status.RUNNING)
        with unittest.mock.patch.object(os, "kill"), \
                unittest.mock.patch.object(stopping, "_wait_for_result", side_effect=KeyboardInterrupt):
            codigo, _, err = self.parar(ctx)
        self.assertEqual(codigo, 1)
        self.assertIn("Dejo de esperar", err)
        self.assertIn("status %s" % ctx.output, err)
        self.assertEqual(self.sbx.sandbox_names(), [SANDBOX])  # no se ha borrado nada

    def test_cli_main_sale_con_0(self):
        ctx, _ = self.ejecucion(status.RUNNING, watcher={"pid": self.pid_muerto(), "pid_start": 1})
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(cli.main(["stop", ctx.output]), 0)
        self.assertIn("ha quedado parada", out.getvalue())


class ProcesosTest(unittest.TestCase):
    """Un `run` de verdad (un subproceso, con un claude falso lento) y `stop` desde fuera."""

    def setUp(self):
        self.fake = fakesbx.FakeSbx(self)
        self.fake.add_template(PLANTILLA)
        self.fake.projects_tar({"-p/s.jsonl": "{}"})
        self.fake.claude(match=CLAUDE, steps=[{"say": "hola"}, {"sleep": 120, "say": "nunca llega"}], session_id="1e7d7157")
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.proyecto = os.path.join(self.root, "proyecto")
        os.makedirs(self.proyecto)
        self.out = os.path.join(self.root, "res")
        home = os.path.join(self.root, "home")
        os.makedirs(home)
        patch = unittest.mock.patch.dict(os.environ, {"HOME": home})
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

    def env(self):
        env = dict(os.environ)
        env["PYTHONPATH"] = _path.LIB
        return env

    def lanzar_run(self):
        self._logs = [open(os.path.join(self.root, n), "w+", encoding="utf-8") for n in ("stdout", "stderr")]
        self.proc = subprocess.Popen(
            [sys.executable, "-m", "agent_sandbox", "run", "--output", self.out, "--prompt", "haz algo",
             "--project", self.proyecto],
            env=self.env(), stdin=subprocess.DEVNULL, stdout=self._logs[0], stderr=self._logs[1],
        )

    def salida(self, i):
        self._logs[i].flush()
        with open(self._logs[i].name, encoding="utf-8") as f:
            return f.read()

    def esperar_agente(self):
        fin = time.monotonic() + 40
        while time.monotonic() < fin:
            try:
                with open(os.path.join(self.out, "progress.log"), encoding="utf-8") as f:
                    if "hola" in f.read():
                        return
            except OSError:
                pass
            if self.proc.poll() is not None:
                break
            time.sleep(0.05)
        self.fail("el agente no dio su primera línea; stdout=%r stderr=%r" % (self.salida(0), self.salida(1)))

    def stop(self):
        return subprocess.run([sys.executable, "-m", "agent_sandbox", "stop", self.out], env=self.env(),
                              capture_output=True, text=True, timeout=90, stdin=subprocess.DEVNULL)

    def test_stop_hace_que_el_run_acabe_stopped_y_no_queda_vm(self):
        self.lanzar_run()
        self.esperar_agente()
        (entrada,) = registry.load_entries()
        self.assertEqual(entrada.pid, self.proc.pid)
        self.assertEqual(len(self.fake.sandbox_names()), 1)
        t0 = time.monotonic()
        r = self.stop()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("Mandado SIGTERM al vigilante (pid %d)" % self.proc.pid, r.stdout)
        self.assertIn("La ejecución ha quedado parada: estado stopped, código de salida 4.", r.stdout)
        self.assertLess(time.monotonic() - t0, 60)
        # El mismo `run` sale con 4 por el SIGTERM de stop.
        self.assertEqual(self.proc.wait(timeout=30), 4, self.salida(1))
        resultado = output.read_json(os.path.join(self.out, "result.json"))
        self.assertEqual((resultado["status"], resultado["exit_code"]), ("stopped", 4))
        self.assertEqual(resultado["error"], "Parado (SIGTERM).")
        self.assertEqual(output.read_json(os.path.join(self.out, "status.json"))["state"], "stopped")
        self.assertTrue(os.path.isfile(os.path.join(self.out, "transcript.jsonl")))  # recogió, como con Ctrl+C
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual([r for r in self.fake.rules() if r["applies_to"].startswith("sandbox:")], [])
        self.assertEqual(registry.load_entries(), [])
        # Una segunda parada ya no tiene nada que hacer.
        r2 = self.stop()
        self.assertEqual(r2.returncode, 0, r2.stderr)
        self.assertIn("ya había acabado: estado stopped, código de salida 4", r2.stdout)

    def test_run_con_sigkill_y_stop_limpia_con_stopped(self):
        self.lanzar_run()
        self.esperar_agente()
        # Matar al vigilante deja huérfano a su «claude falso» (`sbx exec` va en su propia sesión): se limpia al acabar.
        self.addCleanup(fakesbx.kill_pids, fakesbx.descendants(self.proc.pid))
        self.proc.kill()
        self.proc.wait()
        r = self.stop()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("ya no vive", r.stdout)
        resultado = output.read_json(os.path.join(self.out, "result.json"))
        self.assertEqual((resultado["status"], resultado["exit_code"]), ("stopped", 4))
        self.assertEqual(output.read_json(os.path.join(self.out, "status.json"))["state"], "stopped")
        self.assertEqual(self.fake.sandbox_names(), [])
        self.assertEqual(registry.load_entries(), [])


if __name__ == "__main__":
    unittest.main()
