"""Lanzar OpenCode (opencode.py y opencode_runner.py) con el sbx falso y su OpenCode falso (tests/fakes/opencode_fake.py)."""

import argparse
import io
import json
import os
import threading
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx
import test_result

from agent_sandbox import execution, opencode, opencode_runner, prepare, result as result_mod, runner, sbx, status, vm
from agent_sandbox.errors import UsageError

PASSWORD = "pw-secreto_ABC123"
MODELO = "opencode/big-pickle"
HORA = r"\d\d:\d\d:\d\d"


class FalsaVm:
    name = "agent-sandbox-proyecto-3fa9c1"


def hijos_del_falso():
    """Los procesos del sbx falso que siguen vivos y cuelgan de este proceso."""
    return [(p, c) for p, c in fakesbx.descendants(os.getpid()) if "fakes/sbx" in c]


# --- funciones puras --------------------------------------------------------------------------------


class PurasTest(unittest.TestCase):
    def test_split_model_en_el_primer_barra(self):
        self.assertEqual(opencode.split_model("opencode/big-pickle"), ("opencode", "big-pickle"))
        self.assertEqual(opencode.split_model("openrouter/openai/gpt-6.3-astra"), ("openrouter", "openai/gpt-6.3-astra"))
        for malo in ("big-pickle", "/x", "x/", " / ", ""):
            with self.subTest(malo=malo):
                with self.assertRaises(ValueError):
                    opencode.split_model(malo)

    def test_cuerpo_de_la_sesion(self):
        cuerpo = opencode.session_body("/work/proyecto", "openrouter/openai/gpt-6")
        self.assertEqual(cuerpo["model"], {"id": "openai/gpt-6", "providerID": "openrouter"})
        self.assertEqual(cuerpo["location"], {"directory": "/work/proyecto"})
        self.assertEqual(cuerpo["permissions"], [{"action": "*", "resource": "*", "effect": "allow"}])
        self.assertNotIn("model", opencode.session_body("/work/proyecto"))

    def test_orden_del_servidor(self):
        argv = opencode.build_serve_argv(PASSWORD, 1500)
        self.assertEqual(argv[:3], ["env", "-u", "GH_TOKEN"])
        self.assertEqual(argv[3], 'OPENCODE_CONFIG_CONTENT={"permission":{"*":"allow"}}')
        self.assertEqual(argv[4], "OPENCODE_SERVER_PASSWORD=" + PASSWORD)
        self.assertEqual(argv[5:], ["timeout", "1500", "opencode", "serve", "--hostname", "127.0.0.1", "--port", "4096"])
        self.assertNotIn("timeout", opencode.build_serve_argv(PASSWORD))

    def test_ordenes_de_curl(self):
        argv = opencode.curl_argv("POST", "/api/session", PASSWORD, body=True, max_time=20)
        self.assertEqual(argv[:6], ["curl", "-sS", "--noproxy", "*", "-u", "opencode:" + PASSWORD])
        self.assertIn("--data-binary", argv)
        self.assertEqual(argv[argv.index("--max-time") + 1], "20")
        self.assertEqual(argv[-1], "http://127.0.0.1:4096/api/session")
        self.assertNotIn("--data-binary", opencode.curl_argv("GET", "/api/info", PASSWORD))
        sse = opencode.sse_argv(PASSWORD, 120)
        self.assertEqual(sse[:3], ["timeout", "120", "curl"])
        self.assertIn("-N", sse)
        self.assertEqual(sse[-1], "http://127.0.0.1:4096/api/event")

    def test_leer_eventos(self):
        evento = opencode.parse_sse_line('data: {"type":"session.renamed","data":{"title":"x"}}\n')
        self.assertEqual(evento["type"], "session.renamed")
        for otra in (": heartbeat\n", "\n", "event: algo\n", "data: no es json\n", "data: [1, 2]\n", ""):
            with self.subTest(otra=otra):
                self.assertIsNone(opencode.parse_sse_line(otra))

    def test_version(self):
        self.assertEqual(opencode.parse_version("opencode v2.5.1\n"), "2.5.1")
        self.assertEqual(opencode.parse_version("2.5.1"), "2.5.1")
        self.assertIsNone(opencode.parse_version(""))

    def test_sesion_acabada(self):
        corriendo = {"outcome": "succeeded", "time": {"busy": 5}}
        acabada = {"outcome": "succeeded", "time": {"busy": 5, "idle": 9}}
        rearrancada = {"outcome": "succeeded", "time": {"busy": 12, "idle": 9}}
        self.assertFalse(opencode.session_finished(corriendo))
        self.assertTrue(opencode.session_finished(acabada))
        self.assertFalse(opencode.session_finished(rearrancada))
        self.assertFalse(opencode.session_finished({"time": {"busy": 5}}))
        self.assertFalse(opencode.session_finished(None))

    def test_tokens_y_coste_de_la_sesion(self):
        sesion = {"cost": 0.5, "tokens": {"input": 1, "output": 2, "reasoning": 3, "cache": {"read": 4, "write": 5}},
                  "model": {"id": "big-pickle", "providerID": "opencode"}}
        self.assertEqual(opencode.session_tokens(sesion), {"input": 1, "output": 2, "cache_read": 4, "cache_write": 5, "reasoning": 3})
        self.assertEqual(opencode.session_cost(sesion), 0.5)
        self.assertEqual(opencode.model_name(sesion["model"]), "opencode/big-pickle")
        self.assertIsNone(opencode.session_tokens({}))
        self.assertEqual(result_mod.opencode_metrics(None), (None, None, None))
        tokens, coste, modelos = result_mod.opencode_metrics(sesion)
        self.assertEqual(modelos, {"opencode/big-pickle": {"tokens": tokens, "cost_usd": 0.5}})

    def test_la_contrasena_no_sale_en_los_errores(self):
        api = opencode.Api("x", PASSWORD)
        self.assertEqual(api.scrub("curl -u opencode:%s falló" % PASSWORD), "curl -u opencode:*** falló")


