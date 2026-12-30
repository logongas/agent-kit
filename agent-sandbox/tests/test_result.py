"""Recoger la conversación, los estados y `result.json` (collect.py, result.py y execution.py)."""

import contextlib
import io
import json
import os
import tarfile
import tempfile
import threading
import unittest
import unittest.mock
import warnings

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx

from agent_sandbox import VERSION, claude_metrics, claude_sessions, cli, collect, execution, output, prepare, result as result_mod, runner, sbx, status

PLANTILLA = "docker.io/library/agent-sandbox"
CLAUDE = "claude -p"

# El orden de los campos de `result.json` (contrato), con `schema_version` delante.
CAMPOS = [
    "schema_version", "status", "exit_code", "agent_exit_code", "error", "started_at", "finished_at",
    "duration_ms", "duration_api_ms", "waiting_ms", "agent", "agent_version", "model_requested",
    "terminal", "models_used", "final_message", "structured_output",
    "result_subtype", "is_error", "agent_duration_ms", "permission_denials",
    "tokens", "cost_usd", "models", "turns", "prompts",
    "questions", "questions_supported", "project", "git_branch", "git_commit", "git_commit_end",
    "commits", "host",
    "executor_version", "sbx_version", "session_id",
]
CONVERSACION = {"-proyecto/1e7d7157.jsonl": '{"type":"user"}\n', "-proyecto/1e7d7157/subagents/agent-a1.jsonl": "{}\n"}


class Base(unittest.TestCase):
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
        patch = unittest.mock.patch.dict(os.environ, {"HOME": home})
        patch.start()
        self.addCleanup(patch.stop)

    def ctx(self, **kw):
        base = dict(
            output=self.out, project=self.proyecto, prompt=b"haz algo", prompt_source="argument",
            prompt_file=None, agent="claude", model=None, timeout_s=None, answerer=None, wait_s=None,
            requested_at="2026-12-12T14:40:35Z",
        )
        base.update(kw)
        ctx = prepare.RunContext(**base)
        os.makedirs(ctx.output, exist_ok=True)
        return ctx

    def res(self, *partes):
        return os.path.join(self.out, *partes)

    def resultado(self):
        return output.read_json(self.res("result.json"))


class FalsaVm:
    name = "agent-sandbox-proyecto-3fa9c1"


# --- extracción segura ---------------------------------------------------------------------------


class SafeExtractTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = os.path.realpath(self.tmp.name)
        self.dest = os.path.join(self.base, "recogida")

    def arbol(self):
        return sorted(
            os.path.relpath(os.path.join(d, f), self.base) for d, _, fs in os.walk(self.base) for f in fs
        )

    def test_extrae_ficheros_y_carpetas(self):
        files, skipped = collect.safe_extract(fakesbx.make_tar(CONVERSACION), self.dest)
        self.assertEqual((files, skipped), (2, []))
        with open(os.path.join(self.dest, "-proyecto", "1e7d7157.jsonl"), encoding="utf-8") as f:
            self.assertEqual(f.read(), '{"type":"user"}\n')
        self.assertTrue(os.path.isfile(os.path.join(self.dest, "-proyecto", "1e7d7157", "subagents", "agent-a1.jsonl")))

    def test_miembros_inseguros_se_saltan_y_no_salen_de_la_carpeta(self):
        malos = [
            {"name": "/tmp/absoluta-as.txt", "data": "x"},
            {"name": "../fuera-as.txt", "data": "x"},
            {"name": "a/../../fuera2-as.txt", "data": "x"},
            {"name": "enlace", "type": "sym", "linkname": "/etc"},
            {"name": "enlace2", "type": "sym", "linkname": "../../.."},
            {"name": "duro", "type": "hard", "linkname": "bueno.jsonl"},
            {"name": "fifo", "type": "fifo"},
            {"name": "enlace/dentro.txt", "data": "x"},  # un fichero «a través» de un enlace que se saltó
        ]
        tar = fakesbx.make_tar({"bueno.jsonl": "ok\n"}, malos)
        files, skipped = collect.safe_extract(tar, self.dest)
        self.assertEqual(files, 2)  # bueno.jsonl y enlace/dentro.txt (que cae en una carpeta normal)
        self.assertEqual(
            sorted(n for n, _ in skipped),
            ["../fuera-as.txt", "/tmp/absoluta-as.txt", "a/../../fuera2-as.txt", "duro", "enlace", "enlace2", "fifo"],
        )
        self.assertFalse(os.path.exists("/tmp/absoluta-as.txt"))
        self.assertEqual(self.arbol(), ["recogida/bueno.jsonl", "recogida/enlace/dentro.txt"])
        self.assertFalse(os.path.islink(os.path.join(self.dest, "enlace")))

    def test_pasar_del_limite_rechaza_el_tar_entero(self):
        with self.assertRaises(ValueError):
            collect.safe_extract(fakesbx.make_tar({"a": "x" * 100}), self.dest, max_bytes=50)
        self.assertEqual(self.arbol(), [])

    def test_no_es_un_tar(self):
        with self.assertRaises(tarfile.TarError):
            collect.safe_extract(b"esto no es un tar" * 100, self.dest)

    def test_usa_el_filtro_data_si_existe(self):
        if not hasattr(tarfile, "data_filter"):
            self.skipTest("este python no tiene tarfile.data_filter")
        tar = fakesbx.make_tar({}, [{"name": "setuid.sh", "data": "x", "mode": 0o4777}])
        collect.safe_extract(tar, self.dest)
        modo = os.stat(os.path.join(self.dest, "setuid.sh")).st_mode & 0o7777
        self.assertEqual(modo & 0o6000, 0)  # el filtro `data` quita setuid/setgid

    def test_sin_filtro_data_tambien_extrae(self):
        with unittest.mock.patch.object(tarfile, "data_filter", create=True, new=None):
            del tarfile.data_filter  # como un python sin el parche
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", DeprecationWarning)
                files, skipped = collect.safe_extract(fakesbx.make_tar(CONVERSACION), self.dest)
        self.assertEqual((files, skipped), (2, []))


