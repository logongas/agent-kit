"""El vigilante de `run --terminal` (terminal_runner.py), con el sbx falso.

Con el sbx falso no hay tty: el `sbx exec -it` falso hereda lo que haya y los guiones llevan `read_stdin=False` para
que no se quede leyendo (`FakeSbx.terminal_claude`). Aquí van la orden que se lanza, el `RunOutcome`, la parada
(`request_stop`: `terminate()` y, si no basta, `kill()`) y lo que `Execution` recoge después (conversación, transcript y
`changes.patch`). Las señales de verdad (SIGINT, SIGTERM y `stop` a un `run --terminal`) están en `test_signals.py`.
"""

import contextlib
import io
import json
import os
import shutil
import stat
import sys
import tempfile
import textwrap
import threading
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx
from test_result import Base, FalsaVm, RunBase, linea_asistente, linea_cost, tokens

from agent_sandbox import claude_metrics, execution, output, runner, status as status_mod, terminal_runner

ESPERA_S = 20


def mensaje(texto, ts):
    """Un mensaje de la persona en la conversación nativa de Claude (`origin.kind` `human`, como en el TUI)."""
    return {"type": "user", "timestamp": ts, "origin": {"kind": "human"}, "message": {"role": "user", "content": texto}}


def respuesta(texto, ts):
    return {
        "type": "assistant", "timestamp": ts,
        "message": {"model": "claude-haiku-5-5", "role": "assistant", "content": [{"type": "text", "text": texto}]},
    }


CONVERSACION = {
    "-proyecto/5a1c0de0.jsonl": "".join(json.dumps(linea) + "\n" for linea in [
        mensaje("Responde solo: HOLA", "2026-12-20T10:00:00.000Z"),
        respuesta("HOLA", "2026-12-20T10:00:01.000Z"),
        mensaje("Ahora responde solo: ADIOS", "2026-12-20T10:00:05.000Z"),
        respuesta("ADIOS", "2026-12-20T10:00:06.000Z"),
    ]),
}


class TerminalBase(Base):
    def setUp(self):
        super().setUp()
        self.terminal = io.StringIO()

    def ctx(self, **kw):
        kw.setdefault("terminal", True)
        if kw.get("prompt", b"") is None:
            kw.setdefault("prompt_source", None)
        return super().ctx(**kw)

    def runner(self, ctx=None, **kw):
        ctx = ctx or self.ctx()
        st = status_mod.Status(ctx, FalsaVm.name)
        return terminal_runner.TerminalRunner(ctx, FalsaVm, st, terminal=self.terminal, **kw)

    def exec_argv(self):
        call = self.fake.terminal_call()
        self.assertIsNotNone(call, "no se lanzó el claude sin -p")
        return call.exec["argv"]


class OrdenTest(TerminalBase):
    def test_build_argv(self):
        self.assertEqual(terminal_runner.build_argv(), ["env", "-u", "GH_TOKEN", "claude", "--dangerously-skip-permissions"])
        self.assertEqual(
            terminal_runner.build_argv("haiku", "haz algo"),
            ["env", "-u", "GH_TOKEN", "claude", "--dangerously-skip-permissions", "--model", "haiku", "--", "haz algo"],
        )

    BASE = ["env", "-u", "GH_TOKEN", "claude", "--dangerously-skip-permissions"]

    def comprobar(self, prompt, modelo, esperado):
        self.fake.terminal_claude()
        outcome = self.runner(self.ctx(prompt=prompt, model=modelo)).run()
        self.assertEqual(outcome.stop, runner.FINISHED)
        self.assertEqual(self.exec_argv(), esperado)

    def test_sin_prompt_ni_modelo(self):
        self.comprobar(None, None, self.BASE)

    def test_sin_prompt_y_con_modelo(self):
        self.comprobar(None, "haiku", self.BASE + ["--model", "haiku"])

    def test_con_prompt_y_sin_modelo(self):
        self.comprobar(b"haz algo", None, self.BASE + ["--", "haz algo"])

    def test_con_prompt_y_con_modelo(self):
        self.comprobar(b"haz algo", "haiku", self.BASE + ["--model", "haiku", "--", "haz algo"])

    def test_un_prompt_que_empieza_por_guion_va_tras_el_separador(self):
        self.comprobar(b"-hola", None, self.BASE + ["--", "-hola"])

    def test_el_prompt_es_un_unico_argumento(self):
        texto = "uno 'dos' \"tres\"\ncuatro $HOME"
        self.comprobar(texto.encode(), None, self.BASE + ["--", texto])

    def test_va_con_sbx_exec_it_en_el_proyecto(self):
        self.fake.terminal_claude()
        self.runner().run()
        call = self.fake.terminal_call()
        self.assertTrue(call.no_input)
        self.assertEqual(call.args[:4], ["exec", "-it", "-w", self.proyecto])
        self.assertEqual(call.exec["workdir"], self.proyecto)
        self.assertTrue(call.exec["interactive"])

    def test_no_lleva_timeout_ni_tareas_en_segundo_plano(self):
        self.fake.terminal_claude()
        self.runner(self.ctx(prompt=b"haz algo", model="haiku")).run()
        call = self.fake.terminal_call()
        self.assertNotIn("timeout", call.exec["argv"])
        self.assertNotIn("CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1", call.exec["argv"])
        self.assertEqual(call.exec["env"], [])
        self.assertNotIn("CLAUDE_CODE_DISABLE_BACKGROUND_TASKS", " ".join(call.argv))

    def test_no_se_lanza_nada_mas_que_ese_exec(self):
        self.fake.terminal_claude()
        self.runner().run()
        self.assertEqual(self.fake.commands(), ["exec"])


