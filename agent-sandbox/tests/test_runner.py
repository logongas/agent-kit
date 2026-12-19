import argparse
import contextlib
import io
import json
import os
import re
import tempfile
import threading
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx

from agent_sandbox import claude, cli, output, prepare, result as result_mod, runner, status, vm

PLANTILLA = "docker.io/library/agent-sandbox"
CLAUDE = "claude -p"  # lo que casa con la orden del agente (y no con otras que mencionen `.claude`)
HORA = r"\d\d:\d\d:\d\d"


class FalsaVm:
    """Lo único que usa el runner de la VM: su nombre."""

    name = "agent-sandbox-proyecto-3fa9c1"


class Base(unittest.TestCase):
    def setUp(self):
        self.fake = fakesbx.FakeSbx(self)
        self.fake.add_template(PLANTILLA)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.proyecto = os.path.join(self.root, "proyecto")
        os.makedirs(self.proyecto)
        self.out = os.path.join(self.root, "resultados", "r1")
        os.makedirs(self.out)

    def ctx(self, **kw):
        base = dict(
            output=self.out, project=self.proyecto, prompt="haz algo útil ñ".encode("utf-8"),
            prompt_source="argument", prompt_file=None, agent="claude", model=None, timeout_s=None,
            answerer=None, wait_s=None, requested_at="2026-12-12T14:40:35Z",
        )
        base.update(kw)
        return prepare.RunContext(**base)

    def runner(self, ctx=None, **kw):
        ctx = ctx or self.ctx()
        self.terminal = io.StringIO()
        kw.setdefault("terminal", self.terminal)
        kw.setdefault("poll_s", 0.02)
        kw.setdefault("terminal_input", None)  # sin terminal: los tests no leen del teclado de quien los lanza
        self.status = status.Status(ctx, FalsaVm.name)
        self.ctx_ = ctx
        return runner.Runner(ctx, FalsaVm(), self.status, **kw)

    def lanzar(self, steps=None, ctx=None, claude_opts=None, **kw):
        """Prepara el claude falso, lanza el runner y devuelve el `RunOutcome`."""
        self.fake.claude(steps=steps or [], match=CLAUDE, **(claude_opts or {}))
        r = self.runner(ctx, **kw)
        self.r = r
        return r.run()

    def leer(self, *partes):
        with open(os.path.join(self.out, *partes), encoding="utf-8") as f:
            return f.read()

    def progreso(self):
        return self.leer("progress.log").splitlines()

    def exec_call(self):
        return self.fake.last_call("exec")


class ProcStatTest(unittest.TestCase):
    def test_campo_22_de_un_stat_normal(self):
        campos = ["S", "1", "2", "3"] + ["0"] * 15 + ["9876543"] + ["0"] * 10  # campos 3 a 22 y siguientes
        texto = "12345 (bash) " + " ".join(campos)
        self.assertEqual(status.parse_proc_stat_start(texto), 9876543)

    def test_nombre_con_espacios_y_parentesis(self):
        campos = ["S"] + ["0"] * 18 + ["4242"] + ["0"] * 5
        for nombre in ("(a b)", "(x) y (z", "))((", "a) 3 4 5 (b"):
            with self.subTest(nombre=nombre):
                texto = "77 (%s) %s\n" % (nombre, " ".join(campos))
                self.assertEqual(status.parse_proc_stat_start(texto), 4242)

    def test_basura_da_none(self):
        for texto in ("", "sin paréntesis", "1 (x) S 1 2", "1 (x) " + " ".join(["S"] + ["0"] * 18 + ["abc"])):
            with self.subTest(texto=texto):
                self.assertIsNone(status.parse_proc_stat_start(texto))

    def test_proceso_propio_y_proceso_que_no_existe(self):
        propio = status.proc_start()
        self.assertIsInstance(propio, int)
        self.assertEqual(propio, status.proc_start(os.getpid()))
        self.assertIsNone(status.proc_start(2 ** 22 + 12345))

    def test_watcher_info(self):
        info = status.watcher_info()
        self.assertEqual(info["pid"], os.getpid())
        self.assertEqual(info["pid_start"], status.proc_start())
        self.assertTrue(info["host"])