class CollectNativeTest(Base):
    def destino(self):
        return os.path.join(self.root, "recogida")

    def test_trae_la_conversacion(self):
        self.fake.projects_tar(CONVERSACION)
        info = collect.collect_native(FalsaVm(), self.destino())
        self.assertIsNone(info.error)
        self.assertEqual(info.files, 2)
        self.assertTrue(os.path.isfile(os.path.join(self.destino(), "-proyecto", "1e7d7157.jsonl")))
        call = self.fake.last_call("exec")
        self.assertEqual(call.exec["argv"], ["tar", "-C", "/home/agent/.claude/projects", "-cf", "-", "."])
        self.assertEqual(call.exec["sandbox"], FalsaVm.name)

    def test_nunca_lanza_y_anota_el_fallo(self):
        casos = {
            "sbx no lanza la orden": lambda: self.fake.configure(strict_exec=True),
            "tar vacio": lambda: self.fake.projects_tar(raw=b"", code=2, stderr="tar: No such file or directory"),
            "no es un tar": lambda: self.fake.projects_tar(raw=b"basura" * 200),
        }
        for nombre, preparar in casos.items():
            with self.subTest(nombre):
                self.setUp()
                preparar()
                info = collect.collect_native(FalsaVm(), self.destino())
                self.assertIsNotNone(info.error)
                self.assertIn("conversación", info.error)

    def test_el_error_de_tar_con_datos_se_anota_y_se_extrae(self):
        self.fake.projects_tar(CONVERSACION, code=1, stderr="tar: file changed as we read it")
        info = collect.collect_native(FalsaVm(), self.destino())
        self.assertEqual(info.files, 2)
        self.assertIn("código 1", info.error)
        self.assertIn("file changed", info.error)

    def test_tar_hostil_extrae_lo_bueno_y_lo_dice(self):
        self.fake.projects_tar({"bueno.jsonl": "ok\n"}, members=[{"name": "../../escapa-as.txt", "data": "x"}])
        info = collect.collect_native(FalsaVm(), self.destino())
        self.assertEqual(info.files, 1)
        self.assertIn("inseguros", info.error)
        self.assertIn("escapa-as.txt", info.error)
        self.assertFalse(os.path.exists(os.path.join(self.root, "escapa-as.txt")))
        self.assertFalse(os.path.exists(os.path.join(os.path.dirname(self.root), "escapa-as.txt")))

    def test_un_fallo_inesperado_tampoco_lanza(self):
        with unittest.mock.patch.object(sbx, "exec_capture", side_effect=RuntimeError("boom")):
            info = collect.collect_native(FalsaVm(), self.destino())
        self.assertIn("RuntimeError: boom", info.error)


# --- estados y métricas --------------------------------------------------------------------------


def res(**campos):
    base = {"type": "result", "subtype": "success", "is_error": False, "result": "ok"}
    base.update(campos)
    return base


def outcome(**campos):
    return runner.RunOutcome(**campos)