class SalidaTest(TerminalBase):
    def test_el_outcome_lleva_el_codigo_y_nada_del_modo_sdk(self):
        self.fake.terminal_claude(code=3)
        outcome = self.runner().run()
        self.assertEqual(outcome.stop, runner.FINISHED)
        self.assertIsNone(outcome.stop_detail)
        self.assertIsNone(outcome.result)
        self.assertIsNone(outcome.init)
        self.assertEqual(outcome.exit_code, 3)
        self.assertFalse(outcome.killed)
        self.assertEqual((outcome.events, outcome.lines, outcome.stderr_tail), (0, 0, []))
        self.assertIsNone(outcome.session_id)
        self.assertGreaterEqual(outcome.elapsed_s, 0)

    def test_sale_con_0(self):
        self.fake.terminal_claude()
        self.assertEqual(self.runner().run().exit_code, 0)

    def test_el_codigo_125_no_lanza_y_llega_al_outcome(self):
        self.fake.terminal_claude(code=125)
        outcome = self.runner().run()
        self.assertEqual((outcome.stop, outcome.exit_code), (runner.FINISHED, 125))

    def test_status_running_y_progress_log_con_el_inicio_y_el_fin(self):
        self.fake.terminal_claude(code=7)
        self.runner().run()
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "running")
        with open(self.res("progress.log"), encoding="utf-8") as f:
            lineas = f.read().splitlines()
        self.assertEqual(len(lineas), 2, lineas)
        self.assertRegex(lineas[0], r"^\d\d:\d\d:\d\d \[main\] Abriendo Claude")
        self.assertRegex(lineas[1], r"^\d\d:\d\d:\d\d \[main\] Claude ha acabado \(código 7\)\.$")
        # Y lo mismo, más el aviso de cómo se sale, en la terminal.
        texto = self.terminal.getvalue()
        for linea in lineas:
            self.assertIn(linea, texto)
        self.assertIn("/exit", texto)
        self.assertIn("Ctrl+C dos veces", texto)
        self.assertLess(texto.index("/exit"), texto.index("Claude ha acabado"))

    def test_el_aviso_va_antes_de_abrir_claude(self):
        antes = []
        original = terminal_runner.sbx.exec_terminal

        def espiar(*a, **kw):
            antes.append(self.terminal.getvalue())
            return original(*a, **kw)

        self.fake.terminal_claude()
        with unittest.mock.patch.object(terminal_runner.sbx, "exec_terminal", espiar):
            self.runner().run()
        self.assertIn("/exit", antes[0])

    def test_sin_terminal_no_escribe_en_ninguna_parte_pero_si_en_el_log(self):
        self.fake.terminal_claude()
        ctx = self.ctx()
        r = terminal_runner.TerminalRunner(ctx, FalsaVm, status_mod.Status(ctx, FalsaVm.name), terminal=None)
        r.run()
        self.assertTrue(os.path.isfile(self.res("progress.log")))

    def test_acepta_los_argumentos_de_los_otros_vigilantes(self):
        self.fake.terminal_claude()
        r = self.runner(host_limit_s=None, exit_grace_s=1, terminal_input=None, answerer_timeout_s=1, question_poll_s=1)
        self.assertIsNone(r.asker)
        self.assertEqual(r.run().stop, runner.FINISHED)

    def test_el_exec_que_no_se_puede_lanzar_es_una_sbxerror_y_deja_el_log_cerrado(self):
        with unittest.mock.patch.dict(os.environ, {"PATH": "/nonexistent"}):
            with self.assertRaises(terminal_runner.sbx.SbxError):
                self.runner().run()
        with open(self.res("progress.log"), encoding="utf-8") as f:
            self.assertEqual(len(f.read().splitlines()), 1)  # solo el inicio

    def test_restaura_la_terminal_al_acabar(self):
        guardado, restaurado = [], []
        self.fake.terminal_claude()
        with unittest.mock.patch.object(terminal_runner, "_save_tty", lambda: guardado.append(1) or ("fd", "attrs")), \
                unittest.mock.patch.object(terminal_runner, "_restore_tty", restaurado.append):
            self.runner().run()
        self.assertEqual((guardado, restaurado), ([1], [("fd", "attrs")]))


