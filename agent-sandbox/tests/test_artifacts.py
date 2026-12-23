"""`changes.patch`, `transcript.jsonl` y el `result.json` completo de una ejecución (execution.py con
snapshot.py y transcript.py), con el sbx falso y repositorios de juguete."""

import io
import json
import os
import shutil
import subprocess
import threading
import time
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx
import test_result

from agent_sandbox import execution, output, runner, snapshot, transcript

CLAUDE = test_result.CLAUDE
CAMPOS = test_result.CAMPOS
DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
SID = "54824df0-bb4b-484c-9e97-4069a172af7a"  # claude_subagentes: un Explore con un Bash y un Read
HAY_GIT = shutil.which("git") is not None


def conversacion(caso):
    """`{ruta relativa: texto}` de tests/data/<caso>/claude-projects, como lo devolvería el tar de la VM."""
    base = os.path.join(DATA, caso, "claude-projects")
    ficheros = {}
    for carpeta, _, nombres in os.walk(base):
        for nombre in nombres:
            ruta = os.path.join(carpeta, nombre)
            with open(ruta, encoding="utf-8") as f:
                ficheros[os.path.relpath(ruta, base)] = f.read()
    return ficheros


def git(cwd, *args):
    env = dict(os.environ, GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@t", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@t")
    return subprocess.run(["git", *args], cwd=cwd, env=env, capture_output=True, text=True, check=True).stdout.strip()


def escribir(base, nombre, texto):
    ruta = os.path.join(base, nombre)
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(texto)
    return ruta


def ficheros_del_patch(texto):
    """Los ficheros que cita un patch (`diff --git a/x b/x`)."""
    return sorted(l.split(" b/", 1)[1] for l in texto.splitlines() if l.startswith("diff --git "))


class Base(test_result.RunBase):
    def setUp(self):
        super().setUp()
        self.fake.projects_tar(conversacion("claude_subagentes"))

    def repo(self):
        """El proyecto como repositorio git con a.txt y b.txt commiteados y un cambio sin commitear en b.txt."""
        git(self.proyecto, "init", "-q", "-b", "main")
        escribir(self.proyecto, "a.txt", "a\n")
        escribir(self.proyecto, "b.txt", "b\n")
        git(self.proyecto, "add", "-A")
        git(self.proyecto, "commit", "-q", "-m", "uno")
        escribir(self.proyecto, "b.txt", "b sin commitear\n")
        return git(self.proyecto, "rev-parse", "HEAD")

    def agente(self, **extra):
        """Un claude falso que cambia a.txt y crea nuevo.txt (lo que hace «el agente»)."""
        pasos = [{
            "tool": "Bash", "input": {"command": "x"}, "output": "ok",
            "writes": {os.path.join(self.proyecto, "a.txt"): "a cambiado\n", os.path.join(self.proyecto, "nuevo.txt"): "nuevo\n"},
        }]
        self.fake.claude(match=CLAUDE, steps=pasos, session_id=SID, result={"result": "Hecho."}, **extra)

    def sin_fotos(self):
        carpeta = snapshot.snapshots_dir()
        self.assertEqual(os.listdir(carpeta) if os.path.isdir(carpeta) else [], [])

    def leer(self, *partes):
        with open(self.res(*partes), encoding="utf-8") as f:
            return f.read()


