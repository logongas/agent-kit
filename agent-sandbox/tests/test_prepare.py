import argparse
import contextlib
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)
import fakesbx

from agent_sandbox import VERSION, cli, output, prepare
from agent_sandbox.errors import UsageError

AHORA = "2026-12-12T14:40:35Z"


def args(**kw):
    """Un `Namespace` de `run` como el de argparse (todo sin dar)."""
    base = dict(output=None, prompt=None, prompt_file=None, agent="claude", model=None, timeout=None,
                project=None, answerer=None, wait=None)
    base.update(kw)
    return argparse.Namespace(**base)


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        self.proyecto = self.mkdir("proyecto")
        self.out = os.path.join(self.root, "resultados", "r1")

    def mkdir(self, *partes):
        ruta = os.path.join(self.root, *partes)
        os.makedirs(ruta, exist_ok=True)
        return ruta

    def escribir(self, ruta, contenido=b"x"):
        with open(ruta, "wb") as f:
            f.write(contenido)
        return ruta

    def prepare(self, **kw):
        kw.setdefault("output", self.out)
        kw.setdefault("project", self.proyecto)
        if "prompt" not in kw and "prompt_file" not in kw:
            kw["prompt"] = "haz algo"
        return prepare.prepare_run(args(**kw), cwd=self.proyecto, now=AHORA)

    def assertUso(self, texto=None, **kw):
        with self.assertRaises(UsageError) as ctx:
            self.prepare(**kw)
        if texto:
            self.assertIn(texto, str(ctx.exception))
        return str(ctx.exception)