class ParadaTest(TerminalBase):
    def lanzar_en_hilo(self, r):
        self.outcome = None

        def correr():
            self.outcome = r.run()

        hilo = threading.Thread(target=correr, daemon=True)
        hilo.start()
        self.addCleanup(hilo.join, ESPERA_S)
        return hilo

    def esperar(self, condicion, descripcion):
        fin = time.monotonic() + ESPERA_S
        while time.monotonic() < fin:
            if condicion():
                return
            time.sleep(0.02)
        self.fail("no pasó «%s»" % descripcion)

    def test_request_stop_termina_el_sbx_exec_y_run_devuelve_stopped(self):
        self.fake.terminal_claude(sleep=120)
        r = self.runner()
        hilo = self.lanzar_en_hilo(r)
        self.esperar(lambda: r.proc is not None and self.fake.terminal_call() is not None, "el exec en marcha")
        t0 = time.monotonic()
        r.request_stop("SIGTERM")
        hilo.join(ESPERA_S)
        self.assertFalse(hilo.is_alive())
        self.assertLess(time.monotonic() - t0, 10)
        self.assertEqual((self.outcome.stop, self.outcome.stop_detail), (runner.STOPPED, "SIGTERM"))
        self.assertTrue(self.outcome.killed)
        self.assertIsNone(self.outcome.exit_code)
        self.assertIsNone(self.outcome.result)
        self.assertIsNotNone(r.proc.popen.poll())  # el sbx exec ya no corre
        self.assertIsNone(self.fake.terminal_call().returncode)  # y lo mataron: no salió con un código
        with open(self.res("progress.log"), encoding="utf-8") as f:
            self.assertRegex(f.read().splitlines()[-1], r"\[main\] Claude parado \(SIGTERM\)\.$")

    def test_la_primera_peticion_es_la_que_vale(self):
        r = self.runner()
        r.request_stop("SIGINT")
        r.request_stop("SIGTERM")
        self.assertTrue(r.stop_requested)
        self.fake.terminal_claude()
        self.assertEqual(r.run().stop_detail, "SIGINT")

    def test_una_parada_pedida_antes_de_run_no_abre_claude(self):
        self.fake.terminal_claude()
        r = self.runner()
        r.request_stop("SIGINT")
        outcome = r.run()
        self.assertEqual((outcome.stop, outcome.stop_detail, outcome.exit_code), (runner.STOPPED, "SIGINT", None))
        self.assertIsNone(self.fake.terminal_call())
        self.assertEqual(self.fake.commands(), [])
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "running")

    def test_request_stop_con_el_sbx_exec_ya_acabado_no_cambia_el_codigo(self):
        self.fake.terminal_claude(code=4)
        r = self.runner()
        outcome = r.run()
        r.request_stop("SIGTERM")  # tarde: no hace nada
        self.assertEqual((outcome.stop, outcome.exit_code), (runner.FINISHED, 4))

    def test_si_terminate_no_basta_se_mata_con_kill(self):
        # Un `sbx` que ignora SIGTERM: a los `kill_grace_s` se le manda SIGKILL.
        carpeta = tempfile.mkdtemp(prefix="sbx-testarudo-")
        self.addCleanup(lambda: shutil.rmtree(carpeta, ignore_errors=True))
        marca = os.path.join(carpeta, "marca")
        guion = os.path.join(carpeta, "sbx")
        with open(guion, "w", encoding="utf-8") as f:
            f.write(textwrap.dedent("""\
                #!%s
                import signal, sys, time
                signal.signal(signal.SIGTERM, lambda *a: open(%r, "a").write("term\\n"))
                open(%r, "a").write("listo\\n")
                time.sleep(120)
                """) % (sys.executable, marca, marca))
        os.chmod(guion, os.stat(guion).st_mode | stat.S_IXUSR)
        r = self.runner(kill_grace_s=0.5)
        with unittest.mock.patch.dict(os.environ, {"PATH": carpeta + os.pathsep + os.environ["PATH"]}):
            hilo = self.lanzar_en_hilo(r)
            self.esperar(lambda: os.path.exists(marca), "el sbx testarudo en marcha")
            time.sleep(0.2)
            r.request_stop("SIGINT")
            hilo.join(ESPERA_S)
        self.assertFalse(hilo.is_alive())
        self.assertEqual(self.outcome.stop, runner.STOPPED)
        self.assertTrue(self.outcome.killed)
        self.assertEqual(r.proc.returncode, -9)
        with open(marca, encoding="utf-8") as f:
            self.assertIn("term", f.read())  # le llegó el SIGTERM antes del SIGKILL

    def test_no_se_mata_al_grupo_de_procesos(self):
        # El sbx exec comparte grupo con el vigilante: parar no puede usar killpg.
        self.fake.terminal_claude(sleep=120)
        r = self.runner()
        with unittest.mock.patch("os.killpg", side_effect=AssertionError("killpg")):
            hilo = self.lanzar_en_hilo(r)
            self.esperar(lambda: r.proc is not None, "el exec en marcha")
            self.assertEqual(os.getpgid(r.proc.pid), os.getpgid(0))
            r.request_stop()
            hilo.join(ESPERA_S)
        self.assertEqual(self.outcome.stop, runner.STOPPED)


