"""`run --then-prompt`: un segundo prompt en la misma VM, si el primero acaba bien (execution.py, runner.py y result.py)."""

import io
import os
import signal
import subprocess
import sys
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import test_result
import test_signals

from agent_sandbox import execution, human, output, questions, result as result_mod, runner, sbx, status

CLAUDE = "claude -p"
PREGUNTA = [{"question": "¿Qué BD uso?", "header": "BD", "multiSelect": False,
             "options": [{"label": "H2", "description": ""}, {"label": "PostgreSQL", "description": ""}]}]
CAMPOS_PROMPT = ["status", "duration_ms", "final_message", "models", "tokens", "cost_usd"]
USAGE = {"input_tokens": 10, "output_tokens": 40, "cache_read_input_tokens": 30, "cache_creation_input_tokens": 20,
         "output_tokens_details": {"thinking_tokens": 5}}
A_MEDIAS = [{"say": "sigo aquí"}, {"sleep": 120, "say": "nunca llega"}]


def tokens(n):
    """Los del claude falso, `n` veces."""
    return {"input": 10 * n, "output": 40 * n, "cache_read": 30 * n, "cache_write": 20 * n, "reasoning": 5 * n}


def llamadas_claude(fake):
    return [c for c in fake.calls("exec") if c.exec and "claude" in c.exec["argv"] and "-p" in c.exec["argv"]]


def primero(fake, steps=(), **opciones):
    """El guion del primer `claude -p` (el del segundo se añade detrás)."""
    opciones.setdefault("result", {"result": "Primero hecho."})
    fake.exec_script(match=CLAUDE, times=1, claude=dict(opciones, steps=list(steps), session_id="sesion-1"))