class ProgresoTest(unittest.TestCase):
    def evento(self, tipo, **datos):
        return {"id": "evt_1", "created": 1, "type": tipo, "data": datos}

    def test_lineas_como_las_de_claude(self):
        f = opencode.ProgressFormatter()
        f.main_id = "ses_principal0001"
        self.assertEqual(f.lines(self.evento("session.tool.input.started", sessionID="ses_principal0001", id="t1", name="shell")), [])
        self.assertEqual(
            f.lines(self.evento("session.tool.called", sessionID="ses_principal0001", id="t1", input={"command": "ls -la"})),
            [("main", "shell: ls -la")],
        )
        f.lines(self.evento("session.tool.input.started", sessionID="ses_principal0001", id="t2", name="write"))
        self.assertEqual(
            f.lines(self.evento("session.tool.called", sessionID="ses_principal0001", id="t2", input={"path": "/p/hola.txt", "content": "x"})),
            [("main", "write: /p/hola.txt")],
        )
        self.assertEqual(f.lines(self.evento("session.text.ended", sessionID="ses_principal0001", text="Hola\n  mundo")), [("main", "Hola mundo")])
        self.assertEqual(f.lines(self.evento("session.text.ended", sessionID="ses_principal0001", text="  ")), [])
        for ruido in ("session.text.delta", "session.step.started", "session.usage.updated", "project.updated", "session.reasoning.ended"):
            self.assertEqual(f.lines(self.evento(ruido, sessionID="ses_principal0001", delta="x")), [], ruido)

    def test_origen_de_un_subagente(self):
        f = opencode.ProgressFormatter()
        f.main_id = "ses_principal0001"
        f.lines(self.evento("session.created", sessionID="ses_hija00000a1b2", parentID="ses_principal0001", agent="explore"))
        lineas = f.lines(self.evento("session.text.ended", sessionID="ses_hija00000a1b2", text="miro"))
        self.assertEqual(lineas, [("explore a1b2", "miro")])

    def test_un_error_del_agente(self):
        f = opencode.ProgressFormatter()
        f.main_id = "ses_p"
        lineas = f.lines(self.evento("session.execution.failed", sessionID="ses_p", error={"type": "provider.auth", "message": "mala clave"}))
        self.assertEqual(lineas, [("main", "! Error del agente: provider.auth: mala clave")])


# --- prepare y vm -----------------------------------------------------------------------------------