class EjecucionTest(RunBase):
    """`Execution` con `--terminal`: el vigilante, la recogida, el transcript y `changes.patch`."""

    def ctx(self, **kw):
        kw.setdefault("terminal", True)
        kw.setdefault("prompt", None)
        kw.setdefault("prompt_source", None)
        return super().ctx(**kw)

    def ejecutar(self, **kw):
        ex = execution.Execution(self.ctx(**kw), terminal=io.StringIO())
        codigo = self.correr(ex)
        return ex, codigo

    def test_new_runner_elige_el_terminal_runner(self):
        ex = execution.Execution(self.ctx(), terminal=io.StringIO())
        self.assertIsInstance(ex._new_runner(), terminal_runner.TerminalRunner)
        ex = execution.Execution(self.ctx(terminal=False, prompt=b"haz algo", prompt_source="argument"), terminal=io.StringIO())
        self.assertIsInstance(ex._new_runner(), runner.Runner)

    def test_recoge_la_conversacion_el_transcript_y_el_patch(self):
        nuevo = os.path.join(self.proyecto, "nuevo.txt")
        self.fake.projects_tar(CONVERSACION)
        self.fake.terminal_claude(writes={nuevo: "nuevo\n"}, code=0)
        ex, codigo = self.ejecutar(prompt=b"Responde solo: HOLA", prompt_source="argument", model="haiku")
        self.assertIsNotNone(ex.outcome)
        self.assertEqual((ex.outcome.stop, ex.outcome.exit_code), (runner.FINISHED, 0))
        self.assertIsNone(ex.asker)
        # La orden, el `tar` de la recogida y el borrado, en ese orden, y la VM ya no está.
        ordenes = []
        for c in self.fake.calls():
            if c.command == "exec":
                ordenes.append("agente" if c.seq == self.fake.terminal_call().seq else "tar" if c.exec["argv"][0] == "tar" else "otra")
            else:
                ordenes.append(c.command)
        self.assertLess(ordenes.index("agente"), ordenes.index("tar"))
        self.assertLess(ordenes.index("tar"), ordenes.index("rm"))
        self.sin_vm()
        self.assertEqual(self.exec_argv()[-4:], ["--model", "haiku", "--", "Responde solo: HOLA"])
        # La conversación recogida y el transcript, sin session_id (la más reciente): lo que tecleó la persona sale.
        self.assertTrue(os.path.isfile(self.res("native", "claude-projects", "-proyecto", "5a1c0de0.jsonl")))
        with open(self.res("transcript.jsonl"), encoding="utf-8") as f:
            eventos = [json.loads(linea) for linea in f if linea.strip()]
        self.assertEqual(
            [(e["type"], e["content"]["text"]) for e in eventos],
            [("user_message", "Responde solo: HOLA"), ("assistant_message", "HOLA"),
             ("user_message", "Ahora responde solo: ADIOS"), ("assistant_message", "ADIOS")],
        )
        # changes.patch con el fichero que escribió «Claude».
        with open(self.res("changes.patch"), encoding="utf-8") as f:
            self.assertIn("nuevo.txt", f.read())
        r = self.resultado()
        self.assertEqual(r["files_changed"], 1)
        self.assertEqual(r["agent_exit_code"], 0)
        self.assertEqual(r["session_id"], "5a1c0de0")
        self.assertEqual({e["session_id"] for e in eventos}, {"5a1c0de0"})
        for campo in ("structured_output", "result_subtype", "is_error", "cost_usd", "tokens"):
            self.assertIsNone(r[campo], campo)
        self.assertEqual((r["final_message"], r["turns"]), ("ADIOS", 2))
        self.assertEqual(r["questions"], 0)
        self.assertFalse(os.path.exists(self.res("prompt.md")))

    def exec_argv(self):
        return self.fake.terminal_call().exec["argv"]

    def test_sin_prompt_el_exec_no_lleva_prompt(self):
        self.fake.projects_tar(CONVERSACION)
        self.fake.terminal_claude()
        self.ejecutar()
        self.assertEqual(self.exec_argv(), ["env", "-u", "GH_TOKEN", "claude", "--dangerously-skip-permissions"])

    def test_un_codigo_de_salida_llega_a_result_json(self):
        self.fake.projects_tar(CONVERSACION)
        self.fake.terminal_claude(code=3)
        ex, codigo = self.ejecutar()
        r = self.resultado()
        self.assertEqual(r["agent_exit_code"], 3)
        self.assertNotEqual(r["status"], "stopped")
        self.assertEqual(os.path.isfile(self.res("transcript.jsonl")), True)

    def test_el_125_es_infra_error(self):
        self.fake.projects_tar(CONVERSACION)
        self.fake.terminal_claude(code=125)
        ex, codigo = self.ejecutar()
        r = self.resultado()
        self.assertEqual((r["status"], r["agent_exit_code"]), ("infra_error", 125))

    def conversacion_cerrada(self):
        lineas = [linea_asistente("m1"), linea_cost(0.0125, 8525, claude_haiku_5_5=(2318, 1052, 689, 200082, 60435, 0.0125))]
        return {"-proyecto/5a1c0de0.jsonl": "".join(json.dumps(l) + "\n" for l in lineas)}

    def test_las_metricas_llegan_a_result_json_y_el_resumen_lleva_el_coste(self):
        self.fake.projects_tar(self.conversacion_cerrada())
        self.fake.terminal_claude()
        self.ejecutar()
        r = self.resultado()
        self.assertEqual(r["cost_usd"], 0.0125)
        self.assertEqual(r["tokens"], tokens(2318, 1052, 200082, 60435, 689))
        self.assertEqual(r["models_used"], ["claude-haiku-5-5"])
        self.assertEqual(r["models"]["claude-haiku-5-5"]["cost_usd"], 0.0125)
        self.assertEqual((r["turns"], r["duration_api_ms"], r["final_message"], r["error"]), (1, 8525, "x", None))
        self.assertIn("Coste: 0.0125 USD", self.stdout)

    def test_un_fallo_al_leer_las_metricas_se_anota_sin_cambiar_el_estado(self):
        self.fake.projects_tar(self.conversacion_cerrada())
        self.fake.terminal_claude()
        with unittest.mock.patch.object(claude_metrics, "read_metrics", side_effect=ValueError("roto")):
            self.ejecutar()
        r = self.resultado()
        self.assertEqual((r["status"], r["cost_usd"], r["tokens"]), ("completed", None, None))
        self.assertIn("roto", r["error"])

    def ordenes_de_la_vm(self):
        return [c.exec["argv"] for c in self.fake.calls() if c.command == "exec"]

    def test_antes_de_recoger_se_cierra_el_claude_que_siga_vivo(self):
        self.fake.projects_tar(self.conversacion_cerrada())
        self.fake.terminal_claude(sleep=120)
        ex = execution.Execution(self.ctx(), terminal=io.StringIO())

        def parar():
            fin = time.monotonic() + ESPERA_S
            while time.monotonic() < fin and self.fake.terminal_call() is None:
                time.sleep(0.02)
            ex.runner.request_stop("SIGTERM")

        hilo = threading.Thread(target=parar, daemon=True)
        hilo.start()
        self.correr(ex)
        hilo.join(ESPERA_S)
        ordenes = self.ordenes_de_la_vm()
        cierre = ordenes.index(execution.CLOSE_CLAUDE_ARGV)
        self.assertLess(cierre, next(n for n, argv in enumerate(ordenes) if argv[0] == "tar"))
        self.assertEqual((self.resultado()["status"], self.resultado()["cost_usd"]), ("stopped", 0.0125))

    def test_si_no_se_puede_cerrar_claude_se_recoge_igual(self):
        self.fake.projects_tar(self.conversacion_cerrada())
        self.fake.terminal_claude()
        self.fake.exec_script(match="pkill -TERM", code=1)
        self.ejecutar()
        r = self.resultado()
        self.assertEqual((r["status"], r["cost_usd"]), ("completed", 0.0125))
        self.assertIn("No se pudo cerrar Claude", r["error"])

    def test_on_signal_en_fase_run_llega_al_terminal_runner(self):
        # El manejador de Execution no sabe qué vigilante hay: llama a `request_stop` del que tenga.
        ex = execution.Execution(self.ctx(), terminal=io.StringIO())
        ex._tell = lambda texto: None
        ex.runner = ex._new_runner()
        ex.phase = execution.RUN
        ex._on_signal(execution.signal.SIGTERM, None)
        self.assertTrue(ex.runner.stop_requested)
        self.assertEqual(ex.runner._stop_detail, "SIGTERM")