@unittest.skipUnless(HAY_GIT, "hace falta git")
class ResultadoCompletoTest(Base):
    def test_ejecucion_en_un_repositorio(self):
        commit = self.repo()
        self.agente()
        self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual(list(r), CAMPOS)
        self.assertEqual((r["git_branch"], r["git_commit"], r["files_changed"]), ("main", commit, 2))
        self.assertEqual((r["subagents"], r["tool_calls"]), (1, {"Agent": 1, "Bash": 1, "Read": 1}))
        self.assertEqual(r["session_id"], SID)
        self.assertIsNone(r["error"])
        for campo in ("tool_calls", "subagents", "git_branch", "git_commit", "files_changed"):
            self.assertIsNotNone(r[campo], campo)
        # El patch tiene lo que hizo el agente y no el cambio sin commitear de b.txt.
        patch = self.leer("changes.patch")
        self.assertEqual(ficheros_del_patch(patch), ["a.txt", "nuevo.txt"])
        self.assertIn("+a cambiado", patch)
        self.assertNotIn("b sin commitear", patch)
        # El transcript tiene el subagente.
        eventos = [json.loads(l) for l in self.leer("transcript.jsonl").splitlines()]
        tipos = [e["type"] for e in eventos]
        self.assertIn("subagent_start", tipos)
        self.assertIn("subagent_end", tipos)
        self.assertTrue(any(e["source"].startswith("subagent:") for e in eventos))
        self.assertEqual([e["seq"] for e in eventos], list(range(1, len(eventos) + 1)))
        self.sin_fotos()
        self.sin_vm()

    def test_el_orden_de_los_ficheros(self):
        self.repo()
        self.agente()
        escritos = []
        real = os.replace

        def replace(origen, destino, *a, **kw):
            escritos.append(os.path.basename(destino))
            return real(origen, destino, *a, **kw)

        with unittest.mock.patch("os.replace", replace):
            self.assertEqual(self.lanzar(), 0, self.stderr)
        orden = [n for n in escritos if n in ("transcript.jsonl", "changes.patch", "result.json")]
        self.assertEqual(orden, ["transcript.jsonl", "changes.patch", "result.json"])
        self.assertLess(self.ordenes_tar_y_rm()[0], self.ordenes_tar_y_rm()[1])

    def ordenes_tar_y_rm(self):
        ordenes = [("tar" if c.exec["argv"][0] == "tar" else "exec") if c.command == "exec" else c.command for c in self.fake.calls()]
        return ordenes.index("tar"), ordenes.index("rm")

    def test_la_foto_se_saca_antes_de_crear_la_vm(self):
        self.repo()
        self.agente()
        vistos = []
        real = snapshot.Snapshot.take_initial.__func__

        def espiar(cls, ctx, **kw):
            vistos.append(len(self.fake.calls("create")))
            return real(cls, ctx, **kw)

        with unittest.mock.patch.object(snapshot.Snapshot, "take_initial", classmethod(espiar)):
            self.assertEqual(self.lanzar(), 0, self.stderr)
        self.assertEqual(vistos, [0])

    def test_una_carpeta_sin_git(self):
        self.agente()
        self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["git_branch"], r["git_commit"], r["files_changed"]), (None, None, 2))
        self.assertEqual(ficheros_del_patch(self.leer("changes.patch")), ["a.txt", "nuevo.txt"])
        self.sin_fotos()

    def test_head_separado_no_tiene_rama(self):
        commit = self.repo()
        git(self.proyecto, "checkout", "-q", "--detach")
        self.agente()
        self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["git_branch"], r["git_commit"]), (None, commit))

    def test_sin_cambios_el_patch_esta_vacio(self):
        self.repo()
        self.fake.claude(match=CLAUDE, steps=[], session_id=SID)
        self.assertEqual(self.lanzar(), 0, self.stderr)
        self.assertEqual((self.leer("changes.patch"), self.resultado()["files_changed"]), ("", 0))

    def test_output_dentro_del_proyecto_no_sale_en_el_patch(self):
        self.repo()
        self.out = os.path.join(self.proyecto, "resultados")
        self.agente()
        self.assertEqual(self.lanzar(), 0, self.stderr)
        self.assertEqual(ficheros_del_patch(self.leer("changes.patch")), ["a.txt", "nuevo.txt"])
        self.assertEqual(self.resultado()["files_changed"], 2)