class PrepareTest(unittest.TestCase):
    def args(self, **kw):
        base = dict(output="/tmp/as-oc-no-existe-xx", prompt="hola", prompt_file=None, agent="opencode", model=None,
                    timeout=None, project="/tmp", answerer=None, wait=None)
        base.update(kw)
        return argparse.Namespace(**base)

    def test_opencode_ya_vale(self):
        ctx = prepare.validate_run(self.args(model="opencode/big-pickle"))
        self.assertEqual((ctx.agent, ctx.model), ("opencode", "opencode/big-pickle"))
        self.assertEqual(prepare.validate_run(self.args(model="openrouter/openai/gpt-6")).model, "openrouter/openai/gpt-6")
        self.assertIsNone(prepare.validate_run(self.args()).model)

    def test_el_modelo_tiene_que_ser_proveedor_barra_modelo(self):
        for malo in ("big-pickle", "opencode/", "/big-pickle"):
            with self.subTest(modelo=malo):
                with self.assertRaises(UsageError) as cm:
                    prepare.validate_run(self.args(model=malo))
                self.assertIn("proveedor/modelo", str(cm.exception))

    def test_con_claude_el_modelo_sigue_siendo_libre(self):
        self.assertEqual(prepare.validate_run(self.args(agent="claude", model="haiku")).model, "haiku")


class VmTest(test_result.Base):
    def test_la_vm_se_crea_con_el_agente_opencode(self):
        v = vm.Vm(self.ctx(agent="opencode"))
        v.create()
        self.addCleanup(v.destroy)
        rest = self.fake.last_call("create").rest
        self.assertEqual(rest[rest.index("-t") + 2], "opencode")  # `sbx create ... -t <plantilla> opencode <workspaces>`
        self.assertEqual(self.fake.sandboxes()[0]["agent"], "opencode")

    def test_con_claude_sigue_igual(self):
        v = vm.Vm(self.ctx())
        v.create()
        self.addCleanup(v.destroy)
        self.assertEqual(self.fake.sandboxes()[0]["agent"], "claude")

    def test_el_claude_md_de_la_persona_va_al_agents_md_de_opencode(self):
        home = os.path.join(self.root, "home")
        os.makedirs(os.path.join(home, ".claude"))
        with open(os.path.join(home, ".claude", "CLAUDE.md"), "w", encoding="utf-8") as f:
            f.write("Habla en español.\n")
        v = vm.Vm(self.ctx(agent="opencode"), home=home)
        v.create()
        self.addCleanup(v.destroy)
        e = next(c for c in self.fake.calls("exec") if "sh" in c.exec["argv"])
        self.assertEqual(e.exec["argv"][:2], ["sh", "-c"])
        self.assertIn(">> /home/agent/.config/opencode/AGENTS.md", e.exec["argv"][2])
        self.assertNotIn(".claude/CLAUDE.md", e.exec["argv"][2])
        self.assertIn("agent-sandbox", "".join(e.stdin_lines))  # la cabecera de comentario es la misma que con Claude
        self.assertIn("Habla en español.", "".join(e.stdin_lines))


# --- el runner --------------------------------------------------------------------------------------


class RunnerBase(test_result.Base):
    def setUp(self):
        super().setUp()
        self.terminal = io.StringIO()

    def runner(self, ctx=None, **kw):
        ctx = ctx or self.ctx(agent="opencode", model=MODELO)
        kw.setdefault("terminal", self.terminal)
        kw.setdefault("terminal_input", None)
        kw.setdefault("poll_s", 0.02)
        kw.setdefault("api_poll_s", 0.05)
        kw.setdefault("confirm_s", 0.2)
        kw.setdefault("settle_s", 1.5)
        kw.setdefault("password", PASSWORD)
        self.status = status.Status(ctx, FalsaVm.name)
        r = opencode_runner.OpenCodeRunner(ctx, FalsaVm(), self.status, **kw)
        self.addCleanup(r.shutdown)
        self.r = r
        return r

    def lanzar(self, steps=None, ctx=None, opciones=None, **kw):
        self.fake.opencode(steps=steps or [], **(opciones or {}))
        r = self.runner(ctx, **kw)
        return r.run()

    def leer(self, *partes):
        with open(os.path.join(self.out, *partes), encoding="utf-8") as f:
            return f.read()

    def progreso(self):
        return self.leer("progress.log").splitlines()

    def eventos(self):
        return [json.loads(l) for l in self.leer("native", "opencode-events.jsonl").splitlines()]

    def llamadas_exec(self, texto):
        return [c for c in self.fake.calls("exec") if texto in " ".join(c.exec["argv"])]


