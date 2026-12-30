"""El registro de ejecuciones de la máquina (registry.py) y `busy` en `run`.

Todo con un `XDG_STATE_HOME` temporal (nunca el `~/.local/state` real). Las pruebas en proceso usan el sbx
falso donde hace falta; las de «dos `run` a la vez» lanzan procesos de verdad con un claude falso lento.
"""

import argparse
import contextlib
import fcntl
import io
import json
import os
import signal
import subprocess
import sys
import tempfile
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx

from agent_sandbox import VERSION, cli, execution, output, prepare, registry, sbx, status
from agent_sandbox.errors import BusyError

PLANTILLA = "docker.io/library/agent-sandbox"
CLAUDE = "claude -p"


def args(**kw):
    base = dict(output=None, prompt="haz algo", prompt_file=None, agent="claude", model=None, timeout=None,
                project=None, answerer=None, wait=None)
    base.update(kw)
    return argparse.Namespace(**base)


class Base(unittest.TestCase):
    """Un `XDG_STATE_HOME` y un `HOME` temporales, y carpetas de juguete."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.home = self.mkdir("home")
        patch = unittest.mock.patch.dict(
            os.environ, {"XDG_STATE_HOME": os.path.join(self.root, "estado"), "HOME": self.home},
        )
        patch.start()
        self.addCleanup(patch.stop)
        self.n = 0

    def mkdir(self, *partes):
        ruta = os.path.join(self.root, *partes)
        os.makedirs(ruta, exist_ok=True)
        return ruta

    def ctx(self, project, output_dir=None):
        """Un `RunContext` validado (`validate_run`) para `project`; `--output` no se crea."""
        self.n += 1
        salida = output_dir or os.path.join(self.root, "resultados", "r%d" % self.n)
        return prepare.validate_run(args(output=salida, project=project))

    def claim(self, project, **kw):
        return registry.claim(self.ctx(project), **kw)

    def assertBusy(self, project, ocupa=None):
        ctx = self.ctx(project)
        with self.assertRaises(BusyError) as c:
            registry.claim(ctx)
        self.assertFalse(os.path.exists(ctx.output), "busy no toca --output")
        self.assertNotIn(ctx.output, [e.output for e in registry.load_entries()], "busy no deja entrada")
        if ocupa is not None:
            self.assertEqual(c.exception.entry.output, ocupa.entry.output)
        return str(c.exception)


class ClaimTest(Base):
    def test_apunta_la_entrada_con_el_contrato(self):
        proyecto = self.mkdir("p")
        ctx = self.ctx(proyecto)
        c = registry.claim(ctx)
        ruta = os.path.join(self.root, "estado", "agent-sandbox", "runs", registry.entry_id(ctx.output) + ".json")
        self.assertEqual(ruta, c.entry.path)
        datos = output.read_json(ruta)
        self.assertEqual(list(datos)[0], "schema_version")
        self.assertEqual(datos["schema_version"], 1)
        self.assertEqual((datos["output"], datos["project"], datos["agent"]), (ctx.output, proyecto, "claude"))
        self.assertIsNone(datos["sandbox"])
        self.assertEqual(datos["watcher"], {"pid": os.getpid(), "pid_start": status.proc_start()})
        self.assertRegex(datos["started_at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertTrue(os.path.isfile(os.path.join(self.root, "estado", "agent-sandbox", "registry.lock")))
        self.assertEqual([e.output for e in registry.load_entries()], [ctx.output])
        self.assertFalse(os.path.exists(ctx.output))

    def test_el_nombre_de_la_entrada_es_el_sha1_de_la_ruta(self):
        import hashlib
        self.assertEqual(registry.entry_id("/a/b"), hashlib.sha1(b"/a/b").hexdigest())

    def test_misma_carpeta_esta_ocupada(self):
        p = self.mkdir("p")
        primera = self.claim(p)
        texto = self.assertBusy(p, primera)
        self.assertIn(primera.entry.output, texto)
        self.assertIn(p, texto)

    def test_el_padre_esta_ocupado_si_la_hija_corre(self):
        hija = self.mkdir("repo", "sub", "hija")
        primera = self.claim(hija)
        self.assertBusy(os.path.join(self.root, "repo"), primera)
        self.assertBusy(os.path.join(self.root, "repo", "sub"), primera)

    def test_la_hija_esta_ocupada_si_el_padre_corre(self):
        padre = self.mkdir("repo")
        hija = self.mkdir("repo", "sub", "hija")
        primera = self.claim(padre)
        texto = self.assertBusy(hija, primera)
        self.assertIn(padre, texto)
        self.assertIn(hija, texto)  # dice con cuál se solapa

    def test_dos_worktrees_hermanos_se_dejan(self):
        a = self.mkdir("repo-wt-issue_1")
        b = self.mkdir("repo-wt-issue_2")
        con_a, con_b = self.claim(a), self.claim(b)
        self.assertEqual(len(registry.load_entries()), 2)
        con_a.release(), con_b.release()

    def test_se_compara_por_componentes_no_por_texto(self):
        # /x/foo no contiene /x/foobar.
        foo, foobar = self.mkdir("x", "foo"), self.mkdir("x", "foobar")
        self.claim(foo)
        self.claim(foobar)
        self.assertEqual(len(registry.load_entries()), 2)
        self.assertFalse(registry.projects_overlap(foo, foobar))
        self.assertTrue(registry.projects_overlap(foo, os.path.join(foo, "a")))
        self.assertTrue(registry.projects_overlap("/", foo))

    def test_las_rutas_son_reales(self):
        p = self.mkdir("p")
        enlace = os.path.join(self.root, "enlace")
        os.symlink(p, enlace)
        primera = self.claim(p)
        self.assertBusy(enlace, primera)  # el mismo proyecto por un enlace
        self.assertBusy(os.path.join(enlace, "."), primera)

    def test_la_misma_carpeta_de_resultados_esta_ocupada(self):
        salida = os.path.join(self.root, "res")
        c = registry.claim(self.ctx(self.mkdir("b"), salida))
        with self.assertRaises(BusyError) as e:
            registry.claim(self.ctx(self.mkdir("c"), salida))
        self.assertIn("misma carpeta de resultados", str(e.exception))
        c.release()

    def test_al_soltar_se_puede_volver_a_lanzar(self):
        p = self.mkdir("p")
        primera = self.claim(p)
        self.assertBusy(p)
        primera.release()
        self.assertEqual(registry.load_entries(), [])
        self.claim(p)

    def test_release_es_idempotente_y_el_with_la_quita(self):
        p = self.mkdir("p")
        with self.claim(p) as c:
            self.assertEqual(len(registry.load_entries()), 1)
        self.assertEqual(registry.load_entries(), [])
        c.release()
        c.release()

    def test_el_with_la_quita_con_una_excepcion_y_con_ctrl_c(self):
        p = self.mkdir("p")
        for excepcion in (RuntimeError("x"), KeyboardInterrupt()):
            with self.assertRaises(type(excepcion)):
                with self.claim(p):
                    raise excepcion
            self.assertEqual(registry.load_entries(), [])

    def test_release_no_lanza_si_no_puede(self):
        c = self.claim(self.mkdir("p"))
        with unittest.mock.patch.object(registry, "remove_entry", side_effect=PermissionError(13, "no")):
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                c.release()
        self.assertIn("no se pudo quitar", err.getvalue())

    def test_set_sandbox_actualiza_la_entrada(self):
        c = self.claim(self.mkdir("p"))
        c.set_sandbox("agent-sandbox-p-3fa9c1")
        self.assertEqual(registry.find_entry(c.entry.output).sandbox, "agent-sandbox-p-3fa9c1")
        self.assertEqual(output.read_json(c.entry.path)["sandbox"], "agent-sandbox-p-3fa9c1")
        # Sin dejar temporales en runs/.
        self.assertEqual([n for n in os.listdir(registry.runs_dir()) if n.startswith(".")], [])

    def test_set_sandbox_no_resucita_una_entrada_quitada(self):
        c = self.claim(self.mkdir("p"))
        c.release()
        c.set_sandbox("agent-sandbox-p-3fa9c1")
        self.assertEqual(registry.load_entries(), [])
        c = self.claim(self.mkdir("q"))
        os.unlink(c.entry.path)  # otro proceso la quitó
        c.set_sandbox("agent-sandbox-q-111111")
        self.assertEqual(registry.load_entries(), [])

    def test_las_entradas_ilegibles_se_quitan(self):
        self.claim(self.mkdir("p"))
        carpeta = registry.runs_dir()
        for nombre, contenido in (("roto.json", "{no"), ("otro.json", '{"schema_version": 1}'), ("lista.json", "[]")):
            with open(os.path.join(carpeta, nombre), "w") as f:
                f.write(contenido)
        with open(os.path.join(carpeta, ".x.json.tmp-1-ab"), "w") as f:  # un temporal a medias
            f.write("{")
        self.assertEqual(len(registry.load_entries()), 1)
        self.assertEqual(sorted(os.listdir(carpeta))[0], ".x.json.tmp-1-ab")
        self.assertEqual(len(os.listdir(carpeta)), 2)

    def test_sin_registro_no_hay_entradas(self):
        self.assertEqual(registry.load_entries(), [])
        self.assertEqual(registry.live_entries(), [])


class OrphanTest(Base):
    """Qué es una huérfana, y que `claim` las limpia antes de decidir `busy` (la limpieza en sí, en `CleanupOrphanTest`)."""

    def pid_muerto(self):
        proc = subprocess.Popen([sys.executable, "-c", "pass"])
        proc.wait()
        return proc.pid

    def apuntar(self, project, watcher):
        c = registry.claim(self.ctx(project), watcher=watcher)
        return c

    def test_pid_muerto_es_huerfana_y_no_ocupa(self):
        p = self.mkdir("p")
        vieja = self.apuntar(p, {"pid": self.pid_muerto(), "pid_start": 12345})
        self.assertTrue(registry.is_orphan(vieja.entry))
        nueva = self.claim(p)
        self.assertEqual([e.output for e in registry.load_entries()], [nueva.entry.output])

    def test_pid_reutilizado_es_huerfana(self):
        # El pid existe (es este proceso) pero con otro `pid_start`: es otro proceso.
        p = self.mkdir("p")
        vieja = self.apuntar(p, {"pid": os.getpid(), "pid_start": status.proc_start() + 1})
        self.assertTrue(registry.is_orphan(vieja.entry))
        self.claim(p)
        self.assertEqual(len(registry.load_entries()), 1)

    def test_vigilante_vivo_no_es_huerfana(self):
        c = self.claim(self.mkdir("p"))
        self.assertFalse(registry.is_orphan(c.entry))
        hijo = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
        self.addCleanup(hijo.wait)
        self.addCleanup(hijo.kill)
        viva = self.apuntar(self.mkdir("q"), status.watcher_info(hijo.pid))
        self.assertFalse(registry.is_orphan(viva.entry))
        self.assertBusy(self.mkdir("q"), viva)

    def test_un_zombi_no_esta_vivo(self):
        hijo = subprocess.Popen([sys.executable, "-c", "pass"])
        self.addCleanup(hijo.wait)
        info = status.watcher_info(hijo.pid)
        fin = time.monotonic() + 10
        while registry._proc_state(hijo.pid) != "Z" and time.monotonic() < fin:  # acaba y nadie lo recoge
            time.sleep(0.02)
        self.assertEqual(registry._proc_state(hijo.pid), "Z")
        self.assertFalse(registry.watcher_alive(hijo.pid, info["pid_start"]))

    def test_sin_pid_start_se_mira_solo_el_pid(self):
        self.assertTrue(registry.watcher_alive(os.getpid(), None))
        self.assertFalse(registry.watcher_alive(self.pid_muerto(), None))
        self.assertFalse(registry.watcher_alive(0, None))

    def test_reap_orphans_llama_al_gancho_y_quita_la_entrada(self):
        viva = self.claim(self.mkdir("q"))
        vieja = self.apuntar(self.mkdir("p"), {"pid": self.pid_muerto(), "pid_start": 1})  # tras `viva`: claim limpia
        vistas = []
        with unittest.mock.patch.object(registry, "cleanup_orphan", side_effect=lambda e, *a, **k: vistas.append(e)):
            with registry.lock():
                restantes = registry.reap_orphans(registry.load_entries())
        self.assertEqual([e.output for e in vistas], [vieja.entry.output])
        self.assertEqual([e.output for e in restantes], [viva.entry.output])
        self.assertEqual([e.output for e in registry.load_entries()], [viva.entry.output])

    def test_live_entries_limpia_y_devuelve_las_vivas(self):
        viva = self.claim(self.mkdir("q"))
        self.apuntar(self.mkdir("p"), {"pid": self.pid_muerto(), "pid_start": 1})
        self.assertEqual(len(registry.load_entries()), 2)
        self.assertEqual([e.output for e in registry.live_entries()], [viva.entry.output])


class CleanupOrphanTest(Base):
    """`cleanup_orphan`: lo que se hace con una ejecución cuyo vigilante murió (VM, `result.json`, `status.json`)."""

    START = "2026-12-12T10:00:00Z"
    NOW = "2026-12-12T10:01:30Z"

    def setUp(self):
        super().setUp()
        self.sbx = fakesbx.FakeSbx(self)  # su XDG_STATE_HOME pisa el de Base: es el que usa el registro
        self.proyecto = self.mkdir("proyecto")

    def pid_muerto(self):
        proc = subprocess.Popen([sys.executable, "-c", "pass"])
        proc.wait()
        return proc.pid

    def huerfana(self, *, sandbox="agent-sandbox-proyecto-3fa9c1", estado=status.RUNNING, pregunta=None,
                 con_output=True, con_status=True, watcher=None, model=None):
        """Una ejecución con su carpeta de resultados, su sandbox en el sbx falso (con una regla de red) y su
        entrada en el registro, con un vigilante muerto (o el que se dé). Devuelve `(ctx, entry)`."""
        self.n += 1
        salida = os.path.join(self.root, "resultados", "h%d" % self.n)
        ctx = prepare.validate_run(args(output=salida, project=self.proyecto, model=model))
        watcher = watcher or {"pid": self.pid_muerto(), "pid_start": 12345}
        entry = registry.claim(ctx, watcher=watcher, now=self.START).entry
        if con_output:
            prepare.create_run(ctx, now=self.START)
            if con_status:
                st = status.Status(ctx, sandbox, started_at=self.START, watcher={**watcher, "host": "mi-portatil"})
                st.update(estado, pending_question=pregunta)
        if sandbox:
            self.sbx.add_sandbox(sandbox, workspaces=[self.proyecto])
            self.sbx.add_rule(sandbox, "allow", "**")
            registry.Claim(entry).set_sandbox(sandbox)
            entry.sandbox = sandbox
        return ctx, entry

    def limpiar(self, entry, *a, **kw):
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr), registry.lock():
            cleanup = registry.finish_entry(entry, *a, now=self.NOW, **kw)
        return cleanup, stderr.getvalue()

    @staticmethod
    def raw(path):
        with open(path, "rb") as f:
            return f.read()

    def result(self, ctx):
        return output.read_json(ctx.path(output.RESULT))

    def status_json(self, ctx):
        return output.read_json(ctx.path(output.STATUS))

    def comprueba_infra_error(self, ctx):
        r = self.result(ctx)
        self.assertEqual(list(r)[0], "schema_version")
        self.assertEqual((r["status"], r["exit_code"]), ("infra_error", 5))
        self.assertIn("huérfana", r["error"])
        self.assertIn("murió sin acabarla", r["error"])
        self.assertEqual((r["started_at"], r["finished_at"], r["duration_ms"]), (self.START, self.NOW, 90000))
        self.assertEqual((r["agent"], r["project"], r["host"]), ("claude", self.proyecto, "mi-portatil"))
        for campo in ("agent_exit_code", "agent_version", "final_message", "tokens", "cost_usd", "models", "turns",
                      "session_id", "git_branch", "git_commit",
                      "waiting_ms", "duration_api_ms", "result_subtype", "is_error", "agent_duration_ms",
                      "permission_denials", "prompts"):
            self.assertIsNone(r[campo], campo)
        self.assertEqual(r["executor_version"], VERSION)
        self.assertEqual(r["sbx_version"], "v0.55.0")
        st = self.status_json(ctx)
        self.assertEqual((st["state"], st["pending_question"]), ("infra_error", None))
        self.assertEqual((st["started_at"], st["updated_at"]), (self.START, self.NOW))
        return r

    def test_pid_muerto_borra_la_vm_escribe_el_result_y_quita_la_entrada(self):
        ctx, entry = self.huerfana(model="claude-opus-5-5")
        cleanup, _ = self.limpiar(entry)
        r = self.comprueba_infra_error(ctx)
        self.assertEqual(r["model_requested"], "claude-opus-5-5")
        self.assertEqual(self.sbx.sandbox_names(), [])
        self.assertEqual(self.sbx.rules(), [])  # también sus reglas de red
        self.assertEqual(registry.load_entries(), [])
        self.assertEqual((cleanup.state, cleanup.result_written, cleanup.vm_deleted, cleanup.keep_entry),
                         ("infra_error", True, True, False))

    def test_la_limpia_quien_mira_y_las_demas_se_dejan(self):
        # `live_entries` (lo que usan `list` y `status`): la huérfana se limpia, la viva se queda.
        ctx, _ = self.huerfana()
        viva = self.claim(self.mkdir("otro"))
        self.assertEqual([e.output for e in registry.live_entries()], [viva.entry.output])
        self.comprueba_infra_error_basico(ctx)
        self.assertEqual(self.sbx.sandbox_names(), [])

    def comprueba_infra_error_basico(self, ctx):
        self.assertEqual(self.result(ctx)["status"], "infra_error")
        self.assertEqual(self.status_json(ctx)["state"], "infra_error")

    def test_una_carpeta_de_fotos_de_una_version_anterior_no_estorba(self):
        # Las versiones que guardaban `changes.patch` dejaban aquí `snapshots/`: ni se mira ni se toca.
        ctx, entry = self.huerfana()
        foto = os.path.join(registry.registry_dir(), "snapshots", "20261212T100000-%d-a1b2c3" % entry.pid)
        os.makedirs(foto)
        self.assertEqual(registry.live_entries(), [])
        self.comprueba_infra_error_basico(ctx)
        self.assertEqual(registry.load_entries(), [])
        self.assertTrue(os.path.isdir(foto))

    def test_pid_reutilizado_se_limpia_igual(self):
        # El pid existe (es este proceso) pero con otro `pid_start`: es otro proceso.
        ctx, entry = self.huerfana(watcher={"pid": os.getpid(), "pid_start": status.proc_start() + 1})
        self.assertTrue(registry.is_orphan(entry))
        self.assertEqual(registry.live_entries(), [])
        self.comprueba_infra_error_basico(ctx)
        self.assertEqual(self.sbx.sandbox_names(), [])
        self.assertEqual(registry.load_entries(), [])

    def test_busy_limpia_la_huerfana_y_deja_el_proyecto_libre(self):
        ctx, _ = self.huerfana()
        nueva = self.claim(self.proyecto)  # el mismo proyecto: no es busy
        self.assertEqual([e.output for e in registry.load_entries()], [nueva.entry.output])
        self.comprueba_infra_error_basico(ctx)
        self.assertEqual(self.sbx.sandbox_names(), [])

    def test_un_vigilante_vivo_no_se_toca(self):
        ctx, entry = self.huerfana(watcher=status.watcher_info())
        self.assertEqual([e.output for e in registry.live_entries()], [entry.output])
        self.assertEqual(len(self.sbx.sandbox_names()), 1)
        self.assertFalse(os.path.exists(ctx.path(output.RESULT)))
        self.assertEqual(self.status_json(ctx)["state"], "running")

    def test_sin_sandbox_no_hay_nada_que_borrar(self):
        ctx, entry = self.huerfana(sandbox=None)  # murió antes de crear la VM
        self.limpiar(entry)
        self.assertEqual(self.sbx.calls("rm"), [])
        self.assertEqual(self.sbx.calls("policy rm"), [])
        r = self.result(ctx)
        self.assertEqual(r["status"], "infra_error")
        self.assertEqual(registry.load_entries(), [])

    def test_el_sandbox_ya_no_existe(self):
        ctx, entry = self.huerfana()
        sandbox = entry.sandbox
        sbx.rm(sandbox)  # alguien lo borró a mano
        cleanup, err = self.limpiar(entry)
        self.assertEqual((cleanup.vm_deleted, cleanup.keep_entry, cleanup.warnings), (True, False, []))
        self.assertEqual(err, "")
        self.assertEqual(registry.load_entries(), [])
        self.comprueba_infra_error_basico(ctx)

    def test_output_que_no_existe_no_se_crea(self):
        ctx, entry = self.huerfana(con_output=False)  # murió entre claim y create_run
        cleanup, _ = self.limpiar(entry)
        self.assertFalse(os.path.exists(ctx.output))
        self.assertFalse(os.path.exists(os.path.dirname(ctx.output)))
        self.assertEqual((cleanup.output_found, cleanup.result_written), (False, False))
        self.assertEqual(self.sbx.sandbox_names(), [])
        self.assertEqual(registry.load_entries(), [])

    def test_sin_status_json_se_crea_con_lo_de_la_entrada(self):
        ctx, entry = self.huerfana(con_status=False)
        self.limpiar(entry)
        r, st = self.result(ctx), self.status_json(ctx)
        self.assertEqual((r["status"], r["started_at"], r["agent"], r["project"]),
                         ("infra_error", entry.started_at, "claude", self.proyecto))
        self.assertEqual((st["state"], st["pending_question"], st["output"], st["sandbox"]),
                         ("infra_error", None, ctx.output, entry.sandbox))
        self.assertEqual(st["watcher"]["pid"], entry.pid)
        self.assertEqual(list(st)[:2], ["schema_version", "state"])

    def test_sin_request_json_se_usa_la_entrada(self):
        ctx, entry = self.huerfana()
        os.unlink(ctx.path(output.REQUEST))
        self.limpiar(entry)
        r = self.result(ctx)
        self.assertEqual((r["agent"], r["project"], r["model_requested"]), ("claude", self.proyecto, None))

    def test_el_result_de_una_huerfana_lleva_terminal_como_el_request(self):
        for terminal in (True, False):
            with self.subTest(terminal=terminal):
                ctx, entry = self.huerfana()
                request = output.read_json(ctx.path(output.REQUEST))
                request["terminal"] = terminal
                output.write_json_atomic(ctx.path(output.REQUEST), request)
                self.limpiar(entry)
                self.assertIs(self.result(ctx)["terminal"], terminal)
        ctx, entry = self.huerfana()
        os.unlink(ctx.path(output.REQUEST))  # sin request.json: no era `--terminal` que se sepa
        self.limpiar(entry)
        self.assertIs(self.result(ctx)["terminal"], False)

    def test_un_result_json_existente_no_se_pisa(self):
        ctx, entry = self.huerfana()
        # El vigilante murió justo al acabar: escribió el result pero no llegó al status ni a quitar la entrada.
        previo = {"status": "completed", "exit_code": 0, "error": None, "cost_usd": 1.5}
        output.write_json_atomic(ctx.path(output.RESULT), previo)
        antes = self.raw(ctx.path(output.RESULT))
        cleanup, _ = self.limpiar(entry)
        self.assertEqual(self.raw(ctx.path(output.RESULT)), antes)
        self.assertEqual((cleanup.state, cleanup.result_written), ("completed", False))
        st = self.status_json(ctx)
        self.assertEqual((st["state"], st["pending_question"]), ("completed", None))
        self.assertEqual(self.sbx.sandbox_names(), [])  # la VM sí se borra
        self.assertEqual(registry.load_entries(), [])

    def test_la_pregunta_pendiente_se_cierra_y_se_dice(self):
        ctx, entry = self.huerfana(estado=status.WAITING_ANSWER, pregunta="001")
        self.limpiar(entry)
        st = self.status_json(ctx)
        self.assertEqual((st["state"], st["pending_question"]), ("infra_error", None))
        error = self.result(ctx)["error"]
        self.assertIn("waiting_answer", error)
        self.assertIn("pregunta 001 sin contestar", error)
        self.assertFalse(os.path.exists(ctx.path("questions")))  # no se escribe nada en questions/

    def test_cuenta_las_preguntas_hechas(self):
        ctx, entry = self.huerfana(estado=status.WAITING_ANSWER, pregunta="002")
        os.makedirs(ctx.path("questions"))
        for n in ("001.question.json", "001.answer.json", "002.question.json"):
            output.write_json_atomic(ctx.path("questions", n), {})
        self.limpiar(entry)
        self.assertEqual(self.result(ctx)["questions"], 2)

    def test_es_idempotente(self):
        ctx, entry = self.huerfana()
        self.limpiar(entry)
        r1, s1 = self.raw(ctx.path(output.RESULT)), self.raw(ctx.path(output.STATUS))
        # Otro proceso que limpia lo mismo a la vez no falla ni cambia nada (ya no hay VM ni entrada).
        cleanup, err = self.limpiar(entry)
        self.assertEqual((cleanup.vm_deleted, cleanup.keep_entry, cleanup.warnings, err), (True, False, [], ""))
        self.assertEqual((self.raw(ctx.path(output.RESULT)), self.raw(ctx.path(output.STATUS))), (r1, s1))
        self.assertEqual(registry.load_entries(), [])

    def test_stop_con_estado_y_mensaje_propios(self):
        ctx, entry = self.huerfana()
        mensaje = "Parado con stop; el vigilante no respondía o ya no existía."
        cleanup, _ = self.limpiar(entry, "stopped", mensaje)
        r = self.result(ctx)
        self.assertEqual((r["status"], r["exit_code"], r["error"]), ("stopped", 4, mensaje))
        self.assertEqual(self.status_json(ctx)["state"], "stopped")
        self.assertEqual(cleanup.state, "stopped")
        self.assertEqual(self.sbx.sandbox_names(), [])
        self.assertEqual(registry.load_entries(), [])

    def test_un_estado_que_no_es_final_es_un_error_de_programa(self):
        ctx, entry = self.huerfana()
        with self.assertRaises(ValueError):
            registry.cleanup_orphan(entry, "running")
        self.assertEqual(len(self.sbx.sandbox_names()), 1)  # no ha tocado nada

    def test_un_fallo_de_sbx_deja_la_entrada_para_reintentar_y_no_bloquea(self):
        ctx, entry = self.huerfana()
        self.sbx.respond_seq("rm", [{"code": 1, "stderr": "error: boom"}, {}])  # falla la primera vez
        cleanup, err = self.limpiar(entry)
        self.assertEqual((cleanup.vm_deleted, cleanup.keep_entry), (False, True))
        self.assertIn("Aviso", err)
        self.assertIn(entry.sandbox, err)
        self.assertIn("boom", err)
        self.assertEqual([e.output for e in registry.load_entries()], [entry.output])
        # El result y el status se han escrito igual (para la persona, la ejecución acabó) y lo dicen.
        self.comprueba_infra_error_basico(ctx)
        self.assertIn("sbx rm --force %s" % entry.sandbox, self.result(ctx)["error"])
        self.assertEqual(self.sbx.sandbox_names(), [entry.sandbox])  # la VM sigue ahí
        # No es una ejecución en marcha: ni ocupa el proyecto ni sale en la lista (aunque aquí se reintenta).
        with registry.lock():
            self.assertEqual(registry.reap_orphans(registry.load_entries()), [])
        # Otro `run` en el mismo proyecto puede entrar.
        self.claim(self.proyecto)

    def test_el_reintento_borra_la_vm_y_quita_la_entrada(self):
        ctx, entry = self.huerfana()
        self.sbx.respond_seq("rm", [{"code": 1, "stderr": "error: boom"}, {}])
        self.limpiar(entry)
        escrito = self.raw(ctx.path(output.RESULT))
        self.assertEqual(len(registry.load_entries()), 1)
        cleanup, err = self.limpiar(entry)  # la siguiente vez que alguien mire
        self.assertEqual((cleanup.vm_deleted, cleanup.keep_entry, err), (True, False, ""))
        self.assertEqual(self.sbx.sandbox_names(), [])
        self.assertEqual(registry.load_entries(), [])
        self.assertEqual(self.raw(ctx.path(output.RESULT)), escrito)  # el result no se vuelve a escribir

    def test_sbx_no_disponible_no_lanza(self):
        ctx, entry = self.huerfana()
        with unittest.mock.patch.dict(os.environ, {"PATH": self.mkdir("vacio")}):
            cleanup, err = self.limpiar(entry)
        self.assertTrue(cleanup.keep_entry)
        self.assertIn("sbx", err)
        r = self.result(ctx)
        self.assertEqual((r["status"], r["sbx_version"]), ("infra_error", None))
        self.assertEqual(len(registry.load_entries()), 1)

    def test_un_nombre_que_no_es_de_agent_sandbox_no_se_borra(self):
        ctx, entry = self.huerfana(sandbox="otro-sandbox")
        cleanup, err = self.limpiar(entry)
        self.assertEqual(self.sbx.sandbox_names(), ["otro-sandbox"])
        self.assertEqual(self.sbx.calls("rm"), [])
        self.assertIn("no es de agent-sandbox", err)
        self.assertEqual(registry.load_entries(), [])  # no es un fallo de sbx: la entrada se quita

    def test_un_fallo_al_escribir_en_output_se_avisa_y_se_sigue(self):
        ctx, entry = self.huerfana()
        os.chmod(ctx.output, 0o500)
        self.addCleanup(os.chmod, ctx.output, 0o700)
        if os.access(ctx.output, os.W_OK):
            self.skipTest("se puede escribir igualmente (¿root?)")
        cleanup, err = self.limpiar(entry)
        self.assertIn("no se ha podido escribir", err)
        self.assertEqual(self.sbx.sandbox_names(), [])  # la VM se borró antes
        self.assertEqual(registry.load_entries(), [])

    def claim(self, project, **kw):
        return registry.claim(self.ctx(project), **kw)


class LockTest(Base):
    def libre(self):
        """¿Está suelto el cerrojo? (lo intenta coger sin esperar, con otro descriptor)"""
        fd = os.open(registry.lock_path(), os.O_RDWR)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except BlockingIOError:
            return False
        finally:
            os.close(fd)

    def test_es_exclusivo_y_se_suelta(self):
        with registry.lock():
            self.assertFalse(self.libre())
        self.assertTrue(self.libre())

    def test_claim_lo_suelta_tras_busy_ok_y_error(self):
        p = self.mkdir("p")
        self.claim(p)
        self.assertTrue(self.libre())
        self.assertBusy(p)
        self.assertTrue(self.libre())

    def test_una_señal_durante_la_comprobacion_lo_suelta_y_no_deja_entrada(self):
        for cortar in (KeyboardInterrupt(), RuntimeError("x")):
            with unittest.mock.patch.object(registry, "reap_orphans", side_effect=cortar):
                with self.assertRaises(type(cortar)):
                    self.claim(self.mkdir("p"))
            self.assertTrue(self.libre())
            self.assertEqual(registry.load_entries(), [])
        # Cortada justo al escribir la entrada: tampoco queda.
        with unittest.mock.patch.object(registry, "_write_entry", side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):
                self.claim(self.mkdir("p"))
        self.assertTrue(self.libre())
        self.assertEqual(registry.load_entries(), [])

    def test_sigterm_como_interrupcion(self):
        with registry.stop_signals_as_interrupt():
            with self.assertRaises(KeyboardInterrupt):
                os.kill(os.getpid(), signal.SIGTERM)
                time.sleep(1)
        self.assertEqual(signal.getsignal(signal.SIGTERM), signal.SIG_DFL)

    def test_sighup_como_interrupcion_y_el_segundo_no_corta_la_limpieza(self):
        self.addCleanup(signal.signal, signal.SIGHUP, signal.signal(signal.SIGHUP, signal.SIG_DFL))
        with registry.stop_signals_as_interrupt():
            with self.assertRaises(KeyboardInterrupt):
                os.kill(os.getpid(), signal.SIGHUP)
                time.sleep(1)
            os.kill(os.getpid(), signal.SIGHUP)
            time.sleep(0.01)
        self.assertEqual(signal.getsignal(signal.SIGHUP), signal.SIG_DFL)

    def test_un_sighup_ignorado_con_nohup_sigue_ignorado(self):
        self.addCleanup(signal.signal, signal.SIGHUP, signal.signal(signal.SIGHUP, signal.SIG_IGN))
        with registry.stop_signals_as_interrupt():
            self.assertEqual(signal.getsignal(signal.SIGHUP), signal.SIG_IGN)


class RunBase(Base):
    """`run` en proceso, con el sbx falso."""

    def setUp(self):
        super().setUp()
        self.fake = fakesbx.FakeSbx(self)  # su XDG_STATE_HOME pisa el de Base: lo volvemos a poner abajo
        os.environ["XDG_STATE_HOME"] = os.path.join(self.root, "estado")
        self.fake.add_template(PLANTILLA)
        self.fake.projects_tar({"-p/s.jsonl": "{}"})
        self.proyecto = self.mkdir("proyecto")
        self.out = os.path.join(self.root, "res")

    def lanzar(self, *extra, proyecto=None, salida=None):
        err, out = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
            codigo = cli.main(["run", "--output", salida or self.out, "--prompt", "haz algo",
                               "--project", proyecto or self.proyecto, *extra])
        return codigo, out.getvalue(), err.getvalue()


class CmdRunTest(RunBase):
    def test_ocupado_sale_con_6_sin_tocar_output_ni_sbx(self):
        ocupa = registry.claim(self.ctx(self.proyecto))
        codigo, _, err = self.lanzar()
        self.assertEqual(codigo, 6)
        self.assertIn("Ya hay una ejecución en marcha en este proyecto", err)
        self.assertIn(ocupa.entry.output, err)
        self.assertIn(self.proyecto, err)
        self.assertFalse(os.path.exists(self.out))
        self.assertEqual(self.fake.calls(), [])
        self.assertEqual([e.output for e in registry.load_entries()], [ocupa.entry.output])  # la ajena sigue

    def test_ocupado_con_el_proyecto_anidado(self):
        hija = self.mkdir("proyecto", "sub")
        registry.claim(self.ctx(hija))
        self.assertEqual(self.lanzar()[0], 6)
        self.assertFalse(os.path.exists(self.out))

    def test_los_errores_de_uso_van_antes_que_busy(self):
        registry.claim(self.ctx(self.proyecto))
        codigo, _, err = self.lanzar("--timeout", "0")
        self.assertEqual(codigo, 2, err)
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            self.assertEqual(cli.main(["run", "--output", self.out, "--project", self.proyecto]), 2)  # sin prompt
        os.makedirs(self.out)
        with open(os.path.join(self.out, "x"), "w") as f:
            f.write("x")
        self.assertEqual(self.lanzar()[0], 2)  # --output con cosas

    def test_acaba_bien_y_quita_la_entrada(self):
        vistas = []
        original = execution.Execution.execute

        def execute(ex):
            vistas.append(registry.find_entry(ex.ctx.output))
            return original(ex)

        self.fake.claude(match=CLAUDE, steps=[{"say": "hola"}], result={"result": "ok"})
        with unittest.mock.patch.object(execution.Execution, "execute", execute):
            codigo, _, err = self.lanzar()
        self.assertEqual(codigo, 0, err)
        # Mientras corría estaba apuntada, ya con el nombre de la VM.
        self.assertIsNotNone(vistas[0])
        self.assertRegex(vistas[0].sandbox, r"^agent-sandbox-proyecto-[0-9a-f]{6}$")
        self.assertEqual(vistas[0].project, self.proyecto)
        self.assertEqual(registry.load_entries(), [])
        self.assertEqual(self.lanzar(salida=os.path.join(self.root, "res2"))[0], 0)  # y el proyecto queda libre

    def test_se_quita_en_cualquier_estado(self):
        # failed: el agente acaba con error.
        self.fake.claude(match=CLAUDE, steps=[{"say": "x"}], result={"result": "mal", "is_error": True})
        codigo, _, err = self.lanzar()
        self.assertEqual(codigo, 1, err)
        self.assertEqual(registry.load_entries(), [])
        # infra_error: sbx create falla.
        self.fake.respond("create", code=1, stderr="error: boom")
        codigo, _, err = self.lanzar(salida=os.path.join(self.root, "res2"))
        self.assertEqual(codigo, 5, err)
        self.assertEqual(registry.load_entries(), [])

    def test_se_quita_con_timeout(self):
        self.fake.claude(match=CLAUDE, steps=[{"say": "hola"}, {"sleep": 30, "say": "tarde"}])
        with unittest.mock.patch.object(execution, "HOST_MARGIN_S", 0):
            codigo, _, err = self.lanzar("--timeout", "1")
        self.assertEqual(codigo, 3, err)
        self.assertEqual(registry.load_entries(), [])

    def test_se_quita_con_una_excepcion_inesperada(self):
        with unittest.mock.patch.object(execution, "Execution", side_effect=RuntimeError("raro")):
            with self.assertRaises(RuntimeError):
                self.lanzar()
        self.assertEqual(registry.load_entries(), [])

    def test_se_quita_con_ctrl_c_antes_de_la_ejecucion(self):
        with unittest.mock.patch.object(prepare, "create_run", side_effect=KeyboardInterrupt):
            codigo, _, err = self.lanzar()
        self.assertEqual(codigo, 4)
        self.assertEqual(registry.load_entries(), [])

    def test_se_quita_si_output_ya_no_esta_libre(self):
        # Alguien llenó --output entre la validación y la creación: error de uso y fuera del registro.
        original = prepare.create_run

        def llenar(ctx, **kw):
            os.makedirs(ctx.output)
            with open(os.path.join(ctx.output, "x"), "w") as f:
                f.write("x")
            return original(ctx, **kw)

        with unittest.mock.patch.object(prepare, "create_run", llenar):
            codigo, _, err = self.lanzar()
        self.assertEqual(codigo, 2, err)
        self.assertEqual(registry.load_entries(), [])

    def test_se_quita_con_las_dos_señales(self):
        # Dos Ctrl+C (el segundo salta la recogida): la entrada sale igual.
        def run_all(ex):
            ex._on_signal(signal.SIGINT, None)
            ex._on_signal(signal.SIGINT, None)
            raise KeyboardInterrupt

        with unittest.mock.patch.object(execution.Execution, "_run_all", run_all), \
                unittest.mock.patch.object(execution.Execution, "_tell"):
            codigo, _, err = self.lanzar()
        self.assertEqual(codigo, 4, err)
        self.assertEqual(registry.load_entries(), [])

    def test_la_ejecucion_quita_su_entrada_aunque_se_use_sola(self):
        ctx = self.ctx(self.proyecto, self.out)
        prepare.create_run(ctx)
        claim = registry.claim(ctx)
        self.fake.claude(match=CLAUDE, steps=[{"say": "x"}], result={"result": "ok"})
        err, out = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
            codigo = execution.Execution(ctx, claim=claim).execute()
        self.assertEqual(codigo, 0, err.getvalue())
        self.assertTrue(claim.released)
        self.assertEqual(registry.load_entries(), [])


# --- procesos de verdad ----------------------------------------------------------------------------


class ProcesosTest(RunBase):
    """Varios `python -m agent_sandbox run` a la vez, con un claude falso que tarda."""

    SEGUNDOS = 6

    def setUp(self):
        super().setUp()
        self.fake.claude(match=CLAUDE, steps=[{"say": "hola"}, {"sleep": self.SEGUNDOS, "say": "fin"}],
                         result={"result": "ok"})
        self.procesos = []
        self.addCleanup(self._matar)

    def _matar(self):
        for p, logs in self.procesos:
            if p.poll() is None:
                p.kill()
            p.wait()
            for f in logs:
                f.close()

    def lanzar_proceso(self, nombre, proyecto, salida):
        env = dict(os.environ)
        env["PYTHONPATH"] = _path.LIB
        logs = [open(os.path.join(self.root, "%s.%s" % (nombre, n)), "w+", encoding="utf-8") for n in ("out", "err")]
        p = subprocess.Popen(
            [sys.executable, "-m", "agent_sandbox", "run", "--output", salida, "--prompt", "haz algo",
             "--project", proyecto],
            env=env, stdin=subprocess.DEVNULL, stdout=logs[0], stderr=logs[1],
        )
        self.procesos.append((p, logs))
        return p

    def esperar_a(self, p, limite=60):
        try:
            return p.wait(timeout=limite)
        except subprocess.TimeoutExpired:
            self.fail("el proceso no acabó")

    def test_dos_run_a_la_vez_en_la_misma_carpeta_solo_gana_uno(self):
        lanzados = [self.lanzar_proceso("p%d" % i, self.proyecto, os.path.join(self.root, "res%d" % i))
                    for i in range(4)]  # a la vez: unos pocos para que el cerrojo trabaje
        codigos = sorted(self.esperar_a(p) for p in lanzados)
        self.assertEqual(codigos, [0, 6, 6, 6])
        # Los que perdieron no tocaron su --output; el que ganó lo dejó completo.
        existen = [i for i in range(4) if os.path.isdir(os.path.join(self.root, "res%d" % i))]
        self.assertEqual(len(existen), 1)
        self.assertEqual(output.read_json(os.path.join(self.root, "res%d" % existen[0], "result.json"))["status"],
                         "completed")
        self.assertEqual(registry.load_entries(), [])

    def test_dos_worktrees_hermanos_van_a_la_vez(self):
        a, b = self.mkdir("wt-a"), self.mkdir("wt-b")
        pa = self.lanzar_proceso("a", a, os.path.join(self.root, "resa"))
        pb = self.lanzar_proceso("b", b, os.path.join(self.root, "resb"))
        # Los dos están apuntados a la vez.
        fin = time.monotonic() + 30
        while time.monotonic() < fin and len(registry.load_entries()) < 2:
            time.sleep(0.05)
        self.assertEqual(sorted(e.project for e in registry.load_entries()), [a, b])
        self.assertEqual((self.esperar_a(pa), self.esperar_a(pb)), (0, 0))
        self.assertEqual(registry.load_entries(), [])

    def test_un_run_con_sigkill_deja_la_entrada_huerfana(self):
        p = self.lanzar_proceso("k", self.proyecto, self.out)
        fin = time.monotonic() + 30
        while time.monotonic() < fin and not registry.load_entries():
            time.sleep(0.05)
        self.assertEqual(len(registry.load_entries()), 1)
        # Esperar al «claude falso» (`sbx exec`, en su propia sesión): matar al vigilante lo deja huérfano y se limpia al acabar.
        fin = time.monotonic() + 30
        while time.monotonic() < fin and not any(" exec " in c for _, c in fakesbx.descendants(p.pid)):
            time.sleep(0.05)
        self.addCleanup(fakesbx.kill_pids, fakesbx.descendants(p.pid))
        p.kill()
        p.wait()
        (entrada,) = registry.load_entries()
        self.assertTrue(registry.is_orphan(entrada))
        # El proyecto queda libre para otro `run`.
        self.claim(self.proyecto)


if __name__ == "__main__":
    unittest.main()