class ThenPromptTest(test_result.RunBase):
    def setUp(self):
        super().setUp()
        patch = unittest.mock.patch.object(human, "default_reader", return_value=None)
        patch.start()
        self.addCleanup(patch.stop)

    def segundo(self, steps=(), **opciones):
        opciones.setdefault("result", {"result": "Segundo hecho."})
        self.fake.claude(match=CLAUDE, steps=steps, session_id="sesion-2", **opciones)

    def lanzar_dos(self, *extra):
        return self.lanzar("--then-prompt", "y ahora repara", "--model", "haiku", *extra)

    def progreso(self):
        with open(self.res("progress.log"), encoding="utf-8") as f:
            return f.read().splitlines()

    def solo_el_primero(self, r):
        """Se lanzó solo el primero, acabó bien y el gasto de arriba es el suyo."""
        self.assertEqual([(p["status"], p["cost_usd"]) for p in r["prompts"]], [("completed", 0.01)])
        self.assertEqual((r["cost_usd"], r["tokens"]), (0.01, tokens(1)))
        self.assertEqual(len(llamadas_claude(self.fake)), 1)
        self.sin_vm()

    def test_los_dos_bien_en_la_misma_vm_con_conversaciones_distintas(self):
        primero(self.fake, [{"say": "uno"}])
        self.segundo([{"say": "dos"}])
        self.assertEqual(self.lanzar_dos("--timeout", "600"), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["error"], r["session_id"]), ("completed", None, "sesion-2"))
        self.assertEqual(r["final_message"], "Segundo hecho.")
        self.assertEqual([list(p) for p in r["prompts"]], [CAMPOS_PROMPT] * 2)
        self.assertEqual([(p["status"], p["final_message"]) for p in r["prompts"]],
                         [("completed", "Primero hecho."), ("completed", "Segundo hecho.")])
        for p in r["prompts"]:
            self.assertEqual((p["tokens"], p["cost_usd"]), (tokens(1), 0.01))
            self.assertEqual(p["models"], {"haiku": {"tokens": tokens(1), "cost_usd": 0.01}})
        self.assertLessEqual(sum(p["duration_ms"] for p in r["prompts"]), r["duration_ms"] + 1)
        self.assertEqual((r["tokens"], r["cost_usd"]), (tokens(2), 0.02))
        self.assertEqual(r["models"], {"haiku": {"tokens": tokens(2), "cost_usd": 0.02}})
        self.assertEqual((r["models_used"], r["turns"]), (["haiku"], 2))

        uno, dos = llamadas_claude(self.fake)
        self.assertEqual(uno.exec["sandbox"], dos.exec["sandbox"])
        self.assertEqual(len(self.fake.calls("create")), 1)
        self.assertEqual([c.stdin_messages()[0]["message"]["content"] for c in (uno, dos)], ["haz algo", "y ahora repara"])
        argv_uno, argv_dos = uno.exec["argv"], dos.exec["argv"]
        for argv in (argv_uno, argv_dos):
            self.assertIn("AGENT_KIT_SITIO=sandbox", argv)
        t = argv_uno.index("timeout") + 1
        self.assertLessEqual(int(argv_dos[t]), int(argv_uno[t]))  # lo que queda, no otro tanto
        self.assertEqual(argv_uno[t + 1:], argv_dos[t + 1:])  # el mismo modelo y sin --resume
        # El primero acabó del todo antes de lanzar el segundo, y no hizo falta matarlo.
        self.assertEqual(uno.returncode, 0)
        self.assertFalse([c for c in self.fake.calls("exec") if "pkill" in " ".join(c.exec["argv"])])

        lineas = self.progreso()
        corte = next(i for i, l in enumerate(lineas) if l.endswith("[main] Segundo prompt (--then-prompt): y ahora repara"))
        self.assertTrue(any(l.endswith("uno") for l in lineas[:corte]))
        self.assertTrue(any(l.endswith("dos") for l in lineas[corte:]))
        self.assertIn("Primero hecho.", self.stdout)
        self.assertIn("Segundo hecho.", self.stdout)
        self.assertIn("Coste: 0.0200 USD", self.stdout)
        self.sin_vm()

    def test_sin_la_opcion_prompts_lleva_uno(self):
        self.segundo()
        self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual(len(r["prompts"]), 1)
        for campo in ("status", "final_message", "models", "tokens", "cost_usd"):
            self.assertEqual(r["prompts"][0][campo], r[campo], campo)
        self.assertEqual(len(llamadas_claude(self.fake)), 1)

    def test_si_el_primero_falla_no_se_lanza_el_segundo(self):
        for resultado, estado, codigo in (
            ({"subtype": "error_during_execution", "is_error": True, "result": "se rompió"}, "failed", 1),
            ({"is_error": True, "api_error": "usage_limit_reached", "result": "You've hit your limit"}, "quota_exhausted", 7),
        ):
            with self.subTest(estado=estado):
                self.out = os.path.join(self.root, estado)
                self.fake.clear_exec()
                antes = len(llamadas_claude(self.fake))
                self.fake.claude(match=CLAUDE, steps=[], result=resultado)
                self.assertEqual(self.lanzar_dos(), codigo, self.stderr)
                r = self.resultado()
                self.assertEqual((r["status"], [p["status"] for p in r["prompts"]]), (estado, [estado]))
                self.assertEqual(r["cost_usd"], 0.01)
                self.assertEqual(len(llamadas_claude(self.fake)) - antes, 1)
                self.assertFalse(any("Segundo prompt" in l for l in self.progreso()))
                self.sin_vm()

    def test_falla_el_segundo(self):
        primero(self.fake)
        self.segundo(result={"subtype": "error_during_execution", "is_error": True, "result": "se rompió"})
        self.assertEqual(self.lanzar_dos(), 1)
        r = self.resultado()
        self.assertEqual((r["status"], r["final_message"], r["cost_usd"]), ("failed", "se rompió", 0.02))
        self.assertEqual([p["status"] for p in r["prompts"]], ["completed", "failed"])

    def test_si_no_se_sabe_el_gasto_del_segundo_la_suma_es_null(self):
        primero(self.fake)
        self.segundo(no_result=True, wait_eof=False)
        self.assertEqual(self.lanzar_dos(), 1)
        r = self.resultado()
        for campo in ("tokens", "cost_usd", "models", "models_used", "turns", "duration_api_ms", "final_message"):
            self.assertIsNone(r[campo], campo)
        self.assertEqual([p["cost_usd"] for p in r["prompts"]], [0.01, None])
        self.assertIn("Primero hecho.", self.stdout)

    def test_timeout_en_el_segundo_cuenta_desde_el_principio(self):
        primero(self.fake, [{"sleep": 1.5, "say": "uno"}])
        self.segundo(A_MEDIAS)
        ex = execution.Execution(self.ctx(timeout_s=3, then_prompt="repara"), terminal=io.StringIO())
        ex.host_limit_s = 3
        self.assertEqual(self.correr(ex), 3)
        r = self.resultado()
        self.assertEqual([p["status"] for p in r["prompts"]], ["completed", "timeout"])
        self.assertEqual((r["prompts"][0]["cost_usd"], r["cost_usd"]), (0.01, None))
        self.assertLess(r["duration_ms"], 10000)
        self.assertLess(r["prompts"][1]["duration_ms"], 2500)

    def test_una_pregunta_en_cada_uno(self):
        orden = os.path.join(self.root, "a.py")
        with open(orden, "w", encoding="utf-8") as f:
            f.write("import json,sys\nq=json.load(sys.stdin)\n"
                    "print(json.dumps({'answers':[{'question':q['questions'][0]['question'],'selected':['H2']}]}))\n")
        primero(self.fake, [{"ask": PREGUNTA}])
        self.segundo([{"ask": PREGUNTA}, {"say": "Uso H2."}])
        self.assertEqual(self.lanzar_dos("--answerer", "%s %s" % (sys.executable, orden)), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["questions"]), ("completed", 2))
        self.assertGreater(r["waiting_ms"], 0)
        for numero in ("001", "002"):
            self.assertEqual(questions.read_answer(
                self.res("questions"), numero, questions.read_question(self.res("questions"), numero)).state, questions.VALID)
        corte = next(i for i, l in enumerate(self.progreso()) if "Segundo prompt" in l)
        self.assertTrue(any("✓ Respuesta 002 (answerer): H2" in l for l in self.progreso()[corte:]))

    def test_una_parada_entre_los_dos_no_lanza_el_segundo(self):
        primero(self.fake)
        self.segundo()
        ex = execution.Execution(self.ctx(then_prompt="repara"), terminal=io.StringIO())
        original = ex._new_runner

        def nuevo(**extra):
            if extra:  # el primero ya ha acabado y el segundo aún no existe
                ex._on_signal(signal.SIGHUP, None)
            return original(**extra)

        with unittest.mock.patch.object(ex, "_new_runner", nuevo), unittest.mock.patch.object(ex, "_tell"):
            self.assertEqual(self.correr(ex), 4)
        r = self.resultado()
        self.assertEqual((r["status"], r["error"], r["final_message"]), ("stopped", "Parado (SIGHUP).", "Primero hecho."))
        self.solo_el_primero(r)

    def test_no_se_puede_lanzar_el_segundo(self):
        primero(self.fake)
        self.segundo()
        lanzar, veces = sbx.exec, []

        def exec_(*a, **kw):
            veces.append(a)
            if len(veces) == 2:
                raise sbx.SbxError("sbx no está")
            return lanzar(*a, **kw)

        with unittest.mock.patch.object(sbx, "exec", exec_):
            self.assertEqual(self.lanzar_dos(), 5)
        r = self.resultado()
        self.assertEqual((r["status"], r["error"]), ("infra_error", "Error de sbx: sbx no está"))
        self.solo_el_primero(r)

    def primero_que_no_acaba(self, codigo_pkill):
        """El primero da su `result` pero su proceso no termina: el runner mata el `sbx exec`."""
        self.fake.exec_script(match="pkill -KILL -x claude", code=codigo_pkill)
        primero(self.fake, [
            {"emit": {"type": "result", "subtype": "success", "is_error": False, "result": "Primero hecho.",
                      "total_cost_usd": 0.01, "usage": USAGE}},
            {"sleep": 60, "say": "nunca llega"},
        ])
        self.segundo()
        ex = execution.Execution(self.ctx(then_prompt="repara"), terminal=io.StringIO(), runner_kwargs={"exit_grace_s": 1})
        return self.correr(ex)

    def test_si_hubo_que_matar_al_primero_se_cierra_su_claude_antes_del_segundo(self):
        self.assertEqual(self.primero_que_no_acaba(0), 0)
        self.assertEqual([p["status"] for p in self.resultado()["prompts"]], ["completed", "completed"])
        ordenes = [" ".join(c.exec["argv"]) for c in self.fake.calls("exec")]
        de_claude = [i for i, o in enumerate(ordenes) if CLAUDE in o]
        cierre = next(i for i, o in enumerate(ordenes) if "pkill -KILL -x claude" in o)
        self.assertTrue(de_claude[0] < cierre < de_claude[1], ordenes)

    def test_si_no_se_puede_cerrar_el_claude_del_primero_no_se_lanza_el_segundo(self):
        self.assertEqual(self.primero_que_no_acaba(1), 5)
        self.solo_el_primero(self.resultado())