class LanzarTest(RunnerBase):
    def test_fin_normal(self):
        o = self.lanzar([
            {"say": "Miro el proyecto."},
            {"tool": "shell", "input": {"command": "ls -la"}, "output": "a.txt"},
            {"tool": "write", "input": {"path": "/p/hola.txt", "content": "hola"}, "output": "Created",
             "writes": {os.path.join(self.proyecto, "hola.txt"): "hola"}},
            {"say": "Hecho."},
        ])
        self.assertEqual((o.stop, o.killed), (runner.FINISHED, False))
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertIsNone(o.opencode["error"])
        self.assertEqual(o.session_id, self.r.session_id)
        self.assertTrue(o.session_id.startswith("ses_"))
        self.assertEqual(o.agent_version, "2.5.1")
        self.assertIsNone(o.exit_code)  # el servidor sigue vivo hasta `shutdown()`
        self.assertIsNone(o.result)
        # El final se leyó tras el título: coste y tokens de la sesión.
        sesion = o.opencode["session"]
        self.assertEqual(sesion["cost"], 0.0123)
        self.assertEqual(sesion["tokens"]["input"], 100)
        self.assertEqual(result_mod.classify(o), ("completed", None))
        self.assertTrue(os.path.isfile(os.path.join(self.proyecto, "hola.txt")))

    def test_progreso_en_vivo_con_el_formato_de_claude(self):
        self.lanzar([
            {"say": "Miro."}, {"tool": "shell", "input": {"command": "ls -la"}, "output": ""},
            {"tool": "write", "input": {"path": "/p/hola.txt", "content": "x"}, "output": ""},
        ])
        lineas = self.progreso()
        self.assertRegex(lineas[0], r"^%s \[main\] OpenCode 2\.5\.1, modelo opencode/big-pickle$" % HORA)
        self.assertRegex(lineas[1], r"^%s \[main\] Miro\.$" % HORA)
        self.assertRegex(lineas[2], r"^%s \[main\] shell: ls -la$" % HORA)
        self.assertRegex(lineas[3], r"^%s \[main\] write: /p/hola\.txt$" % HORA)
        self.assertEqual(len(lineas), 4)
        self.assertEqual(self.terminal.getvalue(), self.leer("progress.log"))

    def test_los_eventos_se_guardan_en_native(self):
        o = self.lanzar([{"say": "hola"}])
        tipos = [e["type"] for e in self.eventos()]
        self.assertEqual(tipos[0], "server.connected")
        for tipo in ("session.execution.started", "session.text.ended", "session.execution.succeeded", "session.renamed"):
            self.assertIn(tipo, tipos)
        self.assertEqual(len(self.eventos()), o.events)

    def test_el_servidor_se_lanza_en_primer_plano_con_la_orden_del_contrato(self):
        self.lanzar([], ctx=self.ctx(agent="opencode", model=MODELO, timeout_s=100))
        servidor = self.llamadas_exec("opencode serve")
        self.assertEqual(len(servidor), 1)
        e = servidor[0].exec
        self.assertEqual(e["argv"][:3], ["env", "-u", "GH_TOKEN"])
        self.assertIn('OPENCODE_CONFIG_CONTENT={"permission":{"*":"allow"}}', e["argv"])
        self.assertIn("OPENCODE_SERVER_PASSWORD=" + PASSWORD, e["argv"])
        i = e["argv"].index("timeout")
        self.assertEqual(e["argv"][i + 1:], ["1000", "opencode", "serve", "--hostname", "127.0.0.1", "--port", "4096"])  # 100 + 900
        self.assertEqual(e["workdir"], self.proyecto)
        self.assertFalse(e["interactive"])

    def test_sin_timeout_no_hay_timeout_dentro(self):
        self.lanzar([])
        self.assertNotIn("timeout", self.llamadas_exec("opencode serve")[0].exec["argv"])

    def test_las_peticiones_van_por_sbx_exec_curl_con_la_contrasena(self):
        self.lanzar([{"say": "hola"}])
        curls = [c for c in self.llamadas_exec("curl") if "api/event" not in " ".join(c.exec["argv"])]
        self.assertTrue(curls)
        for c in curls:
            argv = c.exec["argv"]
            self.assertEqual(argv[0], "curl")
            self.assertEqual(argv[argv.index("-u") + 1], "opencode:" + PASSWORD)
            self.assertEqual(argv[argv.index("--noproxy") + 1], "*")
        # Los eventos: un `curl -N` con `timeout` dentro.
        sse = self.llamadas_exec("api/event")
        self.assertEqual(sse[0].exec["argv"][0], "timeout")
        self.assertIn("-N", sse[0].exec["argv"])
        # Nadie dio la ruta del proyecto de la VM con red publicada: no hay `--publish`.
        self.assertTrue(all("publish" not in " ".join(c.argv) for c in self.fake.calls("exec")))

    def test_sesion_con_el_modelo_partido_la_carpeta_y_los_permisos(self):
        self.lanzar([])
        creada = self.fake.opencode_requests("POST", "/api/session")[0]["body"]
        self.assertEqual(creada["model"], {"id": "big-pickle", "providerID": "opencode"})
        self.assertEqual(creada["location"], {"directory": self.proyecto})
        self.assertEqual(creada["permissions"], [{"action": "*", "resource": "*", "effect": "allow"}])
        prompt = self.fake.opencode_requests("POST", "/prompt")[0]
        self.assertEqual(prompt["body"], {"text": "haz algo"})
        self.assertIn(self.r.session_id, prompt["path"])

    def test_el_modelo_con_varias_barras_se_parte_en_la_primera(self):
        self.lanzar([], ctx=self.ctx(agent="opencode", model="openrouter/openai/gpt-6.3-astra"))
        creada = self.fake.opencode_requests("POST", "/api/session")[0]["body"]
        self.assertEqual(creada["model"], {"id": "openai/gpt-6.3-astra", "providerID": "openrouter"})

    def test_sin_modelo_va_el_de_opencode(self):
        self.lanzar([], ctx=self.ctx(agent="opencode"))
        creada = self.fake.opencode_requests("POST", "/api/session")[0]["body"]
        self.assertNotIn("model", creada)
        self.assertRegex(self.progreso()[0], r"modelo el de OpenCode$")

    def test_espera_a_que_el_servidor_responda(self):
        o = self.lanzar([{"say": "hola"}], opciones={"start_delay": 1.0})
        self.assertEqual(o.opencode["outcome"], "succeeded")
        infos = self.llamadas_exec("api/info")
        self.assertGreater(len(infos), 1)  # los primeros intentos, sin que escuche, se reintentan
        self.assertEqual(self.fake.opencode_requests("GET", "/api/info")[0]["auth"], "opencode:" + PASSWORD)

    def test_el_servidor_que_no_responde_es_un_error_de_opencode(self):
        self.fake.opencode(steps=[], start_delay=60)
        r = self.runner(start_timeout_s=0.8)
        with self.assertRaises(opencode.OpenCodeError) as cm:
            r.run()
        self.assertIn("no ha respondido", str(cm.exception))
        self.assertIsInstance(cm.exception, sbx.SbxError)  # acaba en infra_error
        self.assertEqual(hijos_del_falso(), [])  # lo dejó todo parado

    def test_el_servidor_rechaza_la_contrasena(self):
        self.fake.opencode(reject={"GET /api/info": [401, {"_tag": "UnauthorizedError"}]})
        with self.assertRaises(opencode.OpenCodeError) as cm:
            self.runner().run()
        self.assertIn("contraseña", str(cm.exception))
        self.assertNotIn(PASSWORD, str(cm.exception))

    def test_error_al_crear_la_sesion(self):
        self.fake.opencode(reject={"POST /api/session": [500, {"_tag": "UnknownError", "message": "boom"}]})
        with self.assertRaises(opencode.OpenCodeError) as cm:
            self.runner().run()
        self.assertIn("crear la sesión", str(cm.exception))
        self.assertIn("boom", str(cm.exception))
        self.assertEqual(hijos_del_falso(), [])

    def test_sbx_que_falla_no_enseña_la_contrasena(self):
        self.fake.configure(strict_exec=True)
        api = opencode.Api("no-existe", PASSWORD)
        with self.assertRaises(opencode.OpenCodeError) as cm:
            api.info()
        self.assertNotIn(PASSWORD, str(cm.exception))

    def test_la_contrasena_no_se_guarda_en_ningun_fichero(self):
        self.lanzar([{"say": "hola"}], opciones={"serve_prints_password": True})
        self.r.shutdown()
        for carpeta, _, nombres in os.walk(self.out):
            for nombre in nombres:
                with open(os.path.join(carpeta, nombre), encoding="utf-8", errors="replace") as f:
                    self.assertNotIn(PASSWORD, f.read(), nombre)
        log = self.leer("native", "opencode-server.log")
        self.assertIn("server listening on http://127.0.0.1:4096", log)
        self.assertIn("server password ***", log)

    def test_shutdown_para_el_servidor_y_los_eventos(self):
        self.lanzar([{"say": "hola"}])
        self.assertTrue(self.r.proc.poll() is None)  # sigue vivo para recoger
        self.assertTrue(hijos_del_falso())
        self.r.shutdown()
        self.assertEqual(hijos_del_falso(), [])
        self.r.shutdown()  # idempotente

    def test_la_contrasena_generada_es_distinta_cada_vez(self):
        a = opencode_runner.OpenCodeRunner(self.ctx(agent="opencode"), FalsaVm(), status.Status(self.ctx(agent="opencode"), FalsaVm.name))
        b = opencode_runner.OpenCodeRunner(self.ctx(agent="opencode"), FalsaVm(), status.Status(self.ctx(agent="opencode"), FalsaVm.name))
        self.assertNotEqual(a.password, b.password)
        self.assertGreaterEqual(len(a.password), 20)