@unittest.skipUnless(HAY_GIT, "hace falta git")
class GitRwTest(Base):
    """`git_commit_end` and `commits` of `result.json` (`--git rw`)."""

    def commit(self, subject):
        git(self.proyecto, "commit", "-q", "--allow-empty", "-m", subject)
        return git(self.proyecto, "rev-parse", "HEAD")

    def run_committing(self, subjects, *extra):
        """A run whose agent makes one commit per subject (the fake claude cannot run git by itself)."""
        self.agente()
        real_run = runner.Runner.run
        shas = []

        def run(this):
            outcome = real_run(this)
            shas.extend(self.commit(s) for s in subjects)
            return outcome

        with unittest.mock.patch.object(runner.Runner, "run", run):
            self.assertEqual(self.lanzar(*extra), 0, self.stderr)
        return shas

    def check(self, start, end, commits):
        r = self.resultado()
        self.assertEqual((r["git_commit"], r["git_commit_end"], r["commits"]), (start, end, commits))

    def test_rw_gives_the_final_commit_and_the_commits_in_order(self):
        start = self.repo()
        first, second = self.run_committing(["primero", "segundo: con \u00f1"], "--git", "rw")
        self.check(start, second, [{"sha": first, "subject": "primero"}, {"sha": second, "subject": "segundo: con \u00f1"}])

    def test_rw_without_commits(self):
        start = self.repo()
        self.run_committing([], "--git", "rw")
        self.check(start, start, [])

    def test_ro_gives_null_even_if_head_moved(self):
        start = self.repo()
        self.run_committing(["de la persona"])
        self.check(start, None, None)

    def test_rw_without_a_git_repository_gives_null(self):
        self.run_committing([], "--git", "rw")
        self.check(None, None, None)

    def test_rw_without_snapshot_keeps_the_starting_commit(self):
        start = self.repo()
        with unittest.mock.patch.object(snapshot.Snapshot, "take_initial", side_effect=snapshot.SnapshotError("no")):
            [sha] = self.run_committing(["uno mas"], "--git", "rw")
        self.check(start, sha, [{"sha": sha, "subject": "uno mas"}])

    def test_signature_display_in_the_repository_config_runs_nothing(self):
        self.repo()
        mark = os.path.join(self.root, "executed")
        program = escribir(self.root, "gpg", "#!/bin/sh\ntouch %s\n" % mark)
        os.chmod(program, 0o755)
        git(self.proyecto, "config", "log.showSignature", "true")
        git(self.proyecto, "config", "gpg.program", program)
        tree = git(self.proyecto, "rev-parse", "HEAD^{tree}")
        start = git(self.proyecto, "rev-parse", "HEAD")
        signed = "tree %s\nparent %s\nauthor t <t@t> 0 +0000\ncommitter t <t@t> 0 +0000\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n x\n -----END PGP SIGNATURE-----\n\nfirmado\n" % (tree, start)
        sha = subprocess.run(
            ["git", "hash-object", "-t", "commit", "-w", "--stdin"], cwd=self.proyecto, input=signed,
            capture_output=True, text=True, check=True,
        ).stdout.strip()
        self.assertEqual(snapshot.git_commits(self.proyecto, start, sha), [{"sha": sha, "subject": "firmado"}])
        self.assertFalse(os.path.exists(mark))