MODELO = "opencode/big-pickle"
PASSWORD = "pw-secreto_ABC123"
BASE_TS = 1_700_000_000


def hijos_del_falso():
    return [(p, c) for p, c in fakesbx.descendants(os.getpid()) if "fakes/sbx" in c]


class OpenCodeOrdenTest(unittest.TestCase):
    BASE = ["env", "-u", "GH_TOKEN", "OPENCODE_PASSWORD=pw", "opencode", "--server", "http://127.0.0.1:4096",
            "--session", "ses_1"]

    def test_build_opencode_argv(self):
        self.assertEqual(terminal_runner.build_opencode_argv("pw", "ses_1"), self.BASE)

    def test_el_prompt_va_pegado_en_un_solo_argumento(self):
        for texto in ("haz algo", "-hola", "uno 'dos'\ncuatro $HOME"):
            with self.subTest(texto=texto):
                self.assertEqual(
                    terminal_runner.build_opencode_argv("pw", "ses_1", texto), self.BASE + ["--prompt=" + texto])


class OpenCodeTerminalBase(TerminalBase):
    def ctx(self, **kw):
        kw.setdefault("agent", "opencode")
        kw.setdefault("prompt", None)
        return super().ctx(**kw)

    def runner(self, ctx=None, **kw):
        ctx = ctx or self.ctx()
        st = status_mod.Status(ctx, FalsaVm.name)
        kw.setdefault("password", PASSWORD)
        r = terminal_runner.OpenCodeTerminalRunner(ctx, FalsaVm, st, terminal=self.terminal, poll_s=0.02, **kw)
        self.addCleanup(r.shutdown)
        return r

    def tui(self, **conf):
        self.fake.opencode(tui=conf)

    def leer(self, *partes):
        with open(self.res(*partes), encoding="utf-8") as f:
            return f.read()


class OpenCodeTerminalTest(OpenCodeTerminalBase):
    def test_servidor_sesion_y_tui(self):
        self.tui()
        r = self.runner(self.ctx(model=MODELO, prompt=b"-hola"))
        with unittest.mock.patch.dict(os.environ, {"OPENCODE_API_KEY": "clave-del-host"}):
            outcome = r.run()
        self.assertEqual((outcome.stop, outcome.exit_code, outcome.killed), (runner.FINISHED, 0, False))
        self.assertIsNone(outcome.opencode)  # el estado sale del código de salida
        self.assertEqual(outcome.agent_version, "2.5.1")
        creada = self.fake.opencode_requests("POST", "/api/session")[0]["body"]
        self.assertEqual(creada["model"], {"id": "big-pickle", "providerID": "opencode"})
        self.assertEqual(creada["location"], {"directory": self.proyecto})
        llamada = self.fake.opencode_tui_call()
        self.assertEqual(llamada.args[:4], ["exec", "-it", "-w", self.proyecto])
        self.assertEqual(llamada.exec["argv"], terminal_runner.build_opencode_argv(PASSWORD, r.session_id, "-hola"))
        self.assertEqual(self.fake.opencode_requests("POST", "/prompt"), [])  # el prompt lo manda el TUI
        for call in self.fake.calls():
            self.assertNotIn("clave-del-host", " ".join(call.argv))
        # El servidor sigue vivo para la recogida y `shutdown()` lo para.
        self.assertIsNone(r.server.poll())
        self.assertEqual(r.api.info().status, 200)
        r.shutdown()
        r.shutdown()
        self.assertIsNotNone(r.server.poll())
        self.assertEqual(hijos_del_falso(), [])

    def test_los_textos_nombran_a_opencode_y_dicen_como_salir(self):
        self.tui(code=3)
        outcome = self.runner().run()
        self.assertEqual(outcome.exit_code, 3)
        texto = self.terminal.getvalue()
        for trozo in ("Abriendo OpenCode", "/exit", "Ctrl+D", "stop", "OpenCode ha acabado (código 3)."):
            self.assertIn(trozo, texto)
        self.assertNotIn("Claude", texto)

    def test_la_contrasena_no_queda_en_ningun_fichero_ni_en_la_terminal(self):
        self.fake.opencode(serve_prints_password=True)
        self.runner().run()
        self.assertNotIn(PASSWORD, self.terminal.getvalue())
        self.assertIn("server listening", self.leer("native", "opencode-server.log"))
        for carpeta, _, ficheros in os.walk(self.res()):
            for nombre in ficheros:
                with open(os.path.join(carpeta, nombre), encoding="utf-8") as f:
                    self.assertNotIn(PASSWORD, f.read(), nombre)

    def test_al_salir_se_interrumpe_lo_que_siga_activo(self):
        self.tui(busy=True)
        r = self.runner()
        r.run()
        peticiones = self.fake.opencode_requests("POST", "/interrupt")
        self.assertEqual([p["path"] for p in peticiones], ["/api/session/%s/interrupt" % r.session_id])
        self.assertEqual(r.api.active(), {})

    def test_sin_nada_activo_no_se_interrumpe(self):
        self.tui()
        self.runner().run()
        self.assertEqual(self.fake.opencode_requests("POST", "/interrupt"), [])

    def parar_con_el_tui_abierto(self, r):
        resultado = []
        hilo = threading.Thread(target=lambda: resultado.append(r.run()), daemon=True)
        hilo.start()
        fin = time.monotonic() + ESPERA_S
        while time.monotonic() < fin and self.fake.opencode_tui_call() is None:
            time.sleep(0.02)
        r.request_stop("SIGTERM")
        hilo.join(ESPERA_S)
        self.assertFalse(hilo.is_alive())
        return resultado[0]

    def test_stop_cierra_el_tui_con_pkill_sin_matar_el_exec(self):
        self.tui(sleep=60, busy=True)
        r = self.runner()
        outcome = self.parar_con_el_tui_abierto(r)
        self.assertEqual((outcome.stop, outcome.stop_detail), (runner.STOPPED, "SIGTERM"))
        self.assertEqual((outcome.killed, outcome.exit_code), (False, 143))
        ordenes = [c.exec["argv"] for c in self.fake.calls("exec")]
        self.assertIn(terminal_runner.STOP_OPENCODE_TUI_ARGV, ordenes)
        self.assertNotIn("\x1b", self.terminal.getvalue())
        self.assertEqual(len(self.fake.opencode_requests("POST", "/interrupt")), 1)
        self.assertIsNone(r.server.poll())  # para la recogida

    def test_si_pkill_no_basta_se_mata_el_exec_y_se_arregla_la_terminal(self):
        self.tui(sleep=60, ignore_pkill=True)
        outcome = self.parar_con_el_tui_abierto(self.runner(kill_grace_s=0.5))
        self.assertEqual((outcome.stop, outcome.killed, outcome.exit_code), (runner.STOPPED, True, None))
        self.assertIn(terminal_runner.RESET_TERMINAL, self.terminal.getvalue())

    def test_una_parada_antes_de_abrir_el_tui_no_lo_abre(self):
        self.fake.opencode(start_delay=30)
        r = self.runner()
        hilo = threading.Timer(0.5, r.request_stop, ("SIGINT",))
        hilo.start()
        outcome = r.run()
        self.assertEqual((outcome.stop, outcome.exit_code), (runner.STOPPED, None))
        self.assertIsNone(self.fake.opencode_tui_call())
        r.shutdown()
        self.assertEqual(hijos_del_falso(), [])

    def test_si_algo_falla_se_para_el_servidor(self):
        casos = (
            dict(reject={"POST /api/session": [500, {"_tag": "UnknownError", "message": "boom"}]}),
            dict(serve_exit_after=0.2, start_delay=30),
        )
        for opciones in casos:
            with self.subTest(opciones=list(opciones)):
                self.fake.opencode(**opciones)
                r = self.runner(start_timeout_s=10)
                with self.assertRaises(terminal_runner.opencode.OpenCodeError):
                    r.run()
                self.assertIsNotNone(r.server.poll())
                self.assertIsNone(self.fake.opencode_tui_call())
                self.assertEqual(hijos_del_falso(), [])

    def test_si_falla_con_el_tui_abierto_se_cierran_el_tui_y_el_servidor(self):
        self.tui(sleep=60)
        r = self.runner()

        def fallar():
            if self.fake.opencode_tui_call() is not None:
                raise ValueError("roto")

        r.on_tick = fallar
        with self.assertRaises(ValueError):
            r.run()
        self.assertIsNotNone(r.proc.popen.poll())
        self.assertIsNotNone(r.server.poll())
        self.assertEqual(hijos_del_falso(), [])