class FinTest(RunnerBase):
    def test_un_error_del_modelo_acaba_como_failed(self):
        error = {"type": "provider.no-route", "message": "Model unavailable: opencode/no-existe"}
        o = self.lanzar([], opciones={"outcome": "failed", "error": error})
        self.assertEqual(o.stop, runner.FINISHED)
        self.assertEqual(o.opencode["outcome"], "failed")
        self.assertEqual(o.opencode["error"], error)
        estado, texto = result_mod.classify(o)
        self.assertEqual(estado, "failed")
        self.assertIn("provider.no-route", texto)
        self.assertIn("Model unavailable", texto)
        self.assertIn("! Error del agente: provider.no-route", self.leer("progress.log"))

    def test_no_se_da_por_acabado_con_un_subagente_activo(self):
        # El principal acaba enseguida, pero su subagente sigue trabajando 1,4 s: no se acaba hasta que termine.
        t0 = time.monotonic()
        o = self.lanzar([{"subagent": "explore", "for": 1.4}, {"say": "lanzado"}])
        self.assertGreaterEqual(time.monotonic() - t0, 1.3)
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertTrue(any("[explore " in l and "trabajando en la tarea" in l for l in self.progreso()))
        self.assertEqual(self.fake.opencode_requests("GET", "/api/session/active")[-1]["method"], "GET")

    def test_espera_a_que_llegue_el_titulo_para_tener_el_coste(self):
        # El título (con tokens y coste) llega 0,6 s tras el fin: se espera y la sesión final ya lo trae.
        o = self.lanzar([{"say": "hola"}], opciones={"title_delay": 0.6})
        self.assertEqual(o.opencode["session"]["cost"], 0.0123)

    def test_si_el_titulo_no_llega_se_acaba_a_los_settle_s(self):
        t0 = time.monotonic()
        o = self.lanzar([{"say": "hola"}], opciones={"title_delay": 30}, settle_s=0.6)
        self.assertLess(time.monotonic() - t0, 10)
        self.assertEqual(o.opencode["outcome"], "succeeded")
        self.assertEqual(o.opencode["session"]["cost"], 0)  # sin título, el coste todavía no está

    def test_parar_hace_interrupt_y_vuelve_con_stopped(self):
        self.fake.opencode(steps=[{"say": "empiezo"}, {"sleep": 60, "say": "nunca llega"}])
        r = self.runner()
        hilo = threading.Thread(target=lambda: setattr(self, "outcome", r.run()))
        hilo.start()
        for _ in range(300):
            if "empiezo" in self.terminal.getvalue():
                break
            time.sleep(0.02)
        r.request_stop("SIGINT")
        hilo.join(30)
        o = self.outcome
        self.assertEqual((o.stop, o.stop_detail), (runner.STOPPED, "SIGINT"))
        interrupts = self.fake.opencode_requests("POST", "/interrupt")
        self.assertEqual(len(interrupts), 1)
        self.assertIn(r.session_id, interrupts[0]["path"])
        self.assertEqual(o.opencode["outcome"], "interrupted")
        self.assertIn("session.execution.interrupted", [e["type"] for e in self.eventos()])  # también los de la parada
        self.assertEqual(result_mod.classify(o)[0], "stopped")
        self.assertNotIn("nunca llega", self.terminal.getvalue())

    def test_el_limite_del_host_hace_interrupt_y_acaba_en_timeout(self):
        t0 = time.monotonic()
        o = self.lanzar(
            [{"say": "empiezo"}, {"sleep": 60, "say": "nunca llega"}], host_limit_s=1.5, started_monotonic=t0,
        )
        self.assertEqual(o.stop, runner.HOST_TIMEOUT)
        self.assertLess(time.monotonic() - t0, 20)
        self.assertEqual(len(self.fake.opencode_requests("POST", "/interrupt")), 1)
        estado, texto = result_mod.classify(o, host_limit_s=1.5)
        self.assertEqual(estado, "timeout")

    def test_si_el_servidor_muere_acaba_sin_resultado(self):
        o = self.lanzar([{"sleep": 60}], opciones={"never_idle": True, "serve_exit_after": 1.0, "serve_code": 3})
        self.assertEqual(o.stop, runner.FINISHED)
        self.assertEqual(o.exit_code, 3)
        estado, texto = result_mod.classify(o)
        self.assertEqual(estado, "failed")
        self.assertIn("código 3", texto)

    def test_el_timeout_de_dentro_es_un_timeout(self):
        # `timeout` mata al servidor con 124 antes de que acabe la sesión.
        o = self.lanzar([{"sleep": 60}], opciones={"never_idle": True, "serve_exit_after": 0.8, "serve_code": 124})
        self.assertEqual(result_mod.classify(o, timeout_s=5)[0], "timeout")

    def test_sbx_no_pudo_lanzar_el_servidor(self):
        self.fake.exec_script(match="opencode serve", code=125, stderr=["error: sandbox not found"], read_stdin=False)
        self.fake.exec_script(match="curl", code=7, stderr=["curl: (7) refused"], read_stdin=False)
        o = self.runner().run()
        self.assertEqual(o.exit_code, 125)
        self.assertEqual(result_mod.classify(o)[0], "infra_error")