class SumaTest(unittest.TestCase):
    """La suma del gasto de los prompts en `build_result`."""

    def construir(self, *resultados):
        prompts = [result_mod.PromptRun(runner.RunOutcome(result=r), 5, "completed") for r in resultados]
        ctx = unittest.mock.Mock(agent="claude", model=None, project="/p", terminal=False)
        return result_mod.build_result(ctx, estado="completed", error=None, started_at="a", finished_at="b", duration_ms=9,
                                       outcome=prompts[-1].outcome if prompts else None, prompts=prompts)

    def test_modelos_distintos_y_un_dato_que_falta(self):
        r = self.construir(
            {"total_cost_usd": 0.5, "usage": {"input_tokens": 1, "output_tokens": 2},
             "modelUsage": {"a": {"inputTokens": 1, "costUSD": 0.5}, "b": {"inputTokens": 4}}},
            {"total_cost_usd": 0, "usage": {"input_tokens": 3}, "modelUsage": {"a": {"inputTokens": 3, "costUSD": 0}}},
        )
        self.assertEqual((r["cost_usd"], r["tokens"]["input"], r["tokens"]["output"]), (0.5, 4, None))
        self.assertEqual({m: (u["tokens"]["input"], u["cost_usd"]) for m, u in r["models"].items()},
                         {"a": (4, 0.5), "b": (4, None)})

    def test_sin_ningun_prompt_lanzado(self):
        r = self.construir()
        self.assertEqual((r["prompts"], r["cost_usd"], r["tokens"], r["models"]), ([], None, None, None))