class OpenCodeEjecucionTest(RunBase):
    def ejecucion(self, **kw):
        kw.setdefault("terminal", True)
        kw.setdefault("prompt", None)
        kw.setdefault("prompt_source", None)
        return execution.Execution(
            self.ctx(agent="opencode", model=MODELO, **kw), terminal=io.StringIO(), runner_kwargs=dict(poll_s=0.02))

    def test_new_runner_elige_el_de_opencode(self):
        self.assertIsInstance(self.ejecucion()._new_runner(), terminal_runner.OpenCodeTerminalRunner)

    def test_run_completo_con_el_servidor_vivo_al_recoger(self):
        nuevo = os.path.join(self.proyecto, "nuevo.txt")
        self.fake.opencode(tui={"writes": {nuevo: "nuevo\n"}})
        ex = self.ejecucion()
        visto = {}
        original = execution.Execution._collect_opencode

        def recoger(ex_):
            visto["vivo"] = ex_.agent_runner.server.poll() is None
            visto["sesion"] = ex_.agent_runner.session_id
            return original(ex_)

        with unittest.mock.patch.object(execution.Execution, "_collect_opencode", recoger):
            self.assertEqual(self.correr(ex), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["agent_exit_code"], r["error"]), ("completed", 0, None))
        self.assertEqual((r["agent"], r["agent_version"], r["terminal"], r["files_changed"]), ("opencode", "2.5.1", True, 1))
        self.assertEqual(visto["vivo"], True)
        self.assertEqual(r["session_id"], visto["sesion"])
        self.assertNotIn("pkill", [c.exec["argv"][0] for c in self.fake.calls("exec")])  # nada de Claude ni del TUI
        self.assertIsNotNone(ex.agent_runner.server.poll())
        self.sin_vm()
        self.assertEqual(hijos_del_falso(), [])

    def test_un_codigo_de_salida_es_failed_nombrando_a_opencode(self):
        self.fake.opencode(tui={"code": 3})
        self.assertEqual(self.correr(self.ejecucion()), 1, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["agent_exit_code"]), ("failed", 3))
        self.assertIn("OpenCode acabó con el código 3.", r["error"])

    def test_stop_para_el_tui_recoge_y_borra_la_vm(self):
        self.fake.opencode(tui={"sleep": 60})
        ex = self.ejecucion()

        def parar():
            fin = time.monotonic() + ESPERA_S
            while time.monotonic() < fin and self.fake.opencode_tui_call() is None:
                time.sleep(0.02)
            ex.runner.request_stop("SIGTERM")

        hilo = threading.Thread(target=parar, daemon=True)
        hilo.start()
        self.assertEqual(self.correr(ex), 4, self.stderr)
        hilo.join(ESPERA_S)
        self.assertEqual(self.resultado()["status"], "stopped")
        self.assertIsNotNone(ex.agent_runner.server.poll())
        self.sin_vm()
        self.assertEqual(hijos_del_falso(), [])