class StatusTest(Base):
    def test_escribe_el_formato_del_contrato(self):
        st = status.Status(self.ctx(), "agent-sandbox-x-1", started_at="2026-12-12T14:40:36Z")
        st.update(status.RUNNING)
        datos = output.read_json(os.path.join(self.out, "status.json"))
        self.assertEqual(list(datos), [
            "schema_version", "state", "updated_at", "started_at", "agent", "project", "output", "sandbox",
            "watcher", "pending_question",
        ])
        self.assertEqual(datos["schema_version"], 1)
        self.assertEqual(datos["state"], "running")
        self.assertRegex(datos["updated_at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertEqual(datos["started_at"], "2026-12-12T14:40:36Z")
        self.assertEqual((datos["agent"], datos["project"], datos["output"]), ("claude", self.proyecto, self.out))
        self.assertEqual(datos["sandbox"], "agent-sandbox-x-1")
        self.assertEqual(sorted(datos["watcher"]), ["host", "pid", "pid_start"])
        self.assertEqual(datos["watcher"]["pid"], os.getpid())
        self.assertIsNone(datos["pending_question"])

    def test_cada_cambio_de_estado_se_escribe_y_al_acabar_no_hay_pregunta(self):
        st = status.Status(self.ctx(), "s")
        st.update(status.WAITING_ANSWER, pending_question="001")
        datos = output.read_json(os.path.join(self.out, "status.json"))
        self.assertEqual((datos["state"], datos["pending_question"]), ("waiting_answer", "001"))
        st.update("completed")
        datos = output.read_json(os.path.join(self.out, "status.json"))
        self.assertEqual((datos["state"], datos["pending_question"]), ("completed", None))
        self.assertEqual([n for n in os.listdir(self.out) if n.startswith(".")], [])  # sin temporales


class ClaudeTest(unittest.TestCase):
    def test_argv_basico(self):
        self.assertEqual(claude.build_argv(), [
            "env", "-u", "GH_TOKEN", "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1", "claude", "-p", "--input-format", "stream-json", "--output-format",
            "stream-json", "--verbose", "--permission-prompt-tool", "stdio", "--dangerously-skip-permissions",
        ])

    def test_argv_con_timeout_y_modelo(self):
        argv = claude.build_argv("haiku", 90)
        self.assertEqual(argv[:7], ["env", "-u", "GH_TOKEN", "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1", "timeout", "90",
                                    "claude"])
        self.assertEqual(argv[-2:], ["--model", "haiku"])

    def test_argv_con_json_schema(self):
        esquema = '{\n  "type": "object"\n}\n'
        argv = claude.build_argv(json_schema=esquema)
        self.assertEqual(argv, claude.build_argv() + ["--json-schema", esquema])

    def test_mensajes_de_stdin(self):
        linea = claude.user_message("hola ñ")
        self.assertTrue(linea.endswith("\n"))
        self.assertEqual(json.loads(linea), {"type": "user", "message": {"role": "user", "content": "hola ñ"}})
        self.assertEqual(json.loads(claude.control_response("r1", claude.allow({"a": 1}))), {
            "type": "control_response", "response": {
                "subtype": "success", "request_id": "r1",
                "response": {"behavior": "allow", "updatedInput": {"a": 1}}},
        })
        self.assertEqual(json.loads(claude.control_response("r2", claude.deny("no")))["response"]["response"],
                         {"behavior": "deny", "message": "no"})
        self.assertEqual(json.loads(claude.control_error("r3", "x"))["response"],
                         {"subtype": "error", "request_id": "r3", "error": "x"})

    def test_parse_line(self):
        self.assertEqual(claude.parse_line('{"type":"x"}\n'), {"type": "x"})
        for texto in ("", "  \n", "no json", "[1, 2]", "42", '{"roto":'):
            with self.subTest(texto=texto):
                self.assertIsNone(claude.parse_line(texto))

    def test_one_line(self):
        self.assertEqual(claude.one_line("a\n\n  b\tc"), "a b c")
        largo = "x" * 500
        self.assertEqual(len(claude.one_line(largo)), 160)
        self.assertTrue(claude.one_line(largo).endswith("…"))
        self.assertEqual(claude.one_line("x" * 160), "x" * 160)

    def test_resumen_de_herramientas(self):
        casos = [
            ("Bash", {"command": "npm test", "description": "Corre los tests"}, "Bash: npm test"),
            ("Read", {"file_path": "src/app.ts", "offset": 3}, "Read: src/app.ts"),
            ("Grep", {"pattern": "TODO", "path": "src"}, "Grep: TODO"),
            ("Glob", {"pattern": "**/*.ts"}, "Glob: **/*.ts"),
            ("WebFetch", {"url": "https://example.com", "prompt": "resume"}, "WebFetch: https://example.com"),
            ("Agent", {"description": "Busca cosas", "prompt": "largo", "subagent_type": "Explore"}, "Agent: Busca cosas"),
            ("Skill", {"skill": "k-wiki"}, "Skill: k-wiki"),
            ("Raro", {"n": 3, "otra": "valor suelto"}, "Raro: valor suelto"),
            ("TodoWrite", {"todos": [{"x": 1}]}, "TodoWrite"),
            ("Bash", None, "Bash"),
            ("Bash", {"command": "ls\n  -la\n"}, "Bash: ls -la"),
            ("AskUserQuestion", {"questions": [{"question": "¿Cuál?"}]}, "AskUserQuestion: ¿Cuál?"),
        ]
        for nombre, entrada, esperado in casos:
            with self.subTest(nombre=nombre, entrada=entrada):
                self.assertEqual(claude.tool_summary(nombre, entrada), esperado)

    def test_resumen_largo_se_corta_a_160(self):
        resumen = claude.tool_summary("Bash", {"command": "echo " + "a" * 400})
        self.assertEqual(len(resumen), 160)

    def test_origen_de_un_subagente(self):
        f = claude.ProgressFormatter()
        self.assertEqual(f.source({"type": "assistant", "parent_tool_use_id": None}), "main")
        self.assertEqual(f.source({"type": "assistant"}), "main")
        real = {"parent_tool_use_id": "toolu_01ArNG", "agent_id": "a8d7c3a382cd1588b", "subagent_type": "Explore"}
        self.assertEqual(f.source(real), "Explore a8d7")
        # Sin agent_id ni subagent_type: el id del tool_use (sin `toolu_`) y el tipo del Agent que lo lanzó.
        f.lines({"type": "assistant", "message": {"content": [
            {"type": "tool_use", "id": "toolu_01Zz99", "name": "Agent", "input": {"subagent_type": "Plan"}}]}})
        self.assertEqual(f.source({"parent_tool_use_id": "toolu_01Zz99"}), "Plan 01Zz")
        self.assertEqual(f.source({"parent_tool_use_id": "toolu_unknown"}), "subagent unkn")

    def test_lineas_de_un_assistant_con_varios_bloques(self):
        f = claude.ProgressFormatter()
        evento = {"type": "assistant", "message": {"content": [
            {"type": "thinking", "thinking": "", "signature": "xx"},
            {"type": "text", "text": "Voy a mirar\nlos ficheros."},
            {"type": "tool_use", "id": "toolu_1", "name": "Bash", "input": {"command": "ls"}},
            {"type": "text", "text": "   "},
            "basura",
        ]}}
        self.assertEqual(f.lines(evento), [("main", "Voy a mirar los ficheros."), ("main", "Bash: ls")])
        self.assertEqual(f.tool_source("toolu_1"), "main")
        self.assertEqual(f.tool_source("toolu_x"), "main")

    def test_eventos_que_no_dan_linea_o_estan_rotos(self):
        f = claude.ProgressFormatter()
        for evento in (
            {"type": "user", "message": {"content": [{"type": "tool_result", "content": "x"}]}},
            {"type": "result", "subtype": "success"},
            {"type": "system", "subtype": "task_started"},
            {"type": "rate_limit_event"},
            {"type": "inventado"},
            {"type": "assistant"},
            {"type": "assistant", "message": None},
            {"type": "assistant", "message": {"content": "texto"}},
            {},
        ):
            with self.subTest(evento=evento):
                self.assertEqual(f.lines(evento), [])

    def test_init(self):
        f = claude.ProgressFormatter()
        self.assertEqual(
            f.lines({"type": "system", "subtype": "init", "model": "claude-haiku-5-5", "claude_code_version": "2.1.346"}),
            [("main", "Claude Code 2.1.346, modelo claude-haiku-5-5")],
        )

    def test_can_use_tool(self):
        evento = {"type": "control_request", "request_id": "r1", "request": {
            "subtype": "can_use_tool", "tool_name": "Bash", "input": {"command": "ls"}, "tool_use_id": "t1"}}
        self.assertEqual(claude.can_use_tool(evento), ("r1", "Bash", {"command": "ls"}, "t1"))
        self.assertIsNone(claude.can_use_tool({"type": "control_request", "request": {"subtype": "hook_callback"}}))
        self.assertIsNone(claude.can_use_tool({"type": "control_request"}))

    def test_result_ok(self):
        self.assertTrue(claude.result_ok({"subtype": "success", "is_error": False}))
        self.assertFalse(claude.result_ok({"subtype": "success", "is_error": True}))
        self.assertFalse(claude.result_ok({"subtype": "error_max_turns", "is_error": False}))
        self.assertFalse(claude.result_ok(None))

    def test_tiempo_restante(self):
        self.assertIsNone(runner.remaining_timeout(None, 0))
        self.assertEqual(runner.remaining_timeout(100, 0, now=30.2), 70)
        self.assertEqual(runner.remaining_timeout(100, 0, now=200), 1)


class ProgresoTest(Base):
    def test_progreso_del_stream_y_resultado(self):
        out = self.lanzar([
            {"say": "Voy a mirar el proyecto."},
            {"think": "pienso"},
            {"tool": "Bash", "input": {"command": "npm test"}, "output": "ok"},
            {"tool": "Read", "input": {"file_path": "src/app.ts"}, "output": "contenido"},
        ])
        self.assertEqual(out.stop, runner.FINISHED)
        self.assertEqual(out.exit_code, 0)
        self.assertFalse(out.killed)
        self.assertTrue(claude.result_ok(out.result))
        self.assertEqual(out.result["type"], "result")
        self.assertEqual(out.session_id, out.result["session_id"])
        self.assertEqual(out.agent_version, "2.1.346")
        self.assertEqual(out.init["subtype"], "init")

        lineas = self.progreso()
        self.assertEqual(len(lineas), 4, lineas)
        for linea in lineas:
            self.assertRegex(linea, r"^%s \[main\] " % HORA)
        self.assertRegex(lineas[0], r"^%s \[main\] Claude Code 2\.1\.346, modelo claude-haiku-5-5$" % HORA)
        self.assertRegex(lineas[1], r"\[main\] Voy a mirar el proyecto\.$")
        self.assertRegex(lineas[2], r"\[main\] Bash: npm test$")
        self.assertRegex(lineas[3], r"\[main\] Read: src/app\.ts$")
        # La terminal enseña lo mismo que progress.log.
        self.assertEqual(self.terminal.getvalue().splitlines(), lineas)

    def test_la_salida_original_se_guarda_tal_cual(self):
        out = self.lanzar([
            {"say": "hola"},
            {"raw": "esto no es json"},
            {"emit": {"type": "evento_inventado", "x": [1, 2]}},
            {"raw": '{"roto": '},
        ])
        lineas = self.leer("native", "claude-stream.jsonl").splitlines()
        self.assertEqual(len(lineas), out.lines)
        self.assertEqual(lineas[0].split('"')[3], "system")  # el init
        self.assertIn("esto no es json", lineas)
        self.assertIn('{"roto": ', lineas)
        self.assertIn(json.dumps({"type": "evento_inventado", "x": [1, 2]}, ensure_ascii=False), lineas)
        self.assertEqual(json.loads(lineas[-1])["type"], "result")
        self.assertEqual(out.events, out.lines - 2)
        # Las líneas raras no dan progreso ni rompen nada.
        self.assertEqual(len(self.progreso()), 2)  # init y el «hola»

    def test_eventos_de_un_subagente(self):
        sub = {"parent_tool_use_id": "toolu_01ArNG", "agent_id": "a8d7c3a382cd1588b", "subagent_type": "Explore"}
        self.lanzar([
            {"tool": "Agent", "input": {"description": "Busca", "subagent_type": "Explore", "prompt": "p"}, "output": "r"},
            {"emit": dict({"type": "assistant", "message": {"content": [
                {"type": "tool_use", "id": "toolu_s1", "name": "Read", "input": {"file_path": "src/app.ts"}}]}}, **sub)},
            {"emit": dict({"type": "user", "message": {"content": [
                {"type": "tool_result", "tool_use_id": "toolu_s1", "content": "x"}]}}, **sub)},
            {"say": "Listo."},
        ])
        lineas = self.progreso()
        self.assertRegex(lineas[1], r"\[main\] Agent: Busca$")
        self.assertRegex(lineas[2], r"\[Explore a8d7\] Read: src/app\.ts$")
        self.assertRegex(lineas[3], r"\[main\] Listo\.$")
        self.assertEqual(len(lineas), 4)

    def test_orden_y_entrada_del_agente(self):
        self.lanzar([{"say": "hola"}], ctx=self.ctx(model="haiku", project=self.proyecto))
        call = self.exec_call()
        self.assertEqual(call.exec["sandbox"], FalsaVm.name)
        self.assertTrue(call.exec["interactive"])
        self.assertEqual(call.exec["workdir"], self.proyecto)
        self.assertEqual(call.exec["argv"], claude.build_argv("haiku", None))
        self.assertEqual(call.exec["argv"][:3], ["env", "-u", "GH_TOKEN"])
        self.assertEqual(call.stdin_kind, "pipe")
        mensajes = call.stdin_messages()
        self.assertEqual(mensajes[0], {"type": "user", "message": {"role": "user", "content": "haz algo útil ñ"}})
        self.assertEqual(len(mensajes), 1)  # sin herramientas, nada más

    def test_el_timeout_de_dentro_es_lo_que_queda(self):
        t0 = time.monotonic() - 10
        self.lanzar([], ctx=self.ctx(timeout_s=100), started_monotonic=t0, host_limit_s=160)
        argv = self.exec_call().exec["argv"]
        self.assertEqual(argv[4], "timeout")
        self.assertIn(int(argv[5]), (90, 89))  # 100 - 10 s, por arriba

    def test_status_pasa_a_running(self):
        self.lanzar([])
        datos = output.read_json(os.path.join(self.out, "status.json"))
        self.assertEqual(datos["state"], "running")
        self.assertEqual(datos["sandbox"], FalsaVm.name)

    def test_cada_evento_se_ve_mientras_corre(self):
        # El primer evento llega y se ve antes de que el agente acabe (el segundo paso duerme).
        self.fake.claude(steps=[{"say": "primero"}, {"sleep": 1.0, "say": "segundo"}], match=CLAUDE)
        r = self.runner()
        visto = []

        def vigila():
            limite = time.monotonic() + 8
            while time.monotonic() < limite:
                try:
                    if "primero" in self.leer("progress.log"):
                        visto.append(time.monotonic())
                        return
                except FileNotFoundError:
                    pass
                time.sleep(0.02)

        hilo = threading.Thread(target=vigila)
        hilo.start()
        r.run()
        fin = time.monotonic()
        hilo.join()
        self.assertTrue(visto)
        self.assertLess(visto[0], fin - 0.5)


class PermisosTest(Base):
    def respuestas(self):
        return [m for m in self.exec_call().stdin_messages() if m.get("type") == "control_response"]

    def test_herramienta_normal_se_permite_con_su_entrada(self):
        entrada = {"command": "rm -rf /tmp/x"}
        out = self.lanzar([{"tool": "Bash", "input": entrada, "output": "hecho"}])
        resp = self.respuestas()
        self.assertEqual(len(resp), 1)
        self.assertEqual(resp[0]["response"]["subtype"], "success")
        self.assertEqual(resp[0]["response"]["response"], {"behavior": "allow", "updatedInput": entrada})
        # El claude falso vio el allow: el tool_result no es un error.
        self.assertIn('"is_error": false', self.leer("native", "claude-stream.jsonl"))
        self.assertTrue(claude.result_ok(out.result))

    def test_el_request_id_es_el_de_la_peticion(self):
        self.lanzar([{"tool": "Edit", "input": {"file_path": "a"}}])
        pedido = next(json.loads(l) for l in self.leer("native", "claude-stream.jsonl").splitlines()
                      if '"control_request"' in l)
        self.assertEqual(self.respuestas()[0]["response"]["request_id"], pedido["request_id"])

    def test_pregunta_sin_nadie_que_conteste_vence_wait_y_se_deniega_con_su_mensaje(self):
        preguntas = [{"question": "¿Qué base de datos uso?", "header": "BD", "multiSelect": False,
                      "options": [{"label": "H2", "description": "x"}, {"label": "PostgreSQL", "description": "y"}]}]
        out = self.lanzar([{"ask": preguntas}, {"say": "Elijo H2."}], ctx=self.ctx(wait_s=0.3), question_poll_s=0.05)
        resp = self.respuestas()
        self.assertEqual(len(resp), 1)
        self.assertEqual(resp[0]["response"]["response"], {"behavior": "deny", "message": claude.WAIT_EXPIRED_MESSAGE})
        self.assertIn("Nadie ha contestado a tiempo", claude.WAIT_EXPIRED_MESSAGE)
        # El agente recibió el deny (el tool_result es un error con ese mensaje) y siguió hasta el result.
        stream = self.leer("native", "claude-stream.jsonl")
        self.assertIn("Nadie ha contestado a tiempo", stream)
        self.assertTrue(claude.result_ok(out.result))
        lineas = self.progreso()
        self.assertTrue(any(re.search(r"\[main\] AskUserQuestion: ¿Qué base de datos uso\?$", l) for l in lineas), lineas)
        self.assertTrue(any(re.search(r"\[main\] \? Pregunta 001: ¿Qué base de datos uso\?$", l) for l in lineas), lineas)
        self.assertTrue(any(re.search(r"\[main\] ✓ Respuesta 001 \(wait_expired\)", l) for l in lineas), lineas)

    def test_pregunta_de_un_subagente_sale_con_su_origen(self):
        sub = {"parent_tool_use_id": "toolu_01ArNG", "agent_id": "a8d7c3a382cd1588b", "subagent_type": "Explore"}
        self.lanzar([
            {"emit": dict({"type": "assistant", "message": {"content": [
                {"type": "tool_use", "id": "toolu_q", "name": "AskUserQuestion",
                 "input": {"questions": [{"question": "¿Sí?"}]}}]}}, **sub)},
            {"emit": {"type": "control_request", "request_id": "rq", "request": {
                "subtype": "can_use_tool", "tool_name": "AskUserQuestion", "tool_use_id": "toolu_q",
                "input": {"questions": [{"question": "¿Sí?"}]}}}},
            {"wait_stdin": True},
        ], ctx=self.ctx(wait_s=0.3), question_poll_s=0.05)
        self.assertTrue(any(re.search(r"\[Explore a8d7\] \? Pregunta 001: ¿Sí\?", l) for l in self.progreso()))
        self.assertEqual(self.respuestas()[0]["response"]["request_id"], "rq")

    def test_otra_clase_de_peticion_recibe_un_error(self):
        self.lanzar([
            {"emit": {"type": "control_request", "request_id": "rh", "request": {"subtype": "hook_callback"}}},
            {"wait_stdin": True},
        ])
        resp = self.respuestas()
        self.assertEqual(resp[0]["response"]["subtype"], "error")
        self.assertEqual(resp[0]["response"]["request_id"], "rh")


class FinTest(Base):
    def test_con_el_result_se_cierra_stdin_y_se_espera_al_proceso(self):
        # El falso espera a que se cierre stdin tras el result: si no se cerrase, no acabaría.
        t = time.monotonic()
        out = self.lanzar([{"say": "fin"}], claude_opts={"result": {"result": "Todo hecho.", "total_cost_usd": 0.5}})
        self.assertLess(time.monotonic() - t, 10)
        self.assertEqual(out.result["result"], "Todo hecho.")
        self.assertEqual(out.exit_code, 0)
        self.assertFalse(out.killed)

    def test_result_de_error(self):
        out = self.lanzar([], claude_opts={"result": {"subtype": "error_during_execution", "is_error": True}})
        self.assertFalse(claude.result_ok(out.result))
        self.assertEqual(result_mod.classify(out)[0], "failed")

    def test_el_codigo_de_salida_del_proceso_se_devuelve(self):
        self.fake.exec_script(match=CLAUDE, code=124, stdout=[], read_stdin=False)
        out = self.runner().run()
        self.assertEqual(out.exit_code, 124)
        self.assertIsNone(out.result)
        self.assertEqual(result_mod.classify(out)[0], "timeout")

    def test_proceso_que_muere_sin_result(self):
        out = self.lanzar([{"say": "empiezo"}, {"exit": 137}])
        self.assertIsNone(out.result)
        self.assertEqual(out.exit_code, 137)
        self.assertEqual(out.stop, runner.FINISHED)
        self.assertEqual(result_mod.classify(out)[0], "failed")

    def test_sbx_no_lanza_la_orden(self):
        self.fake.configure(strict_exec=True)  # el sandbox no existe: sbx sale con 125
        out = self.runner().run()
        self.assertEqual(out.exit_code, 125)
        self.assertIsNone(out.result)
        self.assertTrue(any("not found" in l for l in out.stderr_tail), out.stderr_tail)
        self.assertIn("not found", self.leer("native", "claude-stderr.log"))

    def test_sbx_que_no_existe_es_una_sbxerror(self):
        from agent_sandbox import sbx

        with unittest.mock.patch.dict(os.environ, {"PATH": "/nonexistent"}):
            with self.assertRaises(sbx.SbxError):
                self.runner().run()
        # Sin proceso, los ficheros quedan cerrados y la ejecución puede limpiarse.
        self.assertTrue(os.path.exists(os.path.join(self.out, "progress.log")))

    def test_stderr_se_guarda(self):
        self.fake.exec_script(match=CLAUDE, code=1, stderr=["linea uno", "linea dos"], read_stdin=False)
        out = self.runner().run()
        self.assertEqual(out.stderr_tail, ["linea uno", "linea dos"])
        self.assertEqual(self.leer("native", "claude-stderr.log"), "linea uno\nlinea dos\n")

    def test_limite_del_host_mata_al_agente(self):
        t = time.monotonic()
        out = self.lanzar([{"say": "empiezo"}, {"sleep": 30, "say": "tardo"}], host_limit_s=1.0)
        self.assertLess(time.monotonic() - t, 15)
        self.assertEqual(out.stop, runner.HOST_TIMEOUT)
        self.assertTrue(out.killed)
        self.assertIsNone(out.exit_code)
        self.assertIsNone(out.result)
        self.assertEqual(result_mod.classify(out)[0], "timeout")
        self.assertIn("empiezo", self.leer("progress.log"))  # lo que había se conserva

    def test_request_stop_para_al_agente(self):
        self.fake.claude(steps=[{"say": "empiezo"}, {"sleep": 30, "say": "tardo"}], match=CLAUDE)
        r = self.runner()
        threading.Timer(0.7, r.request_stop, args=("SIGINT",)).start()
        t = time.monotonic()
        out = r.run()
        self.assertLess(time.monotonic() - t, 15)
        self.assertEqual((out.stop, out.stop_detail, out.killed), (runner.STOPPED, "SIGINT", True))
        self.assertEqual(result_mod.classify(out)[0], "stopped")

    def test_request_stop_antes_de_empezar_vale(self):
        self.fake.claude(steps=[{"sleep": 30, "say": "tardo"}], match=CLAUDE)
        r = self.runner()
        r.request_stop("stop")
        r.request_stop("otra")  # la primera es la que vale
        out = r.run()
        self.assertEqual((out.stop, out.stop_detail), (runner.STOPPED, "stop"))

    def test_si_no_acaba_tras_el_result_se_mata(self):
        # El falso espera a que se cierre stdin tras el result; con `close_stdin` anulado no acaba solo.
        self.fake.claude(steps=[], match=CLAUDE)
        r = self.runner(exit_grace_s=0.5)
        r.close_stdin = lambda: None
        t = time.monotonic()
        out = r.run()
        self.assertLess(time.monotonic() - t, 15)
        self.assertTrue(out.killed)
        self.assertIsNone(out.exit_code)
        self.assertIsNotNone(out.result)
        self.assertEqual(out.stop, runner.FINISHED)

    def test_on_tick_se_llama(self):
        veces = []
        self.fake.claude(steps=[{"sleep": 0.3}], match=CLAUDE)
        self.runner(on_tick=lambda: veces.append(1)).run()
        self.assertGreater(len(veces), 3)

    def test_set_state_escribe_status(self):
        r = self.runner()
        r.set_state(status.WAITING_ANSWER, pending_question="001")
        datos = output.read_json(os.path.join(self.out, "status.json"))
        self.assertEqual((datos["state"], datos["pending_question"]), ("waiting_answer", "001"))


class CmdRunTest(Base):
    """`run` de punta a punta con la VM de verdad (contra el sbx falso)."""

    def setUp(self):
        super().setUp()
        home = os.path.join(self.root, "home")
        os.makedirs(home)
        patch = unittest.mock.patch.dict(os.environ, {"HOME": home})
        patch.start()
        self.addCleanup(patch.stop)

    def lanzar(self, *extra):
        err, out = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
            codigo = cli.main(["run", "--output", os.path.join(self.root, "res"), "--prompt", "haz algo",
                               "--project", self.proyecto, *extra])
        return codigo, out.getvalue(), err.getvalue()

    def res(self, *partes):
        return os.path.join(self.root, "res", *partes)

    def test_run_completo(self):
        self.fake.claude(match=CLAUDE, steps=[
            {"say": "Miro."}, {"tool": "Bash", "input": {"command": "ls"}, "output": "a.txt"},
        ], result={"result": "Hay un fichero."})
        codigo, out, err = self.lanzar("--model", "haiku")
        self.assertEqual(codigo, 0, err)
        self.assertIn("[main] Bash: ls", out)
        self.assertIn("Hay un fichero.", out)
        with open(self.res("progress.log"), encoding="utf-8") as f:
            self.assertEqual(f.read().count("\n"), 3)
        self.assertTrue(os.path.exists(self.res("native", "claude-stream.jsonl")))
        datos = output.read_json(self.res("status.json"))
        self.assertEqual(datos["state"], "completed")
        self.assertIsNone(datos["pending_question"])
        self.assertTrue(datos["sandbox"].startswith("agent-sandbox-proyecto-"))
        # Se creó, se usó y se borró la VM; el agente se lanzó con el modelo.
        self.assertEqual(self.fake.sandbox_names(), [])
        orden = self.fake.commands()
        self.assertLess(orden.index("create"), orden.index("exec"))
        self.assertLess(orden.index("exec"), orden.index("rm"))
        self.assertIn("haiku", self.fake.agent_call().exec["argv"])
        self.assertEqual(self.fake.agent_call().exec["sandbox"], datos["sandbox"])

    def test_result_de_error_sale_con_1(self):
        self.fake.claude(match=CLAUDE, steps=[], result={"is_error": True, "subtype": "error_during_execution"})
        codigo, _, _ = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "failed")
        self.assertEqual(self.fake.sandbox_names(), [])

    def test_fallo_de_sbx_sale_con_5_y_no_deja_la_vm(self):
        self.fake.respond("policy allow", code=1, stderr="error: boom")
        codigo, _, err = self.lanzar()
        self.assertEqual(codigo, 5)
        self.assertIn("boom", err)
        self.assertEqual(output.read_json(self.res("status.json"))["state"], "infra_error")
        self.assertEqual(self.fake.sandbox_names(), [])

    def test_sin_plantilla_sale_con_5(self):
        fake = fakesbx.FakeSbx(self)  # sin la plantilla propia
        codigo, _, err = self.lanzar()
        self.assertEqual(codigo, 5)
        self.assertIn("setup", err)

    def test_timeout_dentro_y_limite_del_host(self):
        self.fake.claude(match=CLAUDE, steps=[], result={})
        self.lanzar("--timeout", "300")
        argv = self.fake.agent_call().exec["argv"]
        self.assertEqual(argv[4], "timeout")
        self.assertIn(int(argv[5]), (300, 299))

    def test_sin_timeout_no_se_usa_timeout(self):
        self.fake.claude(match=CLAUDE, steps=[])
        self.lanzar()
        self.assertNotIn("timeout", self.fake.agent_call().exec["argv"])

    def test_gh_token_se_quita(self):
        self.fake.claude(match=CLAUDE, steps=[])
        self.lanzar()
        self.assertEqual(self.fake.agent_call().exec["argv"][:3], ["env", "-u", "GH_TOKEN"])


if __name__ == "__main__":
    unittest.main()
