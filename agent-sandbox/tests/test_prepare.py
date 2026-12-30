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
            "then_prompt": None,
            "timeout_s": 3600,
            "answerer": "mi-orden --x",
            "wait_s": 30,
            "no_ask": False,
            "git": "ro",
            "terminal": False,
            "json_schema_file": None,
            "user_config": True,
            "skills": [],
            "mounts": [],
            "executor_version": VERSION,
        }
        leido = output.read_json(os.path.join(self.out, "request.json"))
        self.assertEqual(leido, esperado)
        self.assertEqual(list(leido), list(esperado))  # y en este orden, con schema_version primero
        self.assertEqual(ctx.request, esperado)

    def test_git_rw(self):
        ctx = self.prepare(git="rw")
        self.assertEqual((ctx.git, ctx.request["git"]), ("rw", "rw"))
        self.assertEqual(output.read_json(os.path.join(self.out, "request.json"))["git"], "rw")

    def test_git_rw_en_una_subcarpeta_del_repositorio_o_de_un_worktree_es_error_de_uso(self):
        def git(*orden):
            subprocess.run(["git", "-c", "user.name=a", "-c", "user.email=a@b", *orden],
                           cwd=self.proyecto, check=True, capture_output=True)

        git("init", "-q")
        git("commit", "-q", "--allow-empty", "-m", "uno")
        worktree = os.path.join(self.root, "wt")
        git("worktree", "add", "-q", worktree)
        for raiz in (self.proyecto, worktree):
            subcarpeta = os.path.join(raiz, "sub", "otra")
            os.makedirs(subcarpeta)
            with self.subTest(raiz=raiz):
                mensaje = self.assertUso("la raíz del repositorio o del worktree", project=subcarpeta, git="rw")
                self.assertIn("«%s»" % raiz, mensaje)
                self.assertFalse(os.path.exists(self.out))
        # Read only, a subfolder is still fine; and so is the root of the worktree with rw.
        self.assertEqual(self.prepare(project=os.path.join(self.proyecto, "sub")).git, "ro")
        self.out = os.path.join(self.root, "resultados", "r2")
        self.assertEqual(self.prepare(project=worktree, git="rw").git, "rw")

    def test_git_que_no_es_ro_ni_rw_es_error_de_uso(self):
        with self.assertRaises(UsageError):
            self.prepare(git="si")
        self.assertFalse(os.path.exists(self.out))

    def test_json_schema(self):
        texto = '{\n  "type": "object",\n  "title": "año"\n}\n'
        esquema = self.escribir(os.path.join(self.root, "esquema.json"), texto.encode("utf-8"))
        ctx = self.prepare(json_schema=esquema)
        self.assertEqual((ctx.json_schema, ctx.json_schema_file), (texto, esquema))
        self.assertEqual(output.read_json(os.path.join(self.out, "request.json"))["json_schema_file"], esquema)

    def test_json_schema_que_no_vale_es_error_de_uso(self):
        roto = self.escribir(os.path.join(self.root, "roto.json"), b"{")
        binario = self.escribir(os.path.join(self.root, "binario.json"), b"\xff")
        for valor, texto in (
            (roto, "no es JSON"), (binario, "UTF-8"), (os.path.join(self.root, "nada"), "no existe"),
            (self.proyecto, "no es un fichero"),
        ):
            with self.subTest(valor=valor):
                self.assertUso(texto, json_schema=valor)
                self.assertFalse(os.path.exists(self.out))

    def test_json_schema_con_opencode_es_error_de_uso(self):
        esquema = self.escribir(os.path.join(self.root, "esquema.json"), b"{}")
        self.assertUso("solo para Claude", agent="opencode", json_schema=esquema)
        self.assertFalse(os.path.exists(self.out))

    def test_no_ask(self):
        ctx = self.prepare(no_ask=True)
        self.assertEqual((ctx.no_ask, ctx.request["no_ask"]), (True, True))
        self.assertTrue(output.read_json(os.path.join(self.out, "request.json"))["no_ask"])

    def test_no_ask_con_answerer_o_wait_es_error_de_uso(self):
        for opciones in ({"answerer": "mi-orden"}, {"wait": "5"}):
            with self.subTest(opciones=opciones):
                self.assertUso("--no-ask", no_ask=True, **opciones)
                self.assertFalse(os.path.exists(self.out))

    def test_no_user_config(self):
        ctx = self.prepare(no_user_config=True)
        self.assertEqual((ctx.request["user_config"], ctx.request["skills"]), (False, []))

    def test_skills(self):
        a, b = self.mkdir("a"), self.mkdir("b")
        self.mkdir("a", "uno")
        self.mkdir("b", "dos")
        enlace = os.path.join(self.root, "enlace-a")
        os.symlink(a, enlace)
        ctx = self.prepare(no_user_config=True, skills=[enlace, b])
        self.assertEqual(ctx.skills, [a, b])
        self.assertEqual(output.read_json(os.path.join(self.out, "request.json"))["skills"], [a, b])

    def test_skills_sin_no_user_config_es_error_de_uso(self):
        self.assertUso("--no-user-config", skills=[self.mkdir("a")])
        self.assertFalse(os.path.exists(self.out))

    def test_skills_con_una_entrada_repetida_es_error_de_uso(self):
        a, b = self.mkdir("a"), self.mkdir("b")
        self.mkdir("a", "uno")
        self.escribir(os.path.join(b, "uno"))
        self.assertUso("«uno»", no_user_config=True, skills=[a, b])
        self.assertFalse(os.path.exists(self.out))

    def test_skills_que_no_vale_es_error_de_uso(self):
        fichero = self.escribir(os.path.join(self.root, "fichero"))
        for valor, texto in (
            (self.mkdir("a:b"), "«:»"), (os.path.join(self.root, "nada"), "no existe"), (fichero, "no es una carpeta"),
            ("", "vacío"),
        ):
            with self.subTest(valor=valor):
                self.assertUso(texto, no_user_config=True, skills=[valor])
                self.assertFalse(os.path.exists(self.out))

    def test_mount(self):
        a, dentro = self.mkdir("a"), self.mkdir("proyecto", "docs")
        self.assertEqual(os.path.dirname(dentro), self.proyecto)
        enlace = os.path.join(self.root, "enlace-a")
        os.symlink(a, enlace)
        ctx = self.prepare(mount=[enlace, dentro, a])
        self.assertEqual(ctx.mounts, [a, dentro])
        self.assertEqual(output.read_json(os.path.join(self.out, "request.json"))["mounts"], [a, dentro])

    def test_mount_que_no_vale_es_error_de_uso(self):
        fichero = self.escribir(os.path.join(self.root, "fichero"))
        enlace = os.path.join(self.root, "enlace-proyecto")
        os.symlink(self.proyecto, enlace)
        for valor, texto in (
            (self.mkdir("a:b"), "«:»"), (os.path.join(self.root, "nada"), "no existe"), (fichero, "no es una carpeta"),
            ("", "vacío"), (self.proyecto, "lo contiene"), (enlace, "lo contiene"), (self.root, "lo contiene"),
            ("/", "lo contiene"),
        ):
            with self.subTest(valor=valor):
                self.assertUso(texto, mount=[valor])
                self.assertFalse(os.path.exists(self.out))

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