@unittest.skipUnless(HAY_GIT, "hace falta git")
class EnCualquierEstadoTest(Base):
    """`changes.patch` sale con cualquier estado (si hubo foto) y la foto se borra siempre."""

    def comprobar(self, estado, codigo):
        r = self.resultado()
        self.assertEqual((r["status"], r["exit_code"]), (estado, codigo))
        self.assertEqual(ficheros_del_patch(self.leer("changes.patch")), ["nuevo.txt"])
        self.assertEqual(r["files_changed"], 1)
        self.assertEqual(r["git_branch"], "main")
        self.sin_fotos()
        self.sin_vm()

    def escribe_nuevo(self):
        return {os.path.join(self.proyecto, "nuevo.txt"): "nuevo\n"}

    def setUp(self):
        super().setUp()
        self.repo()

    def test_failed(self):
        self.fake.claude(
            match=CLAUDE, session_id=SID, result={"subtype": "error_during_execution", "is_error": True, "result": "mal"},
            steps=[{"tool": "Bash", "input": {}, "output": "", "writes": self.escribe_nuevo()}],
        )
        self.assertEqual(self.lanzar(), 1)
        self.comprobar("failed", 1)
        self.assertTrue(os.path.isfile(self.res("transcript.jsonl")))

    def test_timeout_del_agente(self):
        self.fake.exec_script(match=CLAUDE, code=124, stdout=[], read_stdin=False, writes=self.escribe_nuevo())
        self.assertEqual(self.lanzar("--timeout", "30"), 3)
        self.comprobar("timeout", 3)

    def test_stopped(self):
        self.fake.claude(match=CLAUDE, session_id=SID, steps=[
            {"tool": "Bash", "input": {}, "output": "", "writes": self.escribe_nuevo()}, {"sleep": 30, "say": "tardo"},
        ])
        ex = execution.Execution(self.ctx(), terminal=io.StringIO(), runner_kwargs={"poll_s": 0.02})

        def parar():
            for _ in range(300):
                if os.path.exists(os.path.join(self.proyecto, "nuevo.txt")):
                    return ex.runner.request_stop("SIGINT")
                time.sleep(0.02)

        threading.Thread(target=parar, daemon=True).start()
        self.assertEqual(self.correr(ex), 4)
        self.comprobar("stopped", 4)
        self.assertTrue(os.path.isfile(self.res("transcript.jsonl")))

    def test_ctrl_c_sin_manejador(self):
        self.fake.claude(match=CLAUDE, session_id=SID, steps=[])
        ex = execution.Execution(self.ctx(), terminal=io.StringIO())

        def interrumpido(*a, **kw):
            escribir(self.proyecto, "nuevo.txt", "nuevo\n")  # «lo hizo el agente» antes de la interrupción
            raise KeyboardInterrupt

        with unittest.mock.patch.object(runner.Runner, "run", side_effect=interrumpido):
            self.assertEqual(self.correr(ex), 4)
        self.comprobar("stopped", 4)

    def test_infra_error_con_foto_sin_vm(self):
        # La VM no llega a crearse: no hay conversación (ni transcript, ni cuentas), pero sí foto y patch vacío.
        self.fake.respond("policy allow", code=1, stderr="error: boom")
        self.assertEqual(self.lanzar(), 5)
        r = self.resultado()
        self.assertEqual((r["status"], r["files_changed"], r["git_branch"]), ("infra_error", 0, "main"))
        self.assertEqual(self.leer("changes.patch"), "")
        self.assertFalse(os.path.exists(self.res("transcript.jsonl")))
        self.assertEqual((r["tool_calls"], r["subagents"]), (None, None))
        self.sin_fotos()

    def test_infra_error_con_excepcion_no_prevista(self):
        self.fake.claude(match=CLAUDE, session_id=SID, steps=[])

        def roto(*a, **kw):
            escribir(self.proyecto, "nuevo.txt", "nuevo\n")
            raise RuntimeError("raro")

        with unittest.mock.patch.object(runner.Runner, "run", side_effect=roto):
            self.assertEqual(self.lanzar(), 5)
        self.comprobar("infra_error", 5)


class TerminalTest(test_result.RunBase):
    """`run --terminal`: el transcript trae los mensajes de la persona y `result.json` lo que no sale del `result`."""

    sin_fotos = Base.sin_fotos
    leer = Base.leer

    def ejecutar(self, **kw):
        nuevo = os.path.join(self.proyecto, "nuevo.txt")
        self.fake.projects_tar(test_result.TerminalTest.CONVERSACION_TERMINAL)
        self.fake.terminal_claude(writes={nuevo: "nuevo\n"}, **kw)
        ctx = self.ctx(terminal=True, prompt=None, prompt_source=None)
        ex = execution.Execution(ctx, terminal=io.StringIO())
        return self.correr(ex)

    def test_completed_con_transcript_patch_y_campos_a_null(self):
        self.assertEqual(self.ejecutar(code=0), 0, self.stderr)
        r = self.resultado()
        self.assertEqual(list(r), CAMPOS)
        self.assertEqual((r["status"], r["terminal"], r["session_id"]), ("completed", True, "5a1c0de0"))
        for campo in ("structured_output", "cost_usd", "tokens", "models", "result_subtype"):
            self.assertIsNone(r[campo], campo)
        self.assertEqual((r["final_message"], r["turns"]), ("HOLA", 1))
        eventos = [json.loads(l) for l in self.leer("transcript.jsonl").splitlines()]
        self.assertEqual(
            [(e["type"], e["content"]["text"]) for e in eventos],
            [("user_message", "Responde solo: HOLA"), ("assistant_message", "HOLA")],
        )
        self.assertIn("nuevo.txt", self.leer("changes.patch"))
        self.assertEqual(r["files_changed"], 1)
        self.assertFalse(os.path.exists(self.res("prompt.md")))
        self.sin_fotos()
        self.sin_vm()

    def test_failed_con_codigo_1_recoge_igual(self):
        self.assertEqual(self.ejecutar(code=1), 1, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["agent_exit_code"], r["terminal"]), ("failed", 1, True))
        self.assertIn("código 1", r["error"])
        self.assertTrue(os.path.isfile(self.res("transcript.jsonl")))
        self.assertIn("nuevo.txt", self.leer("changes.patch"))
        self.sin_vm()