class OpenCodeRecogidaTest(RunBase):
    """`Execution` con `--terminal` y OpenCode: todas las sesiones de la VM en `native/`, `transcript.jsonl` y las
    métricas de `result.json`. Las sesiones se ponen en el OpenCode falso como si las hubiera abierto la persona en el
    TUI (tras salir de él y antes de recoger)."""

    MODELO_2 = {"id": "mimo", "providerID": "opencode"}

    def ejecutar(self, sesiones=None, codigo=0, **opciones):
        """Un `run --terminal` en el que, al ir a recoger, el falso tiene las `sesiones` (una función que recibe la
        sesión creada por la API y devuelve las demás) además de la inicial."""
        self.fake.opencode(**opciones)
        ex = execution.Execution(
            self.ctx(agent="opencode", model=MODELO, terminal=True, prompt=None, prompt_source=None),
            terminal=io.StringIO(), runner_kwargs=dict(poll_s=0.02))
        original = execution.Execution._collect_opencode

        def recoger(ex_):
            if sesiones is not None:
                inicial = ex_.agent_runner.session_id
                with self.fake_store() as oc:
                    sesiones(oc["sessions"], oc["sessions"][inicial])
            return original(ex_)

        with unittest.mock.patch.object(execution.Execution, "_collect_opencode", recoger):
            self.assertEqual(self.correr(ex), codigo, self.stderr)
        self.ex = ex
        self.inicial = ex.agent_runner.session_id
        return self.resultado()

    @contextlib.contextmanager
    def fake_store(self):
        with open(os.path.join(self.fake.dir, "state.json"), encoding="utf-8") as f:
            estado = json.load(f)
        yield estado["opencode"]
        with open(os.path.join(self.fake.dir, "state.json"), "w", encoding="utf-8") as f:
            json.dump(estado, f)

    def eventos(self):
        with open(self.res("transcript.jsonl"), encoding="utf-8") as f:
            return [json.loads(linea) for linea in f]

    def textos(self):
        return [(e["session_id"], e["content"]["text"]) for e in self.eventos() if "text" in e["content"]]

    def native(self):
        return sorted(n for n in os.listdir(self.res("native")) if n.startswith("opencode-export"))

    def sin_numeros(self, r, *campos):
        for campo in campos:
            self.assertIsNone(r[campo], campo)

    def test_una_sesion(self):
        def llenar(todas, inicial):
            conversar(inicial, 100, "hola", "HOLA")

        r = self.ejecutar(llenar)
        self.assertEqual((r["status"], r["error"], r["session_id"]), ("completed", None, self.inicial))
        self.assertEqual((r["final_message"], r["turns"], r["subagents"], r["cost_usd"]), ("HOLA", 1, 0, 0.5))
        self.assertEqual(r["tokens"], {"input": 7, "output": 3, "cache_read": 2, "cache_write": 1, "reasoning": 0})
        self.assertEqual(r["models"], {MODELO: {"tokens": r["tokens"], "cost_usd": 0.5}})
        self.assertEqual(r["models_used"], [MODELO])
        self.assertEqual(r["duration_api_ms"], 1000)
        self.assertEqual(self.textos(), [(self.inicial, "hola"), (self.inicial, "HOLA")])
        self.assertEqual(self.native(), ["opencode-export.json"])

    def test_varias_sesiones_con_una_copia_y_una_compactacion(self):
        def llenar(todas, inicial):
            conversar(inicial, 100, "uno", "UNO")
            otra = sesion(todas, "ses_b", 200, model=self.MODELO_2)
            conversar(otra, 210, "dos", "DOS")
            copia = sesion(todas, "ses_c", 300, fork={"sessionID": inicial["id"]})
            copia["messages"] = [dict(m, id="copia_" + m["id"]) for m in inicial["messages"]]
            conversar(copia, 310, "tres", "TRES")
            mensaje(inicial, "compaction", 320, model=dict(inicial["model"]), cost=0.1, tokens=TOKENS_OC)
            # La última es la del mensaje del asistente más reciente, no la última abierta.
            conversar(otra, 400, "cuatro", "CUATRO")

        r = self.ejecutar(llenar)
        self.assertEqual((r["error"], r["session_id"], r["final_message"], r["turns"]), (None, "ses_b", "CUATRO", 4))
        self.assertEqual(r["cost_usd"], 2.0)  # el `cost` de las tres sesiones
        self.assertEqual(r["tokens"]["input"], 28)
        self.assertEqual(r["models_used"], [MODELO, "opencode/mimo"])
        self.assertEqual(r["models"][MODELO]["tokens"]["input"], 21)  # UNO, TRES y la compactación; no la copia
        self.assertEqual(r["models"]["opencode/mimo"]["cost_usd"], 1.0)
        self.assertEqual(self.textos(), [
            (self.inicial, "uno"), (self.inicial, "UNO"), ("ses_b", "dos"), ("ses_b", "DOS"), ("ses_c", "tres"),
            ("ses_c", "TRES"), ("ses_b", "cuatro"), ("ses_b", "CUATRO")])
        self.assertEqual([e["seq"] for e in self.eventos()], list(range(1, 9)))
        self.assertEqual(self.native(), ["opencode-export-ses_b.json", "opencode-export-ses_c.json", "opencode-export.json"])

    def test_con_subagentes(self):
        def llenar(todas, inicial):
            conversar(inicial, 100, "uno", "UNO")
            otra = sesion(todas, "ses_b", 200)
            conversar(otra, 210, "dos", "DOS")
            hija = sesion(todas, "ses_h", 220, parent="ses_b")
            conversar(hija, 221, "tarea", "HECHA")

        r = self.ejecutar(llenar, page_size=1)
        self.assertEqual((r["error"], r["subagents"], r["turns"], r["cost_usd"]), (None, 1, 2, 1.5))
        self.assertEqual((r["session_id"], r["final_message"]), ("ses_b", "DOS"))
        self.assertEqual(r["tokens"]["input"], 21)
        self.assertEqual(r["duration_api_ms"], 3000)
        hija = [e for e in self.eventos() if e["source"] == "subagent:ses_h"]
        self.assertEqual([e["type"] for e in hija],
                         ["subagent_start", "user_message", "assistant_message", "subagent_end"])
        self.assertEqual({e["session_id"] for e in hija}, {"ses_b"})

    def test_sin_ningun_mensaje(self):
        r = self.ejecutar(lambda todas, inicial: sesion(todas, "ses_b", 200))
        self.assertEqual((r["status"], r["error"], r["final_message"], r["turns"]), ("completed", None, None, 0))
        self.assertEqual((r["cost_usd"], r["models"], r["duration_api_ms"]), (0, {}, None))
        self.assertEqual(set(r["tokens"].values()), {0})
        self.assertEqual((r["session_id"], r["tool_calls"], r["subagents"]), (self.inicial, {}, 0))
        self.assertEqual(self.eventos(), [])

    def test_una_sesion_que_no_se_puede_traer(self):
        def llenar(todas, inicial):
            conversar(inicial, 100, "uno", "UNO")
            conversar(sesion(todas, "ses_b", 200), 210, "dos", "DOS")

        r = self.ejecutar(llenar, reject={
            "GET /api/experimental/session/ses_b/export": [500, {"message": "boom"}],
            "GET /api/session/ses_b/message?order=asc": [500, {"message": "boom"}],
        })
        self.assertEqual((r["status"], r["exit_code"]), ("completed", 0))
        self.assertIn("la sesión ses_b", r["error"])
        self.sin_numeros(r, "turns", "models", "models_used", "duration_api_ms")
        self.assertEqual((r["cost_usd"], r["tokens"]["input"]), (1.0, 14))  # eso lo dice la lista de sesiones
        self.assertEqual((r["session_id"], r["final_message"]), (self.inicial, "UNO"))
        self.assertEqual([texto for _, texto in self.textos()], ["uno", "UNO"])

    def test_sin_la_lista_de_sesiones_no_hay_sumas(self):
        r = self.ejecutar(
            lambda todas, inicial: conversar(inicial, 100, "uno", "UNO"),
            reject={"GET /api/session": [500, {"message": "boom"}]})
        self.assertEqual(r["status"], "completed")
        self.assertIn("No se pudo listar las sesiones", r["error"])
        self.sin_numeros(r, "tokens", "cost_usd", "models", "turns", "duration_api_ms")
        self.assertEqual((r["session_id"], r["final_message"]), (self.inicial, "UNO"))

    def test_con_la_api_caida(self):
        def recoger_sin_api(ex_):
            ex_.agent_runner.server.kill()
            ex_.agent_runner.server.wait()
            with unittest.mock.patch.object(
                    ex_.agent_runner.api, "request", side_effect=terminal_runner.opencode.OpenCodeError("caída")):
                original(ex_)

        original = execution.Execution._collect_opencode
        with unittest.mock.patch.object(execution.Execution, "_collect_opencode", recoger_sin_api):
            r = self.ejecutar()
        self.assertEqual((r["status"], r["exit_code"]), ("completed", 0))
        self.assertIn("No se recogió la conversación de OpenCode", r["error"])
        self.sin_numeros(
            r, "tokens", "cost_usd", "models", "turns", "duration_api_ms", "final_message", "session_id", "tool_calls",
            "subagents")
        self.assertFalse(os.path.exists(self.res("transcript.jsonl")))
        self.sin_vm()