@contextlib.contextmanager
def con_terminal(stdin=True, stdout=True):
    """`sys.stdin` y `sys.stdout` con `isatty()` verdadero o falso, para `--terminal`."""

    class Falso(io.StringIO):
        def __init__(self, tty):
            super().__init__()
            self._tty = tty

        def isatty(self):
            return self._tty

    with unittest.mock.patch("sys.stdin", Falso(stdin)), unittest.mock.patch("sys.stdout", Falso(stdout)):
        yield


class TerminalTest(Base):
    def prepare(self, **kw):
        with con_terminal():
            return super().prepare(**kw)

    def assertUso(self, texto=None, **kw):
        with con_terminal():
            return super().assertUso(texto, **kw)

    def test_sin_terminal_el_request_lleva_terminal_false(self):
        ctx = self.prepare()
        self.assertIs(ctx.terminal, False)
        self.assertIs(ctx.request["terminal"], False)

    def test_terminal_sin_prompt_es_valido_y_no_escribe_prompt_md(self):
        ctx = self.prepare(prompt=None, terminal=True)
        self.assertIs(ctx.terminal, True)
        self.assertIsNone(ctx.prompt)
        self.assertIsNone(ctx.prompt_text)
        self.assertEqual(os.listdir(self.out), ["request.json"])
        leido = output.read_json(os.path.join(self.out, "request.json"))
        self.assertIs(leido["terminal"], True)
        self.assertIsNone(leido["prompt_source"])
        self.assertIsNone(leido["prompt_file"])
        self.assertEqual(leido, ctx.request)

    def test_terminal_con_prompt_o_con_prompt_file(self):
        ctx = self.prepare(prompt="hola", terminal=True, model="haiku")
        self.assertEqual(sorted(os.listdir(self.out)), ["prompt.md", "request.json"])
        self.assertEqual((ctx.request["terminal"], ctx.request["prompt_source"]), (True, "argument"))
        self.assertEqual(ctx.request["model"], "haiku")
        shutil.rmtree(os.path.dirname(self.out))
        fichero = self.escribir(os.path.join(self.root, "p.md"), b"desde fichero")
        ctx = self.prepare(prompt=None, prompt_file=fichero, terminal=True)
        self.assertEqual(sorted(os.listdir(self.out)), ["prompt.md", "request.json"])
        self.assertEqual((ctx.request["prompt_source"], ctx.request["prompt_file"]), ("file", fichero))

    def test_terminal_con_los_dos_prompts_o_uno_vacio_sigue_siendo_error(self):
        fichero = self.escribir(os.path.join(self.root, "p.md"), b"hola")
        vacio = self.escribir(os.path.join(self.root, "v.md"), b"\n")
        self.assertUso("no con los dos", prompt="hola", prompt_file=fichero, terminal=True)
        self.assertUso("vacío", prompt="", terminal=True)
        self.assertUso("vacío", prompt="  \n", terminal=True)
        self.assertUso("vacío", prompt=None, prompt_file=vacio, terminal=True)
        self.assertFalse(os.path.exists(os.path.dirname(self.out)))

    def test_sin_terminal_el_prompt_sigue_siendo_obligatorio(self):
        self.assertUso("Falta el prompt", prompt=None)
        self.assertUso("Falta el prompt", prompt=None, terminal=False)

    def test_opciones_que_no_van_con_terminal(self):
        casos = (
            ("--answerer", dict(answerer="orden")),
            ("--wait", dict(wait="30")),
            ("--no-ask", dict(no_ask=True)),
            ("--json-schema", dict(json_schema=self.escribir(os.path.join(self.root, "e.json"), b"{}"))),
            ("--timeout", dict(timeout="60")),
        )
        for opcion, kw in casos:
            for agente in ("claude", "opencode"):
                if agente == "opencode" and opcion == "--json-schema":
                    continue  # con OpenCode ya es un error sin --terminal, pero también nombra la opción (abajo)
                with self.subTest(opcion=opcion, agente=agente):
                    self.assertUso(opcion, prompt=None, terminal=True, agent=agente, **kw)
                    self.assertFalse(os.path.exists(os.path.dirname(self.out)))
        self.assertUso("--json-schema", prompt=None, terminal=True, agent="opencode", **dict(casos[3][1]))

    def test_terminal_vale_con_opencode_con_y_sin_modelo_y_prompt(self):
        for kw in (dict(prompt=None), dict(prompt="hola", model="opencode/big-pickle")):
            with self.subTest(kw=kw):
                shutil.rmtree(os.path.dirname(self.out), ignore_errors=True)
                ctx = self.prepare(terminal=True, agent="opencode", **kw)
                self.assertEqual((ctx.agent, ctx.terminal, ctx.model), ("opencode", True, kw.get("model")))
                self.assertEqual((ctx.request["agent"], ctx.request["terminal"]), ("opencode", True))

    def test_terminal_con_opencode_pide_el_modelo_como_proveedor_modelo(self):
        self.assertUso("proveedor/modelo", prompt=None, terminal=True, agent="opencode", model="big-pickle")

    def test_las_mismas_opciones_sin_terminal_siguen_valiendo(self):
        esquema = self.escribir(os.path.join(self.root, "e.json"), b"{}")
        for kw in (dict(answerer="orden"), dict(wait="30"), dict(no_ask=True), dict(json_schema=esquema),
                   dict(timeout="60"), dict(agent="opencode")):
            with self.subTest(kw=kw):
                shutil.rmtree(os.path.dirname(self.out), ignore_errors=True)
                self.assertFalse(self.prepare(**kw).terminal)

    def test_otras_opciones_si_van_con_terminal(self):
        ctx = self.prepare(prompt=None, terminal=True, git="rw", mount=[self.mkdir("m")], no_user_config=True,
                           skills=[self.mkdir("s")], model="opus")
        self.assertEqual((ctx.git, ctx.model, ctx.user_config), ("rw", "opus", False))

    def test_sin_tty_es_error_de_uso(self):
        for stdin, stdout in ((False, True), (True, False), (False, False)):
            with self.subTest(stdin=stdin, stdout=stdout):
                with con_terminal(stdin, stdout):
                    with self.assertRaises(UsageError) as ctx:
                        prepare.prepare_run(args(output=self.out, project=self.proyecto, terminal=True),
                                            cwd=self.proyecto, now=AHORA)
                self.assertIn("--terminal necesita una terminal", str(ctx.exception))
                self.assertFalse(os.path.exists(os.path.dirname(self.out)))

    def test_sin_terminal_no_se_mira_el_tty(self):
        with con_terminal(False, False):
            ctx = prepare.prepare_run(args(output=self.out, project=self.proyecto, prompt="x"),
                                      cwd=self.proyecto, now=AHORA)
        self.assertFalse(ctx.terminal)

    def test_create_run_sin_prompt_no_crea_prompt_md_aunque_haya_otros_ficheros_de_resultados(self):
        with con_terminal():
            ctx = prepare.validate_run(args(output=self.out, project=self.proyecto, terminal=True), cwd=self.proyecto)
        self.assertFalse(os.path.exists(self.out))  # validar no toca nada
        prepare.create_run(ctx, now=AHORA)
        self.assertFalse(os.path.exists(os.path.join(self.out, "prompt.md")))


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

    def lanzar_con_terminal(self, *argv):
        err = io.StringIO()
        with con_terminal(), contextlib.redirect_stderr(err):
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

    def test_json_schema_con_opencode_sale_con_2(self):
        esquema = self.escribir(os.path.join(self.root, "esquema.json"), b"{}")
        codigo, err = self.lanzar("run", "--output", self.out, "--prompt", "x", "--project", self.proyecto,
                                  "--agent", "opencode", "--json-schema", esquema)
        self.assertEqual(codigo, 2)
        self.assertIn("solo para Claude", err)
        self.assertFalse(os.path.exists(self.out))

    def test_then_prompt_llega_a_request_json(self):
        codigo, err = self.lanzar("run", "--output", self.out, "--prompt", "x", "--project", self.proyecto,
                                  "--then-prompt", "y después ñ")
        self.assertEqual(codigo, 0, err)
        self.assertEqual(output.read_json(os.path.join(self.out, "request.json"))["then_prompt"], "y después ñ")

    def test_then_prompt_con_opciones_incompatibles_o_vacio_sale_con_2(self):
        esquema = self.escribir(os.path.join(self.root, "esquema.json"), b"{}")
        for texto, extra, motivo in (
            ("y", ["--agent", "opencode"], "--then-prompt no va con --agent opencode"),
            ("y", ["--terminal"], "--then-prompt no va con --terminal"),
            ("y", ["--json-schema", esquema], "--then-prompt no va con --json-schema"),
            (" \n", [], "--then-prompt está vacío"),
        ):
            with self.subTest(motivo=motivo):
                codigo, err = self.lanzar_con_terminal("run", "--output", self.out, "--prompt", "x", "--project",
                                                       self.proyecto, "--then-prompt", texto, *extra)
                self.assertEqual(codigo, 2)
                self.assertIn(motivo, err)
                self.assertFalse(os.path.exists(self.out))

    def test_skills_sin_no_user_config_sale_con_2(self):
        codigo, err = self.lanzar("run", "--output", self.out, "--prompt", "x", "--project", self.proyecto,
                                  "--skills", self.mkdir("s"))
        self.assertEqual(codigo, 2)
        self.assertIn("--no-user-config", err)
        self.assertFalse(os.path.exists(self.out))

    def test_skills_repetible_llega_a_request_json(self):
        a, b = self.mkdir("a"), self.mkdir("b")
        codigo, err = self.lanzar("run", "--output", self.out, "--prompt", "x", "--project", self.proyecto,
                                  "--no-user-config", "--skills", a, "--skills", b)
        self.assertEqual(codigo, 0, err)
        request = output.read_json(os.path.join(self.out, "request.json"))
        self.assertEqual((request["user_config"], request["skills"]), (False, [a, b]))

    def test_mount_repetible_llega_a_request_json(self):
        a, b = self.mkdir("a"), self.mkdir("b")
        codigo, err = self.lanzar("run", "--output", self.out, "--prompt", "x", "--project", self.proyecto,
                                  "--mount", a, "--mount", b)
        self.assertEqual(codigo, 0, err)
        self.assertEqual(output.read_json(os.path.join(self.out, "request.json"))["mounts"], [a, b])

    def test_output_con_algo_sale_con_2(self):
        os.makedirs(self.out)
        self.escribir(os.path.join(self.out, "x"))
        codigo, err = self.lanzar("run", "--output", self.out, "--prompt", "x", "--project", self.proyecto)
        self.assertEqual(codigo, 2)
        self.assertEqual(os.listdir(self.out), ["x"])

    def test_terminal_valido_llega_a_request_json_sin_prompt_md(self):
        ejecucion = unittest.mock.MagicMock()
        ejecucion.return_value.execute.return_value = 0
        with unittest.mock.patch("agent_sandbox.execution.Execution", ejecucion):
            for prompt in ((), ("--prompt", "hola")):
                with self.subTest(prompt=prompt):
                    shutil.rmtree(self.out, ignore_errors=True)
                    codigo, err = self.lanzar_con_terminal(
                        "run", "--output", self.out, "--project", self.proyecto, "--terminal", *prompt)
                    self.assertEqual(codigo, 0, err)
                    request = output.read_json(os.path.join(self.out, "request.json"))
                    self.assertIs(request["terminal"], True)
                    self.assertEqual(request["prompt_source"], "argument" if prompt else None)
                    self.assertEqual(os.path.exists(os.path.join(self.out, "prompt.md")), bool(prompt))
                    self.assertIs(ejecucion.call_args[0][0].terminal, True)

    def test_terminal_con_opciones_incompatibles_sale_con_2_nombrando_la_opcion(self):
        esquema = self.escribir(os.path.join(self.root, "esquema.json"), b"{}")
        for opcion, extra in (
            ("--answerer", ["--answerer", "x"]), ("--wait", ["--wait", "5"]),
            ("--no-ask", ["--no-ask"]), ("--json-schema", ["--json-schema", esquema]),
            ("--timeout", ["--timeout", "60"]),
        ):
            with self.subTest(opcion=opcion):
                codigo, err = self.lanzar_con_terminal(
                    "run", "--output", self.out, "--project", self.proyecto, "--terminal", *extra)
                self.assertEqual(codigo, 2)
                self.assertIn("Error:", err)
                self.assertIn(opcion, err)
                self.assertFalse(os.path.exists(self.out))

    def test_terminal_sin_tty_sale_con_2(self):
        codigo, err = self.lanzar("run", "--output", self.out, "--project", self.proyecto, "--terminal")
        self.assertEqual(codigo, 2)
        self.assertIn("--terminal necesita una terminal", err)
        self.assertFalse(os.path.exists(self.out))

    def test_terminal_con_prompt_vacio_o_repetido_sale_con_2(self):
        for extra in (["--prompt", ""], ["--prompt", "x", "--prompt-file", "y"]):
            with self.subTest(extra=extra):
                codigo, err = self.lanzar_con_terminal(
                    "run", "--output", self.out, "--project", self.proyecto, "--terminal", *extra)
                self.assertEqual(codigo, 2)
                self.assertFalse(os.path.exists(self.out))

    def test_agent_invalido_lo_rechaza_argparse_con_2(self):
        with contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as ctx:
                cli.main(["run", "--output", self.out, "--prompt", "x", "--agent", "gpt"])
        self.assertEqual(ctx.exception.code, 2)


if __name__ == "__main__":
    unittest.main()