class ClassifyTest(unittest.TestCase):
    def estado(self, *a, **kw):
        return result_mod.classify(*a, **kw)[0]

    def test_completed(self):
        self.assertEqual(result_mod.classify(outcome(result=res(), exit_code=0)), ("completed", None))

    def test_terminal_sin_result_sale_del_codigo(self):
        def clasificar(**kw):
            return result_mod.classify(outcome(**kw), terminal=True)

        self.assertEqual(clasificar(exit_code=0), ("completed", None))
        estado, error = clasificar(exit_code=1)
        self.assertEqual(estado, "failed")
        self.assertIn("código 1", error)
        # El 124 no es un timeout aquí (no hay `timeout` en la VM): es un código más de `claude`.
        estado, error = clasificar(exit_code=124)
        self.assertEqual(estado, "failed")
        self.assertIn("124", error)
        self.assertEqual(clasificar(exit_code=137)[0], "failed")
        estado, error = clasificar(exit_code=125)
        self.assertEqual(estado, "infra_error")
        self.assertIn("125", error)
        self.assertEqual(clasificar(exit_code=None)[0], "failed")

    def test_terminal_stopped_y_excepciones_como_siempre(self):
        self.assertEqual(
            result_mod.classify(outcome(stop=runner.STOPPED, stop_detail="SIGTERM"), terminal=True),
            ("stopped", "Parado (SIGTERM)."),
        )
        estado, error = result_mod.classify(None, exception=sbx.SbxError("boom"), terminal=True)
        self.assertEqual(estado, "infra_error")
        self.assertIn("boom", error)
        self.assertEqual(result_mod.classify(None, interrupted=True, terminal=True)[0], "stopped")

    def test_sin_terminal_un_codigo_0_sin_result_sigue_siendo_failed(self):
        self.assertEqual(result_mod.classify(outcome(exit_code=0))[0], "failed")
        self.assertEqual(result_mod.classify(outcome(exit_code=124), timeout_s=5)[0], "timeout")

    def test_error_sin_result_lleva_los_errors(self):
        """Con `error_during_execution` Claude no da `result`: el motivo solo está en `errors`."""
        sin_texto = res(subtype="error_during_execution", is_error=True, result=None)
        estado, error = result_mod.classify(outcome(result=dict(sin_texto, errors=["se cortó", "otra cosa"])))
        self.assertEqual("failed", estado)
        self.assertEqual("El agente acabó con error (subtype error_during_execution): se cortó; otra cosa", error)
        for errores in (None, [], [None]):
            estado, error = result_mod.classify(outcome(result=dict(sin_texto, errors=errores)))
            self.assertEqual(("failed", "El agente acabó con error (subtype error_during_execution)."), (estado, error))

    def test_failed_con_result_de_error(self):
        estado, error = result_mod.classify(outcome(result=res(subtype="error_max_turns", is_error=True, result="Se acabaron los turnos")))
        self.assertEqual(estado, "failed")
        self.assertIn("error_max_turns", error)
        self.assertIn("Se acabaron los turnos", error)

    def test_success_con_is_error_es_failed(self):
        self.assertEqual(self.estado(outcome(result=res(is_error=True, result="API Error: 500"))), "failed")

    def test_cuota_por_api_error(self):
        r = res(is_error=True, api_error="usage_limit_reached", result="You've hit your limit")
        self.assertEqual(self.estado(outcome(result=r)), "quota_exhausted")

    def test_cuota_por_el_texto_si_falta_api_error(self):
        self.assertEqual(self.estado(outcome(result=res(is_error=True, result="You've hit your limit · resets 5pm"))), "quota_exhausted")
        self.assertEqual(self.estado(outcome(result=res(is_error=True, api_error="", result="You've hit your limit"))), "quota_exhausted")

    def test_api_error_distinto_manda_sobre_el_texto(self):
        r = res(is_error=True, api_error="overloaded", result="You've hit your limit")
        self.assertEqual(self.estado(outcome(result=r)), "failed")

    def test_el_texto_sin_is_error_no_es_cuota(self):
        self.assertEqual(self.estado(outcome(result=res(result="You've hit your limit"))), "completed")
        self.assertFalse(result_mod.quota_exhausted(None))

    def test_timeout_por_codigo_124(self):
        estado, error = result_mod.classify(outcome(exit_code=124), timeout_s=30)
        self.assertEqual(estado, "timeout")
        self.assertIn("30 s", error)

    def test_timeout_del_host(self):
        estado, error = result_mod.classify(outcome(stop=runner.HOST_TIMEOUT, killed=True), host_limit_s=90)
        self.assertEqual(estado, "timeout")
        self.assertIn("90 s", error)

    def test_el_timeout_gana_aunque_hubiera_result_a_medias(self):
        self.assertEqual(self.estado(outcome(stop=runner.HOST_TIMEOUT, result=res())), "timeout")

    def test_stopped(self):
        self.assertEqual(result_mod.classify(outcome(stop=runner.STOPPED, stop_detail="SIGINT")), ("stopped", "Parado (SIGINT)."))

    def test_infra_con_125_y_stderr(self):
        estado, error = result_mod.classify(outcome(exit_code=125, stderr_tail=["error: sandbox 'x' not found"]))
        self.assertEqual(estado, "infra_error")
        self.assertIn("not found", error)

    def test_excepciones_son_infra(self):
        estado, error = result_mod.classify(None, exception=sbx.SbxError("boom"))
        self.assertEqual((estado, error), ("infra_error", "Error de sbx: boom"))
        estado, error = result_mod.classify(outcome(result=res()), exception=KeyError("x"))
        self.assertEqual(estado, "infra_error")
        self.assertIn("KeyError", error)

    def test_sin_outcome(self):
        self.assertEqual(self.estado(None), "infra_error")
        self.assertEqual(self.estado(None, interrupted=True), "stopped")

    def test_el_agente_acaba_sin_result_es_failed(self):
        estado, error = result_mod.classify(outcome(exit_code=137))
        self.assertEqual(estado, "failed")
        self.assertIn("137", error)
        self.assertEqual(self.estado(outcome(exit_code=0)), "failed")

    def test_codigos_de_salida(self):
        self.assertEqual(status.EXIT_CODES, {
            "completed": 0, "failed": 1, "timeout": 3, "stopped": 4, "infra_error": 5, "quota_exhausted": 7,
        })


class MetricasTest(unittest.TestCase):
    def test_tokens_de_usage(self):
        usage = {"input_tokens": 1, "output_tokens": 2, "cache_read_input_tokens": 3,
                 "cache_creation_input_tokens": 4, "output_tokens_details": {"thinking_tokens": 5}}
        self.assertEqual(result_mod.tokens_from_usage(usage), {"input": 1, "output": 2, "cache_read": 3, "cache_write": 4, "reasoning": 5})

    def test_lo_que_falta_es_null(self):
        self.assertIsNone(result_mod.tokens_from_usage(None))
        self.assertEqual(
            result_mod.tokens_from_usage({"input_tokens": 7}),
            {"input": 7, "output": None, "cache_read": None, "cache_write": None, "reasoning": None},
        )

    def test_models_de_modelusage(self):
        mu = {"claude-opus-5-5": {"inputTokens": 1, "outputTokens": 2, "cacheReadInputTokens": 3,
                                  "cacheCreationInputTokens": 4, "costUSD": 0.5, "thinkingTokens": 6},
              "claude-haiku-5-5": {"inputTokens": 9}}
        modelos = result_mod.models_from_usage(mu)
        self.assertEqual(list(modelos), ["claude-opus-5-5", "claude-haiku-5-5"])
        self.assertEqual(modelos["claude-opus-5-5"], {
            "tokens": {"input": 1, "output": 2, "cache_read": 3, "cache_write": 4, "reasoning": 6}, "cost_usd": 0.5,
        })
        self.assertIsNone(modelos["claude-haiku-5-5"]["cost_usd"])
        self.assertIsNone(result_mod.models_from_usage(None))

    def test_build_result_copia_la_rama_el_commit_y_la_sesion(self):
        ctx = prepare.RunContext(
            output="/o", project="/p", prompt=b"x", prompt_source="argument", prompt_file=None, agent="claude",
            model=None, timeout_s=None, answerer=None, wait_s=None, requested_at="2026-12-12T14:40:35Z",
        )
        base = dict(estado="completed", error=None, started_at="a", finished_at="b", duration_ms=1)
        vacio = result_mod.build_result(ctx, **base)
        for nulo in ("git_branch", "git_commit", "session_id"):
            self.assertIsNone(vacio[nulo], nulo)
        lleno = result_mod.build_result(
            ctx, git_branch="main", git_commit="abc", session_id="s1", **base,
        )
        self.assertEqual(
            (lleno["git_branch"], lleno["git_commit"], lleno["session_id"]),
            ("main", "abc", "s1"),
        )
        self.assertEqual(list(lleno), list(vacio))  # el mismo orden de campos

    def test_campos_del_result_de_claude(self):
        ctx = prepare.RunContext(
            output="/o", project="/p", prompt=b"x", prompt_source="argument", prompt_file=None, agent="claude",
            model=None, timeout_s=None, answerer=None, wait_s=None, requested_at="2026-12-12T14:40:35Z",
        )
        datos = dict(estado="completed", error=None, started_at="a", finished_at="b", duration_ms=9000)
        campos = ("result_subtype", "is_error", "agent_duration_ms", "permission_denials")

        def sacados(**kwargs):
            r = result_mod.build_result(ctx, **datos, **kwargs)
            return tuple(r[c] for c in campos)

        lleno = outcome(result=res(
            subtype="success", is_error=False, duration_ms=1500,
            permission_denials=[{"tool_name": "Bash"}, {"tool_name": "Write"}],
        ))
        self.assertEqual(sacados(outcome=lleno), ("success", False, 1500, 2))
        r = result_mod.build_result(ctx, **datos, outcome=lleno)
        self.assertEqual(r["duration_ms"], 9000)  # ours, not Claude's

        # Zero and empty are known values, not null.
        vacio = outcome(result={"subtype": "error_max_turns", "is_error": True, "duration_ms": 0,
                                "permission_denials": []})
        self.assertEqual(sacados(outcome=vacio), ("error_max_turns", True, 0, 0))

        nulos = (None,) * len(campos)
        self.assertEqual(sacados(), nulos)
        self.assertEqual(sacados(outcome=outcome(result=None)), nulos)
        self.assertEqual(sacados(outcome=outcome(result={"permission_denials": None})), nulos)
        self.assertEqual(sacados(outcome=outcome(opencode={"outcome": "succeeded", "session": None})), nulos)

    def test_duraciones(self):
        textos = [result_mod.format_duration(ms) for ms in (None, 400, 45000, 187000, 3720000)]
        self.assertEqual(textos, ["?", "0 s", "45 s", "3 min 07 s", "1 h 02 min"])

    def test_version_de_claude(self):
        self.assertEqual(execution.parse_version("2.1.346 (Claude Code)\n"), "2.1.346")
        self.assertIsNone(execution.parse_version(""))