TOKENS_OC = {"input": 7, "output": 3, "reasoning": 0, "cache": {"read": 2, "write": 1}}


def sesion(todas, identificador, creada, parent=None, model=None, **extra):
    """Una sesión del OpenCode falso creada `creada` segundos después de empezar."""
    nueva = {
        "id": identificador, "parent": parent, "created": BASE_TS + creada, "create_body": None, "prompt": None,
        "model": model or {"id": "big-pickle", "providerID": "opencode"}, "end_at": None, "outcome": None,
        "error": None, "title_at": None, "child_until": None, "forms": [], "messages": [], "extra": extra,
    }
    todas[identificador] = nueva
    return nueva


def mensaje(s, tipo, cuando, **campos):
    t = BASE_TS + cuando
    s["messages"].append(dict(
        {"id": "msg_%s_%d" % (s["id"], len(s["messages"])), "type": tipo, "time": {"created": int(t * 1000)}, "_at": t},
        **campos))
    return s["messages"][-1]


def conversar(s, cuando, pregunta, texto):
    """Una pregunta y su respuesta, de 1 s y 0.5 USD; la sesión suma lo gastado."""
    mensaje(s, "user", cuando, text=pregunta)
    m = mensaje(s, "assistant", cuando + 1, model=dict(s["model"]), cost=0.5, tokens=TOKENS_OC,
                content=[{"type": "text", "text": texto, "_at": BASE_TS + cuando + 1}])
    m["time"]["streamed"] = m["time"]["created"] + 1000
    extra = s.setdefault("extra", {})
    extra["cost"] = extra.get("cost", 0) + 0.5
    extra["tokens"] = {
        "input": extra.get("tokens", {}).get("input", 0) + 7, "output": 3, "reasoning": 0,
        "cache": {"read": 2, "write": 1}}


if __name__ == "__main__":
    unittest.main()