class PararElSegundoTest(test_signals.SubprocesoBase):
    """Señales de verdad, y `stop`, durante el segundo prompt."""

    def setUp(self):
        super().setUp()
        primero(self.fake)
        self.fake.claude(match=CLAUDE, steps=A_MEDIAS, session_id="sesion-2")
        self.lanzar("--then-prompt", "repara")
        self.esperar(self.segundo_en_marcha, "el segundo prompt da su primera línea")

    def segundo_en_marcha(self):
        try:
            with open(self.res("progress.log"), encoding="utf-8") as f:
                return "sigo aquí" in f.read()
        except OSError:
            return False

    def comprobar(self, senal):
        self.assertEqual(self.terminar(), 4, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["error"], r["session_id"]), ("stopped", "Parado (%s)." % senal, "sesion-2"))
        self.assertEqual([(p["status"], p["final_message"], p["cost_usd"]) for p in r["prompts"]],
                         [("completed", "Primero hecho.", 0.01), ("stopped", None, None)])
        self.assertEqual((r["cost_usd"], r["tokens"]), (None, None))
        self.assertEqual(output.read_json(self.res("status.json"))["state"], status.STOPPED)
        self.sin_vm()

    def test_sigint(self):
        self.proc.send_signal(signal.SIGINT)
        self.comprobar("SIGINT")

    def test_sighup(self):
        self.proc.send_signal(signal.SIGHUP)
        self.proc.send_signal(signal.SIGHUP)
        self.comprobar("SIGHUP")

    def test_stop(self):
        parar = subprocess.run([sys.executable, "-m", "agent_sandbox", "stop", self.out], capture_output=True, text=True,
                               env=dict(os.environ, PYTHONPATH=_path.LIB), timeout=60)
        self.assertEqual(parar.returncode, 0, parar.stderr)
        self.comprobar("SIGTERM")


if __name__ == "__main__":
    unittest.main()