class SinSesionTest(Base):
    def test_sin_sesion_y_con_la_recogida_bien_el_transcript_queda_vacio(self):
        self.fake.projects_tar({})
        self.fake.claude(match=CLAUDE, steps=[])
        self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["tool_calls"], r["subagents"], r["error"]), ({}, 0, None))
        self.assertEqual(self.leer("transcript.jsonl"), "")

    def test_si_la_recogida_falla_no_se_sabe_y_no_hay_transcript(self):
        self.fake.clear_exec()
        self.fake.projects_tar(raw=b"", code=2, stderr="tar: no")
        self.fake.claude(match=CLAUDE, steps=[])
        self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual((r["status"], r["tool_calls"], r["subagents"]), ("completed", None, None))
        self.assertFalse(os.path.exists(self.res("transcript.jsonl")))
        self.assertIn("No se recogió la conversación", r["error"])

    def test_el_session_id_sale_de_la_conversacion_si_el_agente_no_lo_dio(self):
        self.fake.exec_script(match=CLAUDE, code=124, stdout=[], read_stdin=False)
        self.assertEqual(self.lanzar("--timeout", "30"), 3)
        r = self.resultado()
        self.assertEqual((r["session_id"], r["subagents"]), (SID, 1))

    def test_las_lineas_raras_dan_un_aviso_por_stderr(self):
        self.fake.clear_exec()
        self.fake.projects_tar(conversacion("claude_linea_rara"))
        self.fake.claude(match=CLAUDE, steps=[], session_id="647bddbd-697d-4042-920b-030801dced42")
        self.assertEqual(self.lanzar(), 0, self.stderr)
        self.assertRegex(self.stderr, r"Aviso: Conversación de Claude: se saltaron \d+ líneas")
        self.assertIsNone(self.resultado()["error"])  # un aviso del transcript no es un error de la ejecución


