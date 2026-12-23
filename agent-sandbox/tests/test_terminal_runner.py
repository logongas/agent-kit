"""El vigilante de `run --terminal` (terminal_runner.py), con el sbx falso.

Con el sbx falso no hay tty: el `sbx exec -it` falso hereda lo que haya y los guiones llevan `read_stdin=False` para
que no se quede leyendo (`FakeSbx.terminal_claude`). Aquí van la orden que se lanza, el `RunOutcome`, la parada
(`request_stop`: `terminate()` y, si no basta, `kill()`) y lo que `Execution` recoge después (conversación, transcript y
`changes.patch`). Las señales de verdad (SIGINT, SIGTERM y `stop` a un `run --terminal`) están en `test_signals.py`.
"""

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
from test_result import Base, FalsaVm, RunBase

from agent_sandbox import execution, output, runner, status as status_mod, terminal_runner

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
            ["env", "-u", "GH_TOKEN", "claude", "--dangerously-skip-permissions", "--model", "haiku", "haz algo"],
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
        self.comprobar(b"haz algo", None, self.BASE + ["haz algo"])

    def test_con_prompt_y_con_modelo(self):
        self.comprobar(b"haz algo", "haiku", self.BASE + ["--model", "haiku", "haz algo"])

    def test_el_prompt_es_un_unico_argumento(self):
        texto = "uno 'dos' \"tres\"\ncuatro $HOME"
        self.comprobar(texto.encode(), None, self.BASE + [texto])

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
        self.assertEqual(self.exec_argv()[-3:], ["--model", "haiku", "Responde solo: HOLA"])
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
        for campo in ("final_message", "structured_output", "result_subtype", "is_error", "cost_usd", "turns"):
            self.assertIsNone(r[campo], campo)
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

    def test_on_signal_en_fase_run_llega_al_terminal_runner(self):
        # El manejador de Execution no sabe qué vigilante hay: llama a `request_stop` del que tenga.
        ex = execution.Execution(self.ctx(), terminal=io.StringIO())
        ex._tell = lambda texto: None
        ex.runner = ex._new_runner()
        ex.phase = execution.RUN
        ex._on_signal(execution.signal.SIGTERM, None)
        self.assertTrue(ex.runner.stop_requested)
        self.assertEqual(ex.runner._stop_detail, "SIGTERM")


if __name__ == "__main__":
    unittest.main()