# --- run de punta a punta ------------------------------------------------------------------------


def linea_cost(coste, ms, **modelos):
    """Una línea `cost-state` (medida con Claude Code 2.1.357). Cada modelo: `(entrada, salida, thinking, leída, escrita,
    coste)`."""
    claves = ("inputTokens", "outputTokens", "thinkingTokens", "cacheReadInputTokens", "cacheCreationInputTokens", "costUSD")
    return {"type": "cost-state", "totalCostUSD": coste, "totalAPIDuration": ms, "totalDuration": 24679,
            "modelUsage": {m.replace("_", "-"): dict(zip(claves, v), webSearchRequests=0) for m, v in modelos.items()},
            "hasUnknownModelCost": False}


def linea_asistente(identificador, entrada=10, salida=20, leida=30, escrita=40, thinking=5, modelo="claude-haiku-5-5"):
    """Una línea `assistant` con su `usage` (varias líneas de un mensaje repiten el mismo)."""
    return {"type": "assistant", "message": {
        "id": identificador, "model": modelo, "role": "assistant", "content": [{"type": "text", "text": "x"}],
        "usage": {"input_tokens": entrada, "output_tokens": salida, "cache_read_input_tokens": leida,
                  "cache_creation_input_tokens": escrita, "output_tokens_details": {"thinking_tokens": thinking}},
    }}


HAIKU = (2318, 1052, 689, 200082, 60435, 0.01245117)


def tokens(entrada, salida, leida, escrita, thinking):
    return {"input": entrada, "output": salida, "cache_read": leida, "cache_write": escrita, "reasoning": thinking}