class FallosTest(Base):
    def setUp(self):
        super().setUp()
        self.fake.claude(match=CLAUDE, steps=[], session_id=SID)

    def test_no_se_puede_escribir_el_transcript(self):
        with unittest.mock.patch.object(transcript, "write_transcript", side_effect=OSError(28, "No space left on device")):
            self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual(r["status"], "completed")
        self.assertIn("No se pudo escribir transcript.jsonl", r["error"])
        self.assertIn("Aviso: No se pudo escribir transcript.jsonl", self.stderr)
        self.assertEqual((r["tool_calls"], r["subagents"]), (None, None))
        self.assertEqual(r["files_changed"], 0)  # el patch sale igual
        self.assertTrue(os.path.isfile(self.res("changes.patch")))

    @unittest.skipUnless(HAY_GIT, "hace falta git")
    def test_la_foto_inicial_falla_y_la_ejecucion_sigue_sin_patch(self):
        git(self.proyecto, "init", "-q", "-b", "main")
        escribir(self.proyecto, "a.txt", "a\n")
        git(self.proyecto, "add", "-A")
        git(self.proyecto, "commit", "-q", "-m", "uno")
        commit = git(self.proyecto, "rev-parse", "HEAD")
        with unittest.mock.patch.object(snapshot.Snapshot, "take_initial", side_effect=snapshot.SnapshotError("git no está")):
            self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual(r["status"], "completed")
        self.assertIsNone(r["files_changed"])
        self.assertFalse(os.path.exists(self.res("changes.patch")))
        self.assertIn("No se sacó la foto inicial", r["error"])
        self.assertIn("Aviso: No se sacó la foto inicial", self.stderr)
        self.assertEqual((r["git_branch"], r["git_commit"]), ("main", commit))  # sin foto, de git_info
        self.assertTrue(os.path.isfile(self.res("transcript.jsonl")))
        self.sin_vm()

    def test_el_patch_final_falla_y_el_estado_no_cambia(self):
        with unittest.mock.patch.object(snapshot.Snapshot, "finish", side_effect=snapshot.SnapshotError("disco lleno")):
            self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual(r["status"], "completed")
        self.assertIsNone(r["files_changed"])
        self.assertFalse(os.path.exists(self.res("changes.patch")))
        self.assertIn("No se escribió changes.patch: disco lleno", r["error"])
        self.assertEqual(r["subagents"], 1)
        self.sin_fotos()

    def test_la_foto_se_borra_aunque_result_json_no_se_pueda_escribir(self):
        with unittest.mock.patch.object(test_result.result_mod, "write_result", side_effect=OSError("disco lleno")):
            self.assertEqual(self.lanzar(), 5)
        self.sin_fotos()

    def test_un_fallo_inesperado_al_escribir_el_transcript_no_cambia_el_estado(self):
        with unittest.mock.patch.object(execution.Execution, "_write_transcript", side_effect=RuntimeError("raro")):
            self.assertEqual(self.lanzar(), 0, self.stderr)
        r = self.resultado()
        self.assertEqual(r["status"], "completed")
        self.assertIn("No se escribió transcript.jsonl: RuntimeError: raro", r["error"])
        self.assertTrue(os.path.isfile(self.res("changes.patch")))  # lo demás sigue
        self.sin_fotos()


class SenalesUnitariasTest(Base):
    """Segunda señal durante la escritura de transcript y patch, sin procesos: lo que queda pendiente se salta."""

    def test_con_abort_collect_no_se_escribe_nada_y_se_anota(self):
        self.fake.claude(match=CLAUDE, steps=[], session_id=SID)
        ex = execution.Execution(self.ctx(), terminal=io.StringIO())

        original = ex.collect

        def recoger_y_abortar():
            original()
            ex.abort_collect = True  # la segunda señal llegó justo al acabar la recogida
            ex.signals.extend(["SIGINT", "SIGINT"])

        ex.collect = recoger_y_abortar
        self.assertEqual(self.correr(ex), 0, self.stderr)
        r = self.resultado()
        self.assertFalse(os.path.exists(self.res("transcript.jsonl")))
        self.assertFalse(os.path.exists(self.res("changes.patch")))
        self.assertIn("No se escribió transcript.jsonl ni changes.patch", r["error"])
        self.assertEqual((r["tool_calls"], r["subagents"], r["files_changed"]), (None, None, None))
        self.assertTrue(os.path.isfile(self.res("result.json")))
        self.sin_fotos()

    def test_una_senal_que_corta_el_transcript_salta_tambien_el_patch(self):
        self.fake.claude(match=CLAUDE, steps=[], session_id=SID)
        ex = execution.Execution(self.ctx(), terminal=io.StringIO())

        def cortar(*a, **kw):
            raise execution.StopRequested("SIGINT")

        with unittest.mock.patch.object(transcript, "write_transcript", cortar):
            self.assertEqual(self.correr(ex), 0, self.stderr)
        r = self.resultado()
        self.assertFalse(os.path.exists(self.res("changes.patch")))
        self.assertIn("No se escribió transcript.jsonl ni changes.patch", r["error"])
        self.assertEqual(r["status"], "completed")
        self.sin_fotos()


if __name__ == "__main__":
    unittest.main()