class OutputTest(Base):
    def test_json_atomico_con_formato_del_contrato(self):
        ruta = os.path.join(self.root, "a.json")
        output.write_json_atomic(ruta, {"b": "ñandú ✓", "schema_version": 7, "c": None})
        with open(ruta, encoding="utf-8") as f:
            texto = f.read()
        self.assertEqual(
            texto, '{\n  "schema_version": 1,\n  "b": "ñandú ✓",\n  "c": null\n}\n'
        )

    def test_schema_version_va_primero_aunque_no_este(self):
        self.assertEqual(list(output.with_schema_version({"z": 1, "a": 2}))[0], "schema_version")
        self.assertEqual(output.with_schema_version({"z": 1})["schema_version"], 1)

    def test_no_deja_temporales_y_pisa_el_fichero(self):
        ruta = os.path.join(self.root, "a.json")
        output.write_json_atomic(ruta, {"v": 1})
        output.write_json_atomic(ruta, {"v": 2})
        self.assertEqual(output.read_json(ruta)["v"], 2)
        self.assertEqual(os.listdir(self.root).count("a.json"), 1)
        self.assertEqual([f for f in os.listdir(self.root) if f.startswith(".")], [])

    def test_si_falla_la_escritura_no_se_toca_el_fichero_ni_queda_temporal(self):
        ruta = os.path.join(self.root, "a.json")
        output.write_json_atomic(ruta, {"v": 1})
        with unittest.mock.patch("os.replace", side_effect=OSError("boom")):
            with self.assertRaises(OSError):
                output.write_json_atomic(ruta, {"v": 2})
        self.assertEqual(output.read_json(ruta)["v"], 1)
        self.assertEqual(sorted(os.listdir(self.root)), ["a.json", "proyecto"])

    def test_el_reemplazo_se_hace_con_os_replace_de_un_temporal_de_la_misma_carpeta(self):
        ruta = os.path.join(self.root, "a.json")
        with unittest.mock.patch("os.replace", wraps=os.replace) as replace:
            output.write_json_atomic(ruta, {"v": 1})
        (origen, destino), _ = replace.call_args
        self.assertEqual(destino, ruta)
        self.assertEqual(os.path.dirname(origen), self.root)

    def test_permisos_normales_y_no_los_de_un_temporal_privado(self):
        ruta = os.path.join(self.root, "a.json")
        output.write_json_atomic(ruta, {})
        modo = os.stat(ruta).st_mode & 0o777
        umask = os.umask(0)
        os.umask(umask)
        self.assertEqual(modo, 0o666 & ~umask)

    def test_fechas_iso_utc_con_z(self):
        self.assertRegex(output.utc_now(), r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")

    def test_fecha_de_otra_zona_pasa_a_utc(self):
        from datetime import datetime, timedelta, timezone

        momento = datetime(2026, 12, 12, 15, 40, 35, tzinfo=timezone(timedelta(hours=1)))
        self.assertEqual(output.iso_utc(momento), AHORA)

    def test_carpeta_libre(self):
        output.check_output_free(self.out)  # no existe
        os.makedirs(self.out)
        output.check_output_free(self.out)  # vacía

    def test_carpeta_con_algo_no_vale(self):
        os.makedirs(self.out)
        self.escribir(os.path.join(self.out, "x"))
        with self.assertRaises(UsageError):
            output.check_output_free(self.out)

    def test_si_es_un_fichero_no_vale(self):
        self.mkdir("resultados")
        self.escribir(self.out)
        with self.assertRaises(UsageError):
            output.check_output_free(self.out)

    def test_create_output_crea_las_carpetas_que_faltan(self):
        output.create_output(self.out)
        self.assertTrue(os.path.isdir(self.out))

    def test_create_output_con_un_padre_que_es_un_fichero_es_error_de_uso(self):
        self.escribir(os.path.join(self.root, "f"))
        with self.assertRaises(UsageError):
            output.create_output(os.path.join(self.root, "f", "r"))


class PrepareRunTest(Base):
    def test_crea_la_carpeta_con_request_y_prompt(self):
        ctx = self.prepare(prompt="Implementa el plan\ncon  espacios \n")
        self.assertEqual(sorted(os.listdir(self.out)), ["prompt.md", "request.json"])
        with open(os.path.join(self.out, "prompt.md"), "rb") as f:
            self.assertEqual(f.read(), "Implementa el plan\ncon  espacios \n".encode())
        self.assertEqual(ctx.output, self.out)
        self.assertEqual(ctx.project, self.proyecto)
        self.assertEqual(ctx.prompt_text, "Implementa el plan\ncon  espacios \n")

    def test_request_json_segun_el_contrato(self):
        ctx = self.prepare(prompt="p", model="haiku", timeout="3600", answerer="mi-orden --x", wait="30")
        esperado = {
            "schema_version": 1,
            "requested_at": AHORA,
            "agent": "claude",
            "model": "haiku",
            "project": self.proyecto,
            "output": self.out,
            "prompt_source": "argument",
            "prompt_file": None,
            "timeout_s": 3600,
            "answerer": "mi-orden --x",
            "wait_s": 30,
            "executor_version": VERSION,
        }
        leido = output.read_json(os.path.join(self.out, "request.json"))
        self.assertEqual(leido, esperado)
        self.assertEqual(list(leido), list(esperado))  # y en este orden, con schema_version primero
        self.assertEqual(ctx.request, esperado)

    def test_lo_que_no_se_da_va_a_null_y_no_se_omite(self):
        ctx = self.prepare()
        for campo in ("model", "prompt_file", "timeout_s", "answerer", "wait_s"):
            self.assertIn(campo, ctx.request)
            self.assertIsNone(ctx.request[campo])

    def test_prompt_de_fichero(self):
        fichero = self.escribir(os.path.join(self.root, "p.md"), "Línea 1\r\nñ\r\n".encode())
        ctx = self.prepare(prompt=None, prompt_file=fichero)
        with open(os.path.join(self.out, "prompt.md"), "rb") as f:
            self.assertEqual(f.read(), "Línea 1\r\nñ\r\n".encode())  # tal cual, sin tocar los saltos
        self.assertEqual(ctx.request["prompt_source"], "file")
        self.assertEqual(ctx.request["prompt_file"], fichero)

    def test_prompt_file_relativo_va_absoluto_y_con_realpath(self):
        real_ = self.escribir(os.path.join(self.root, "real.md"), b"hola")
        os.symlink(real_, os.path.join(self.root, "enlace.md"))
        cwd = os.getcwd()
        os.chdir(self.root)
        self.addCleanup(os.chdir, cwd)
        ctx = self.prepare(prompt=None, prompt_file="enlace.md")
        self.assertEqual(ctx.request["prompt_file"], real_)
        self.assertTrue(os.path.isabs(ctx.request["prompt_file"]))

    def test_las_rutas_van_con_realpath(self):
        enlace = os.path.join(self.root, "enlace-proyecto")
        os.symlink(self.proyecto, enlace)
        enlace_out = os.path.join(self.root, "enlace-resultados")
        os.symlink(self.mkdir("resultados"), enlace_out)
        ctx = self.prepare(project=enlace, output=os.path.join(enlace_out, "r1"))
        self.assertEqual(ctx.project, self.proyecto)
        self.assertEqual(ctx.output, os.path.join(self.root, "resultados", "r1"))
        self.assertTrue(os.path.isfile(os.path.join(self.root, "resultados", "r1", "request.json")))

    def test_output_relativo_va_absoluto(self):
        cwd = os.getcwd()
        os.chdir(self.root)
        self.addCleanup(os.chdir, cwd)
        ctx = self.prepare(output="rel/r1")
        self.assertEqual(ctx.output, os.path.join(self.root, "rel", "r1"))

    def test_output_vacia_existente_vale(self):
        os.makedirs(self.out)
        self.prepare()
        self.assertEqual(sorted(os.listdir(self.out)), ["prompt.md", "request.json"])

    def test_output_dentro_del_proyecto_vale(self):
        ctx = self.prepare(output=os.path.join(self.proyecto, "out"))
        self.assertTrue(os.path.isfile(os.path.join(self.proyecto, "out", "request.json")))
        self.assertEqual(ctx.output, os.path.join(self.proyecto, "out"))

    def test_sin_temporales_en_la_carpeta(self):
        self.prepare()
        self.assertEqual([f for f in os.listdir(self.out) if f.startswith(".")], [])

    def test_context_path(self):
        ctx = self.prepare()
        self.assertEqual(ctx.path("status.json"), os.path.join(self.out, "status.json"))

    def test_agent_claude_por_defecto(self):
        ns = args(output=self.out, prompt="p", project=self.proyecto)
        self.assertEqual(prepare.prepare_run(ns, now=AHORA).agent, "claude")


class ErroresDeUsoTest(Base):
    def assertSinTocar(self):
        self.assertFalse(os.path.exists(self.out), "no se debía crear --output")
        self.assertFalse(os.path.exists(os.path.dirname(self.out)), "ni sus carpetas padre")

    def test_falta_output(self):
        self.assertUso("--output", output=None)
        self.assertUso("--output", output="")

    def test_output_con_algo_dentro(self):
        os.makedirs(self.out)
        propio = self.escribir(os.path.join(self.out, "viejo.txt"), b"no tocar")
        self.assertUso("no está vacía")
        self.assertEqual(os.listdir(self.out), ["viejo.txt"])
        with open(propio, "rb") as f:
            self.assertEqual(f.read(), b"no tocar")

    def test_output_que_es_un_fichero(self):
        self.mkdir("resultados")
        self.escribir(self.out, b"x")
        self.assertUso("no es una carpeta")

    def test_falta_el_prompt(self):
        self.assertUso("Falta el prompt", prompt=None)
        self.assertSinTocar()

    def test_prompt_repetido(self):
        fichero = self.escribir(os.path.join(self.root, "p.md"), b"hola")
        self.assertUso("no con los dos", prompt="hola", prompt_file=fichero)
        self.assertSinTocar()

    def test_prompt_vacio(self):
        self.assertUso("vacío", prompt="  \n")
        self.assertUso("vacío", prompt="")
        self.assertSinTocar()

    def test_prompt_file_vacio(self):
        fichero = self.escribir(os.path.join(self.root, "p.md"), b"\n\n")
        self.assertUso("vacío", prompt=None, prompt_file=fichero)

    def test_prompt_file_que_no_existe(self):
        self.assertUso("no existe", prompt=None, prompt_file=os.path.join(self.root, "nada.md"))
        self.assertSinTocar()

    def test_prompt_file_que_es_una_carpeta(self):
        self.assertUso("no es un fichero", prompt=None, prompt_file=self.proyecto)

    def test_prompt_file_que_no_es_utf8(self):
        fichero = self.escribir(os.path.join(self.root, "p.md"), b"\xff\xfe\x00hola")
        self.assertUso("UTF-8", prompt=None, prompt_file=fichero)
        self.assertSinTocar()

    def test_timeout_no_entero(self):
        for malo in ("abc", "1.5", "", "10s"):
            with self.subTest(timeout=malo):
                self.assertUso("--timeout", timeout=malo)
        self.assertSinTocar()

    def test_timeout_cero_o_negativo(self):
        for malo in ("0", "-5", 0, -1):
            with self.subTest(timeout=malo):
                self.assertUso("--timeout", timeout=malo)
        self.assertSinTocar()

    def test_wait_igual(self):
        for malo in ("abc", "0", "-1"):
            with self.subTest(wait=malo):
                self.assertUso("--wait", wait=malo)
        self.assertSinTocar()

    def test_project_que_no_existe(self):
        self.assertUso("--project", project=os.path.join(self.root, "nada"))
        self.assertSinTocar()

    def test_project_que_es_un_fichero(self):
        fichero = self.escribir(os.path.join(self.root, "f"))
        self.assertUso("--project", project=fichero)

    def test_opencode_con_un_modelo_sin_proveedor(self):
        self.assertUso("proveedor/modelo", agent="opencode", model="big-pickle")
        self.assertSinTocar()

    def test_agente_desconocido(self):
        self.assertUso("--agent", agent="gpt")

    def test_answerer_vacio(self):
        self.assertUso("--answerer", answerer="  ")
        self.assertSinTocar()

    def test_model_vacio(self):
        self.assertUso("--model", model="")

    def test_el_primer_error_no_deja_nada_aunque_haya_varios(self):
        self.assertUso(prompt=None, timeout="x", project="/no/existe")
        self.assertSinTocar()


class ProyectoPorDefectoTest(Base):
    def git(self, carpeta, *a):
        subprocess.run(["git", *a], cwd=carpeta, check=True, capture_output=True,
                       env=dict(os.environ, GIT_CONFIG_GLOBAL="/dev/null", GIT_CONFIG_SYSTEM="/dev/null"))

    @unittest.skipUnless(shutil.which("git"), "no hay git")
    def test_raiz_git_desde_una_subcarpeta(self):
        self.git(self.proyecto, "init", "-q")
        sub = self.mkdir("proyecto", "src", "app")
        self.assertEqual(prepare.default_project(sub), self.proyecto)
        ctx = prepare.prepare_run(args(output=self.out, prompt="p"), cwd=sub, now=AHORA)
        self.assertEqual(ctx.project, self.proyecto)

    @unittest.skipUnless(shutil.which("git"), "no hay git")
    def test_en_un_worktree_es_la_raiz_del_worktree(self):
        self.git(self.proyecto, "init", "-q")
        self.git(self.proyecto, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "i")
        wt = os.path.join(self.root, "wt")
        self.git(self.proyecto, "worktree", "add", "-q", "-b", "rama", wt)
        sub = self.mkdir("wt", "x")
        self.assertEqual(prepare.default_project(sub), wt)

    @unittest.skipUnless(shutil.which("git"), "no hay git")
    def test_sin_git_es_la_carpeta_actual(self):
        sub = self.mkdir("sin-git", "dentro")
        with unittest.mock.patch.dict(os.environ, {"GIT_CEILING_DIRECTORIES": self.root}):
            self.assertEqual(prepare.default_project(sub), sub)

    def test_si_no_hay_git_instalado_es_la_carpeta_actual(self):
        with unittest.mock.patch("subprocess.run", side_effect=FileNotFoundError("git")):
            self.assertEqual(prepare.default_project(self.proyecto), self.proyecto)

    def test_usa_la_carpeta_actual_del_proceso_si_no_se_dice_cual(self):
        cwd = os.getcwd()
        os.chdir(self.proyecto)
        self.addCleanup(os.chdir, cwd)
        with unittest.mock.patch("subprocess.run", side_effect=FileNotFoundError("git")):
            self.assertEqual(prepare.default_project(), self.proyecto)


class CmdRunTest(Base):
    def setUp(self):
        super().setUp()
        # `run` llega a lanzar la VM: con el sbx falso y sin tocar el HOME de verdad.
        self.fake = fakesbx.FakeSbx(self)
        self.fake.add_template("docker.io/library/agent-sandbox")
        self.fake.claude(steps=[], match="claude -p")
        patch = unittest.mock.patch.dict(os.environ, {"HOME": self.mkdir("home")})
        patch.start()
        self.addCleanup(patch.stop)

    def lanzar(self, *argv):
        err, out = io.StringIO(), io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
            codigo = cli.main(list(argv))
        return codigo, err.getvalue()

    def test_run_valido_prepara_la_carpeta_y_lanza_el_agente(self):
        codigo, err = self.lanzar("run", "--output", self.out, "--prompt", "hola", "--project", self.proyecto,
                                  "--timeout", "60")
        self.assertEqual(codigo, 0, err)
        self.assertEqual(output.read_json(os.path.join(self.out, "request.json"))["timeout_s"], 60)
        with open(os.path.join(self.out, "prompt.md"), encoding="utf-8") as f:
            self.assertEqual(f.read(), "hola")
        self.assertEqual(self.fake.agent_call().stdin_messages()[0]["message"]["content"], "hola")

    def test_error_de_uso_sale_con_2_en_espanol_y_sin_tocar_output(self):
        for argv in (
            ["run", "--prompt", "x"],
            ["run", "--output", self.out],
            ["run", "--output", self.out, "--prompt", "x", "--prompt-file", "y"],
            ["run", "--output", self.out, "--prompt-file", os.path.join(self.root, "nada")],
            ["run", "--output", self.out, "--prompt", "x", "--timeout", "abc"],
            ["run", "--output", self.out, "--prompt", "x", "--project", os.path.join(self.root, "nada")],
            ["run", "--output", self.out, "--prompt", "x", "--agent", "opencode", "--model", "sin-proveedor"],
        ):
            with self.subTest(argv=argv):
                codigo, err = self.lanzar(*argv)
                self.assertEqual(codigo, 2)
                self.assertIn("Error:", err)
                self.assertFalse(os.path.exists(self.out))

    def test_output_con_algo_sale_con_2(self):
        os.makedirs(self.out)
        self.escribir(os.path.join(self.out, "x"))
        codigo, err = self.lanzar("run", "--output", self.out, "--prompt", "x", "--project", self.proyecto)
        self.assertEqual(codigo, 2)
        self.assertEqual(os.listdir(self.out), ["x"])

    def test_agent_invalido_lo_rechaza_argparse_con_2(self):
        with contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as ctx:
                cli.main(["run", "--output", self.out, "--prompt", "x", "--agent", "gpt"])
        self.assertEqual(ctx.exception.code, 2)


if __name__ == "__main__":
    unittest.main()