# --- Execution de punta a punta ------------------------------------------------------------------------


class EjecucionTest(test_result.RunBase):
    def setUp(self):
        super().setUp()
        self.fake.opencode(steps=[
            {"say": "Miro."},
            {"tool": "write", "input": {"path": "/p/hola.txt", "content": "hola"}, "output": "Created",
             "writes": {os.path.join(self.proyecto, "hola.txt"): "hola"}},
            {"say": "Hecho."},
        ])
        self.fake.set_version("sbx version v0.55.0 abc (build 1)")

    def ejecucion(self, **ctx):
        ctx.setdefault("model", MODELO)
        kw = dict(poll_s=0.02, api_poll_s=0.05, confirm_s=0.2, settle_s=1.5)
        return execution.Execution(self.ctx(agent="opencode", **ctx), terminal=io.StringIO(), runner_kwargs=kw)

    def test_run_completo(self):
        ex = self.ejecucion()
        self.assertEqual(self.correr(ex), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"], r["error"]), ("completed", 0, None))
        self.assertEqual((r["agent"], r["agent_version"], r["model_requested"]), ("opencode", "2.5.1", MODELO))
        self.assertTrue(r["session_id"].startswith("ses_"))
        self.assertEqual(r["cost_usd"], 0.0123)
        self.assertEqual(r["tokens"], {"input": 100, "output": 20, "cache_read": 30, "cache_write": 0, "reasoning": 5})
        self.assertEqual(r["models_used"], [MODELO])
        self.assertEqual(r["files_changed"], 1)
        self.assertIsNone(r["agent_exit_code"])
        self.assertIn("Estado: completed", self.stdout)
        self.assertTrue(os.path.isfile(self.res("native", "opencode-events.jsonl")))
        self.assertTrue(os.path.isfile(self.res("native", "opencode-server.log")))
        self.assertTrue(os.path.isfile(self.res("changes.patch")))
        self.assertFalse(os.path.exists(self.res("native", "claude-projects")))  # gancho: el export llega en la tarea 4
        self.assertEqual(self.output_status(), "completed")
        self.sin_vm()
        self.assertEqual(hijos_del_falso(), [])

    def output_status(self):
        return output_read(self.res("status.json"))["state"]

    def test_la_vm_se_crea_con_opencode_y_se_borra(self):
        self.assertEqual(self.correr(self.ejecucion()), 0, self.stderr)
        self.assertIn("opencode", self.fake.last_call("create").rest)
        self.assertNotIn("claude", self.fake.last_call("create").rest)
        self.assertIn("rm", self.fake.commands())
        self.sin_vm()

    def test_el_servidor_sigue_vivo_mientras_se_recoge_y_se_para_antes_de_borrar_la_vm(self):
        visto = {}
        original = execution.Execution._collect_opencode

        def recoger(ex):
            visto["vivo"] = ex.agent_runner.proc.poll() is None
            visto["sandbox"] = list(self.fake.sandbox_names())
            return original(ex)

        with unittest.mock.patch.object(execution.Execution, "_collect_opencode", recoger):
            self.assertEqual(self.correr(self.ejecucion()), 0, self.stderr)
        self.assertEqual(visto["vivo"], True)
        self.assertEqual(len(visto["sandbox"]), 1)
        self.assertEqual(hijos_del_falso(), [])

    def test_error_del_modelo_failed_con_el_error(self):
        self.fake.opencode(steps=[], outcome="failed", error={"type": "provider.auth", "message": "Incorrect API key"})
        self.assertEqual(self.correr(self.ejecucion()), 1)
        r = self.resultado()
        self.assertEqual(r["status"], "failed")
        self.assertIn("provider.auth", r["error"])
        self.assertEqual(r["tokens"]["input"], 100)  # lo barato de la sesión, aunque haya fallado

    def test_un_fallo_de_la_api_es_infra_error(self):
        self.fake.opencode(steps=[], reject={"POST /api/session": [500, {"_tag": "UnknownError", "message": "boom"}]})
        self.assertEqual(self.correr(self.ejecucion()), 5)
        r = self.resultado()
        self.assertEqual(r["status"], "infra_error")
        self.assertIn("Error de OpenCode", r["error"])
        self.assertNotIn(PASSWORD, json.dumps(r))
        self.sin_vm()
        self.assertEqual(hijos_del_falso(), [])

    def test_stop_hace_interrupt_recoge_y_borra_la_vm(self):
        self.fake.opencode(steps=[{"say": "empiezo"}, {"sleep": 60, "say": "nunca"}])
        ex = self.ejecucion()

        def parar():
            for _ in range(500):
                if ex.runner is not None and "empiezo" in ex.terminal.getvalue():
                    return ex.runner.request_stop("SIGTERM")
                time.sleep(0.02)

        threading.Thread(target=parar, daemon=True).start()
        self.assertEqual(self.correr(ex), 4)
        r = self.resultado()
        self.assertEqual((r["status"], r["error"]), ("stopped", "Parado (SIGTERM)."))
        self.assertEqual(len(self.fake.opencode_requests("POST", "/interrupt")), 1)
        self.sin_vm()
        self.assertEqual(hijos_del_falso(), [])

    def test_timeout_del_host(self):
        self.fake.opencode(steps=[{"say": "empiezo"}, {"sleep": 120, "say": "nunca"}])
        ex = self.ejecucion(timeout_s=1)
        ex.host_limit_s = 2.5
        self.assertEqual(self.correr(ex), 3)
        self.assertEqual(self.resultado()["status"], "timeout")
        self.sin_vm()

    def test_la_version_sale_de_la_api(self):
        self.fake.opencode(steps=[], version="9.9.9")
        self.assertEqual(self.correr(self.ejecucion()), 0, self.stderr)
        self.assertEqual(self.resultado()["agent_version"], "9.9.9")

    def test_si_la_api_no_dio_la_version_se_pregunta_a_opencode_version(self):
        self.fake.opencode(steps=[], version="9.9.9")
        ex = self.ejecucion()
        ex.vm.create()
        self.addCleanup(ex.vm.destroy)
        ex.outcome = None
        self.assertEqual(ex._read_agent_version(), "9.9.9")

    def test_por_la_linea_de_ordenes(self):
        err, out = io.StringIO(), io.StringIO()
        import contextlib
        from agent_sandbox import cli

        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
            codigo = cli.main([
                "run", "--output", self.out, "--prompt", "crea hola.txt", "--project", self.proyecto,
                "--agent", "opencode", "--model", MODELO, "--timeout", "120",
            ])
        self.assertEqual(codigo, 0, err.getvalue())
        self.assertEqual(self.resultado()["agent"], "opencode")
        self.assertIn("[main] write: /p/hola.txt", out.getvalue())

    def test_modelo_sin_proveedor_es_un_error_de_uso(self):
        import contextlib
        from agent_sandbox import cli

        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            codigo = cli.main(["run", "--output", self.out, "--prompt", "x", "--project", self.proyecto,
                               "--agent", "opencode", "--model", "big-pickle"])
        self.assertEqual(codigo, 2)
        self.assertIn("proveedor/modelo", err.getvalue())
        self.assertEqual(self.fake.sandbox_names(), [])


def output_read(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


if __name__ == "__main__":
    unittest.main()