class MetricasTerminalTest(unittest.TestCase):
    """`claude_metrics.read_metrics`: las métricas de `run --terminal` desde la conversación recogida."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name

    def conversacion(self, nombre, lineas, *subagentes):
        def escribir(fichero, contenido):
            ruta = os.path.join(self.dir, fichero)
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("".join((l if isinstance(l, str) else json.dumps(l)) + "\n" for l in contenido))
            return ruta

        hijos = [escribir("%s-agent-%d.jsonl" % (nombre, n), l) for n, l in enumerate(subagentes)]
        return claude_sessions.Conversation(nombre, escribir(nombre + ".jsonl", lineas), hijos)

    def test_vale_la_ultima_cost_state_e_incluye_a_los_subagentes(self):
        conv = self.conversacion(
            "a", [linea_asistente("m1"), linea_cost(0.001, 100, claude_haiku_5_5=(1, 2, 0, 3, 4, 0.001)),
                  linea_asistente("m2"), linea_cost(0.01245117, 8525, claude_haiku_5_5=HAIKU),
                  linea_cost(0.01245117, 8525, claude_haiku_5_5=HAIKU)],
            [linea_asistente("s1")])
        m = claude_metrics.read_metrics([conv])
        self.assertEqual(m.tokens, tokens(2318, 1052, 200082, 60435, 689))
        self.assertEqual(m.cost_usd, 0.01245117)
        self.assertEqual(m.models, {"claude-haiku-5-5": {"tokens": m.tokens, "cost_usd": 0.01245117}})
        self.assertEqual((m.turns, m.duration_api_ms, m.errors), (2, 8525, []))

    def test_se_suman_las_conversaciones_y_una_sin_peticiones_no_estorba(self):
        a = self.conversacion("a", [linea_asistente("m1"), linea_cost(0.5, 100, uno=(1, 2, 3, 4, 5, 0.5))])
        b = self.conversacion("b", [linea_asistente("m2"), linea_cost(0.75, 200, uno=(10, 20, 30, 40, 50, 0.25),
                                                                       otro=(1, 1, 1, 1, 1, 0.5))])
        vacia = self.conversacion("c", [linea_cost(0, 0)])
        sin_cerrar_y_vacia = self.conversacion("d", [{"type": "mode"}])
        m = claude_metrics.read_metrics([sin_cerrar_y_vacia, vacia, a, b])
        self.assertEqual(m.cost_usd, 1.25)
        self.assertEqual(m.duration_api_ms, 300)
        self.assertEqual(m.tokens, tokens(12, 23, 45, 56, 34))
        self.assertEqual(m.models["uno"], {"tokens": tokens(11, 22, 44, 55, 33), "cost_usd": 0.75})
        self.assertEqual(m.turns, 2)

    def test_solo_sesiones_sin_peticiones_es_cero(self):
        m = claude_metrics.read_metrics([self.conversacion("a", [linea_cost(0, 0)])])
        self.assertEqual((m.tokens, m.cost_usd, m.models, m.turns), (tokens(0, 0, 0, 0, 0), 0, {}, 0))

    def test_sin_cost_state_suma_los_mensajes_una_vez_y_no_hay_coste(self):
        conv = self.conversacion(
            "a", [linea_asistente("m1"), linea_asistente("m1"), linea_asistente("m2"),
                  linea_asistente("m3", modelo="<synthetic>")],
            [linea_asistente("s1", modelo="claude-sonnet-5-6")])
        m = claude_metrics.read_metrics([conv])
        self.assertEqual(m.tokens, tokens(30, 60, 90, 120, 15))
        self.assertIsNone(m.cost_usd)
        self.assertIsNone(m.duration_api_ms)
        self.assertEqual(m.models["claude-haiku-5-5"], {"tokens": tokens(20, 40, 60, 80, 10), "cost_usd": None})
        self.assertEqual(sorted(m.models), ["claude-haiku-5-5", "claude-sonnet-5-6"])
        self.assertEqual(m.turns, 2)

    def test_una_cerrada_y_otra_sin_cerrar_dejan_el_coste_a_null(self):
        a = self.conversacion("a", [linea_asistente("m1"), linea_cost(0.5, 100, claude_haiku_5_5=(1, 2, 3, 4, 5, 0.5))])
        b = self.conversacion("b", [linea_asistente("m2")])
        m = claude_metrics.read_metrics([a, b])
        self.assertIsNone(m.cost_usd)
        self.assertEqual(m.tokens, tokens(11, 22, 34, 45, 8))
        self.assertIsNone(m.models["claude-haiku-5-5"]["cost_usd"])

    def test_una_cost_state_anterior_a_los_ultimos_mensajes_no_vale(self):
        conv = self.conversacion("a", [linea_asistente("m1"), linea_cost(0.5, 100, claude_haiku_5_5=HAIKU),
                                       linea_asistente("m2")])
        m = claude_metrics.read_metrics([conv])
        self.assertIsNone(m.cost_usd)
        self.assertEqual(m.tokens, tokens(20, 40, 60, 80, 10))

    def test_sin_nada_queda_a_null(self):
        for conversaciones in ([], [self.conversacion("a", ["no es json", {"type": "user"}])]):
            m = claude_metrics.read_metrics(conversaciones)
            self.assertEqual((m.tokens, m.cost_usd, m.models, m.duration_api_ms, m.errors), (None, None, None, None, []))

    def test_un_fichero_que_no_se_lee_deja_las_sumas_a_null_y_lo_dice(self):
        a = self.conversacion("a", [linea_asistente("m1"), linea_cost(0.5, 100, claude_haiku_5_5=HAIKU)])
        a.subagent_paths = [os.path.join(self.dir, "no-esta.jsonl")]
        m = claude_metrics.read_metrics([a])
        self.assertEqual((m.tokens, m.cost_usd, m.models, m.turns), (None, None, None, None))
        self.assertIn("no-esta.jsonl", m.errors[0])


class RunBase(Base):
    def lanzar(self, *extra, ejecucion=None):
        err, out = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
            codigo = cli.main(["run", "--output", self.out, "--prompt", "haz algo", "--project", self.proyecto, *extra])
        self.stdout, self.stderr = out.getvalue(), err.getvalue()
        return codigo

    def correr(self, ex):
        err, out = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
            codigo = ex.execute()
        self.stdout, self.stderr = out.getvalue(), err.getvalue()
        return codigo

    def sin_vm(self):
        self.assertEqual(self.fake.sandbox_names(), [])


class CompletedTest(RunBase):
    def setUp(self):
        super().setUp()
        self.fake.projects_tar(CONVERSACION)
        self.fake.claude(match=CLAUDE, steps=[{"say": "Miro."}], session_id="1e7d7157", result={"result": "Hay un fichero."})
        self.fake.set_version("sbx version v0.55.0 abc (build 1)")

    def test_result_json_completo(self):
        codigo = self.lanzar("--model", "haiku")
        self.assertEqual(codigo, 0, self.stderr)
        r = self.resultado()
        self.assertEqual(list(r), CAMPOS)
        self.assertEqual(r["schema_version"], 1)
        self.assertEqual((r["status"], r["exit_code"], r["agent_exit_code"], r["error"]), ("completed", 0, 0, None))
        self.assertRegex(r["started_at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertRegex(r["finished_at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertIsInstance(r["duration_ms"], int)
        self.assertGreaterEqual(r["duration_ms"], 0)
        self.assertGreater(r["duration_api_ms"], 0)
        self.assertEqual((r["waiting_ms"], r["questions"], r["questions_supported"]), (0, 0, True))
        self.assertEqual((r["agent"], r["agent_version"], r["model_requested"]), ("claude", "2.1.346", "haiku"))
        self.assertEqual(r["models_used"], ["haiku"])
        self.assertEqual(r["final_message"], "Hay un fichero.")
        self.assertIsNone(r["structured_output"])  # no --json-schema, and the `result` does not carry it
        self.assertEqual((r["result_subtype"], r["is_error"], r["permission_denials"]), ("success", False, 0))
        self.assertIsInstance(r["agent_duration_ms"], int)
        self.assertEqual(r["tokens"], {"input": 10, "output": 40, "cache_read": 30, "cache_write": 20, "reasoning": 5})
        self.assertEqual(r["cost_usd"], 0.01)
        self.assertEqual(r["models"]["haiku"], {
            "tokens": {"input": 10, "output": 40, "cache_read": 30, "cache_write": 20, "reasoning": 5}, "cost_usd": 0.01,
        })
        self.assertGreaterEqual(r["turns"], 1)
        self.assertEqual(r["session_id"], "1e7d7157")
        self.assertEqual(r["project"], self.proyecto)
        self.assertEqual((r["host"] != "", r["executor_version"], r["sbx_version"]), (True, VERSION, "v0.55.0"))
        # El proyecto del test no es git: sin rama ni commit.
        self.assertEqual((r["git_branch"], r["git_commit"]), (None, None))

    def test_structured_output_del_result_con_json_schema(self):
        esquema = os.path.join(self.root, "esquema.json")
        with open(esquema, "w", encoding="utf-8") as f:
            f.write('{"type": "object"}')
        self.fake.clear_exec()
        self.fake.projects_tar(CONVERSACION)
        self.fake.claude(match=CLAUDE, steps=[], result={"structured_output": {"suma": 5, "palabra": "hola"}})
        self.assertEqual(self.lanzar("--json-schema", esquema), 0, self.stderr)
        self.assertEqual(self.resultado()["structured_output"], {"suma": 5, "palabra": "hola"})
        argv = next(c.exec["argv"] for c in self.fake.calls("exec") if "claude" in c.exec["argv"] and "-p" in c.exec["argv"])
        self.assertEqual(argv[argv.index("--json-schema") + 1], '{"type": "object"}')

    def test_no_se_recoge_nada_el_gasto_viene_en_el_result(self):
        self.assertEqual(self.lanzar(), 0, self.stderr)
        ordenes = []
        for c in self.fake.calls():
            if c.command == "exec":
                ordenes.append("tar" if c.exec["argv"][0] == "tar" else "agente" if "claude" in c.exec["argv"] else "otra")
            else:
                ordenes.append(c.command)
        self.assertNotIn("tar", ordenes)
        self.assertLess(ordenes.index("agente"), ordenes.index("rm"))
        r = self.resultado()
        self.assertEqual((r["cost_usd"], r["session_id"], r["error"]), (0.01, "1e7d7157", None))
        self.sin_vm()

    def test_status_final_y_salida(self):
        self.assertEqual(self.lanzar("--model", "haiku"), 0)
        s = output.read_json(self.res("status.json"))
        self.assertEqual((s["state"], s["pending_question"]), ("completed", None))
        self.assertIn("Hay un fichero.", self.stdout)
        self.assertIn("Estado: completed", self.stdout)
        self.assertIn("Coste: 0.0100 USD", self.stdout)
        self.assertIn("Modelo: haiku", self.stdout)
        self.assertRegex(self.stdout, r"Tiempo: \d+ s")
        self.assertNotIn("Error:", self.stderr)

    def test_la_version_sale_del_init_y_si_no_de_claude_version(self):
        self.fake.clear_exec()
        self.fake.projects_tar(CONVERSACION)
        self.fake.claude(match=CLAUDE, steps=[], init={"claude_code_version": None})
        self.fake.exec_script(match="claude --version", stdout=["2.1.999 (Claude Code)"])
        self.assertEqual(self.lanzar(), 0)
        self.assertEqual(self.resultado()["agent_version"], "2.1.999")
        self.assertTrue(any(c.exec["argv"] == ["claude", "--version"] for c in self.fake.calls("exec")))

    def test_sin_version_en_ningun_sitio_es_null(self):
        self.fake.clear_exec()
        self.fake.projects_tar(CONVERSACION)
        self.fake.claude(match=CLAUDE, steps=[], init={"claude_code_version": None})
        self.assertEqual(self.lanzar(), 0)
        self.assertIsNone(self.resultado()["agent_version"])

    def test_sin_sbx_version_es_null(self):
        self.fake.respond("version", code=1, stderr="boom")
        self.assertEqual(self.lanzar(), 0)
        self.assertIsNone(self.resultado()["sbx_version"])

    def test_sin_usage_ni_modelusage(self):
        self.fake.clear_exec()
        self.fake.projects_tar(CONVERSACION)
        self.fake.claude(match=CLAUDE, steps=[], result={"usage": None, "modelUsage": None, "total_cost_usd": None})
        self.assertEqual(self.lanzar(), 0)
        r = self.resultado()
        for nulo in ("tokens", "models", "models_used", "cost_usd"):
            self.assertIsNone(r[nulo], nulo)
        self.assertIn("Coste: ?", self.stdout)


class FallosDelAgenteTest(RunBase):
    def setUp(self):
        super().setUp()
        self.fake.projects_tar(CONVERSACION)

    def test_failed(self):
        self.fake.claude(match=CLAUDE, steps=[], result={"subtype": "error_during_execution", "is_error": True, "result": "se rompió"})
        self.assertEqual(self.lanzar(), 1)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), ("failed", 1))
        self.assertIn("error_during_execution", r["error"])
        self.assertEqual(r["final_message"], "se rompió")
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "failed")
        self.assertIn("Error:", self.stderr)
        self.sin_vm()

    def test_quota_exhausted(self):
        self.fake.claude(match=CLAUDE, steps=[], result={
            "subtype": "success", "is_error": True, "api_error": "usage_limit_reached", "result": "You've hit your limit",
        })
        self.assertEqual(self.lanzar(), 7)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), ("quota_exhausted", 7))
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "quota_exhausted")

    def test_quota_exhausted_por_el_texto(self):
        self.fake.claude(match=CLAUDE, steps=[], result={"is_error": True, "result": "You've hit your session limit"})
        self.assertEqual(self.lanzar(), 7)

    def test_timeout_del_agente_codigo_124(self):
        self.fake.exec_script(match=CLAUDE, code=124, stdout=[], read_stdin=False)
        self.assertEqual(self.lanzar("--timeout", "30"), 3)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"], r["agent_exit_code"]), ("timeout", 3, 124))
        self.assertIn("30 s", r["error"])
        for nulo in ("tokens", "models", "cost_usd", "final_message", "duration_api_ms", "turns"):
            self.assertIsNone(r[nulo], nulo)
        self.sin_vm()

    def test_timeout_del_host(self):
        self.fake.claude(match=CLAUDE, steps=[{"say": "empiezo"}, {"sleep": 30, "say": "tardo"}])
        ex = execution.Execution(self.ctx(timeout_s=1), terminal=io.StringIO(), runner_kwargs={"poll_s": 0.02})
        ex.host_limit_s = 1.0
        self.assertEqual(self.correr(ex), 3)
        r = self.resultado()
        self.assertEqual((r["status"], r["agent_exit_code"]), ("timeout", None))
        self.assertIn("límite del host", r["error"])
        with open(self.res("progress.log"), encoding="utf-8") as f:
            self.assertIn("empiezo", f.read())
        self.sin_vm()

    def test_stopped(self):
        self.fake.claude(match=CLAUDE, steps=[{"say": "empiezo"}, {"sleep": 30, "say": "tardo"}])
        ex = execution.Execution(self.ctx(), terminal=io.StringIO(), runner_kwargs={"poll_s": 0.02})

        def parar():
            for _ in range(200):
                if ex.runner is not None and ex.runner.proc is not None:
                    return ex.runner.request_stop("SIGINT")
                threading.Event().wait(0.02)

        threading.Timer(0.5, parar).start()
        self.assertEqual(self.correr(ex), 4)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), ("stopped", 4))
        self.assertIn("SIGINT", r["error"])
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "stopped")
        self.sin_vm()

    def test_ctrl_c_sin_manejador_es_stopped(self):
        self.fake.claude(match=CLAUDE, steps=[])
        ex = execution.Execution(self.ctx(), terminal=io.StringIO())
        with unittest.mock.patch.object(runner.Runner, "run", side_effect=KeyboardInterrupt):
            self.assertEqual(self.correr(ex), 4)
        self.assertEqual(self.resultado()["status"], "stopped")
        self.sin_vm()


class TerminalTest(RunBase):
    """`run --terminal`: sin evento `result`, el estado sale del código de `claude` y lo del `result` va a `null`."""

    CONVERSACION_TERMINAL = {
        "-proyecto/5a1c0de0.jsonl": "".join(json.dumps(l) + "\n" for l in [
            {"type": "user", "timestamp": "2026-12-20T10:00:00.000Z", "origin": {"kind": "human"},
             "message": {"role": "user", "content": "Responde solo: HOLA"}},
            {"type": "assistant", "timestamp": "2026-12-20T10:00:01.000Z",
             "message": {"model": "claude-haiku-5-5", "role": "assistant", "content": [{"type": "text", "text": "HOLA"}]}},
        ]),
    }
    # La conversación no trae `usage` ni `cost-state`: de sus métricas no se sabe nada.
    SIN_RESULT = (
        "structured_output", "result_subtype", "is_error", "agent_duration_ms", "permission_denials",
        "tokens", "cost_usd", "models", "duration_api_ms", "models_used",
    )

    def setUp(self):
        super().setUp()
        self.fake.projects_tar(self.CONVERSACION_TERMINAL)
        self.fake.set_version("sbx version v0.55.0 abc (build 1)")

    def ejecutar(self, **kw):
        kw.setdefault("terminal", True)
        kw.setdefault("prompt", None)
        kw.setdefault("prompt_source", None)
        ex = execution.Execution(self.ctx(**kw), terminal=io.StringIO())
        return ex, self.correr(ex)

    def test_codigo_0_es_completed(self):
        self.fake.terminal_claude(code=0)
        ex, codigo = self.ejecutar(prompt=b"Responde solo: HOLA", prompt_source="argument", model="haiku")
        self.assertEqual(codigo, 0, self.stderr)
        r = self.resultado()
        self.assertEqual(list(r), CAMPOS)
        self.assertEqual((r["status"], r["exit_code"], r["agent_exit_code"], r["error"]), ("completed", 0, 0, None))
        self.assertIs(r["terminal"], True)
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "completed")
        for campo in self.SIN_RESULT:
            self.assertIsNone(r[campo], campo)
        self.assertEqual((r["questions"], r["questions_supported"], r["waiting_ms"]), (0, True, 0))
        self.assertEqual((r["final_message"], r["turns"]), ("HOLA", 1))
        self.assertEqual(r["model_requested"], "haiku")
        self.assertEqual(r["session_id"], "5a1c0de0")  # el de la conversación recogida: no hay eventos
        self.sin_vm()

    def test_agent_version_sale_de_claude_version(self):
        self.fake.terminal_claude(code=0)
        self.fake.exec_script(match="claude --version", stdout="2.1.400 (Claude Code)\n")
        self.ejecutar()
        self.assertEqual(self.resultado()["agent_version"], "2.1.400")

    def test_codigo_1_es_failed_con_el_codigo_en_error(self):
        self.fake.terminal_claude(code=1)
        ex, codigo = self.ejecutar()
        self.assertEqual(codigo, 1, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"], r["agent_exit_code"]), ("failed", 1, 1))
        self.assertIn("código 1", r["error"])
        self.assertIs(r["terminal"], True)
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "failed")
        for campo in self.SIN_RESULT:
            self.assertIsNone(r[campo], campo)
        self.assertIn("Error:", self.stderr)
        self.sin_vm()

    def test_codigo_124_no_es_timeout(self):
        self.fake.terminal_claude(code=124)
        self.ejecutar()
        r = self.resultado()
        self.assertEqual((r["status"], r["agent_exit_code"]), ("failed", 124))

    def test_codigo_125_es_infra_error(self):
        self.fake.terminal_claude(code=125)
        ex, codigo = self.ejecutar()
        self.assertEqual(codigo, 5)
        self.assertEqual(self.resultado()["status"], "infra_error")

    def test_el_resumen_no_tiene_respuesta_y_lleva_el_coste_con_interrogante(self):
        self.fake.terminal_claude(code=0)
        self.ejecutar()
        self.assertIn("Estado: completed", self.stdout)
        self.assertIn("Coste: ?", self.stdout)
        self.assertNotIn("Error:", self.stderr)
        self.assertEqual(self.stdout.strip().splitlines()[0], "Estado: completed")  # sin final_message delante

    def con_temporales(self):
        """Pone la carpeta de temporales en una propia, para mirar qué queda en ella."""
        carpeta = os.path.join(self.root, "tmp")
        os.makedirs(carpeta)
        patch = unittest.mock.patch.object(tempfile, "tempdir", carpeta)
        patch.start()
        self.addCleanup(patch.stop)
        return carpeta

    def test_lo_recogido_no_queda_en_ningun_sitio(self):
        temporales = self.con_temporales()
        self.fake.terminal_claude(code=0)
        vistas = []
        original = claude_metrics.read_metrics

        def leer(conversaciones):
            vistas.extend(c.path for c in conversaciones)
            self.assertTrue(os.path.isfile(conversaciones[0].path))
            return original(conversaciones)

        with unittest.mock.patch.object(claude_metrics, "read_metrics", leer):
            self.assertEqual(self.ejecutar()[1], 0, self.stderr)
        self.assertEqual(len(vistas), 1)
        self.assertTrue(vistas[0].startswith(temporales + os.sep), vistas)
        self.assertEqual(os.listdir(temporales), [])
        self.assertFalse(os.path.exists(self.res("native")))

    def test_si_falla_la_lectura_se_anota_y_se_borra_lo_recogido(self):
        temporales = self.con_temporales()
        self.fake.terminal_claude(code=0)
        with unittest.mock.patch.object(claude_sessions, "read_conversations", side_effect=RuntimeError("roto")):
            self.assertEqual(self.ejecutar()[1], 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["final_message"], r["session_id"]), ("completed", None, None))
        self.assertIn("RuntimeError: roto", r["error"])
        self.assertEqual(os.listdir(temporales), [])

    def test_un_fallo_al_recoger_no_tapa_el_estado(self):
        self.fake.clear_exec()
        self.fake.terminal_claude(code=0)
        self.fake.projects_tar(raw=b"", code=2, stderr="tar: /home/agent/.claude/projects: No such file")
        self.assertEqual(self.ejecutar()[1], 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), ("completed", 0))
        self.assertIn("No se recogió la conversación", r["error"])
        self.assertEqual((r["session_id"], r["turns"]), (None, None))
        self.assertIn("Aviso", self.stderr)
        self.sin_vm()

    def test_una_excepcion_al_recoger_no_tapa_el_estado(self):
        temporales = self.con_temporales()
        self.fake.terminal_claude(code=0)
        with unittest.mock.patch.object(collect, "collect_native", side_effect=RuntimeError("tar roto")):
            self.assertEqual(self.ejecutar()[1], 0, self.stderr)
        r = self.resultado()
        self.assertEqual(r["status"], "completed")
        self.assertIn("tar roto", r["error"])
        self.assertEqual(os.listdir(temporales), [])

    def test_sin_terminal_result_json_lleva_terminal_false(self):
        self.fake.claude(match=CLAUDE, steps=[], result={"result": "ok"})
        self.assertEqual(self.lanzar(), 0, self.stderr)
        self.assertIs(self.resultado()["terminal"], False)


class InfraErrorTest(RunBase):
    def test_sbx_no_lanza_el_agente_codigo_125(self):
        self.fake.projects_tar(CONVERSACION)
        self.fake.exec_script(match=CLAUDE, code=125, stdout=[], stderr=["error: no se pudo"], read_stdin=False)
        self.assertEqual(self.lanzar(), 5)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"], r["agent_exit_code"]), ("infra_error", 5, 125))
        self.assertIn("no se pudo", r["error"])
        self.sin_vm()

    def test_fallo_de_sbx_al_crear_la_vm_escribe_result_json(self):
        self.fake.respond("policy allow", code=1, stderr="error: boom")
        self.assertEqual(self.lanzar(), 5)
        r = self.resultado()
        self.assertEqual(list(r), CAMPOS)
        self.assertEqual((r["status"], r["exit_code"], r["agent_exit_code"]), ("infra_error", 5, None))
        self.assertIn("boom", r["error"])
        for nulo in ("tokens", "models", "models_used", "cost_usd", "final_message", "session_id", "agent_version"):
            self.assertIsNone(r[nulo], nulo)
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "infra_error")
        self.assertFalse(any(c.exec["argv"][0] == "tar" for c in self.fake.calls("exec")))  # sin VM, nada que recoger
        self.sin_vm()

    def test_sin_plantilla(self):
        fake = fakesbx.FakeSbx(self)  # sin la plantilla propia
        self.assertEqual(self.lanzar(), 5)
        self.assertIn("setup", self.resultado()["error"])

    def test_secreto_github(self):
        self.fake.set_secrets(["anthropic", "github"])
        self.assertEqual(self.lanzar(), 5)
        self.assertIn("github", self.resultado()["error"])
        self.assertEqual(self.fake.calls("create"), [])

    def test_excepcion_no_prevista_es_infra_error(self):
        self.fake.projects_tar(CONVERSACION)
        with unittest.mock.patch.object(runner.Runner, "run", side_effect=RuntimeError("fallo raro")):
            self.assertEqual(self.lanzar(), 5)
        r = self.resultado()
        self.assertEqual(r["status"], "infra_error")
        self.assertIn("RuntimeError: fallo raro", r["error"])
        self.assertIn("Traceback", self.stderr)
        self.sin_vm()

    def test_no_se_pudo_borrar_la_vm_se_anota(self):
        self.fake.projects_tar(CONVERSACION)
        self.fake.claude(match=CLAUDE, steps=[])
        self.fake.respond("rm", code=1, stderr="error: boom")
        self.assertEqual(self.lanzar(), 0)
        r = self.resultado()
        self.assertEqual(r["status"], "completed")
        self.assertIn("No se pudo borrar la VM", r["error"])

    def test_no_se_puede_escribir_result_json(self):
        self.fake.claude(match=CLAUDE, steps=[])
        with unittest.mock.patch.object(result_mod, "write_result", side_effect=OSError("disco lleno")):
            self.assertEqual(self.lanzar(), 5)
        self.assertIn("disco lleno", self.stderr)


if __name__ == "__main__":
    unittest.main()
