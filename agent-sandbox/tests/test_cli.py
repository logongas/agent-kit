import contextlib
import io
import os
import subprocess
import unittest
import unittest.mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)

from agent_sandbox import VERSION, cli

LANZADOR = os.path.join(_path.RAIZ, "agent-sandbox.sh")
ORDENES = ["run", "exec", "answer", "status", "stop", "list", "setup"]


class VersionTest(unittest.TestCase):
    def test_version(self):
        self.assertEqual(VERSION, "0.1.0")


class CliTest(unittest.TestCase):
    def lanzar(self, *argv):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            codigo = cli.main(list(argv))
        return codigo, err.getvalue()

    def test_todas_las_ordenes_estan_hechas(self):
        self.assertEqual(sorted(cli.COMANDOS), sorted(ORDENES))

    def test_una_orden_sin_hacer_sale_con_2(self):
        comandos = {k: v for k, v in cli.COMANDOS.items() if k != "list"}
        with unittest.mock.patch.dict(cli.COMANDOS, comandos, clear=True):
            codigo, err = self.lanzar("list")
        self.assertEqual(codigo, 2)
        self.assertIn("no está hecha", err)

    def test_run_acepta_sus_opciones(self):
        args = cli.crear_parser().parse_args(
            ["run", "--output", "o", "--prompt", "p", "--agent", "opencode", "--model", "m",
             "--timeout", "60", "--project", "d", "--answerer", "c", "--wait", "10"]
        )
        self.assertEqual((args.agent, args.timeout, args.wait), ("opencode", "60", "10"))

    def test_run_terminal_es_booleana_y_por_defecto_falsa(self):
        parser = cli.crear_parser()
        self.assertIs(parser.parse_args(["run", "--output", "o"]).terminal, False)
        args = parser.parse_args(["run", "--output", "o", "--terminal"])
        self.assertIs(args.terminal, True)
        self.assertIsNone(args.prompt)

    def test_run_terminal_no_cambia_los_valores_por_defecto_que_se_comprueban(self):
        # --terminal prohíbe --agent opencode, --timeout, --wait y --answerer: sin darlos, quedan en su valor «no dado».
        args = cli.crear_parser().parse_args(["run", "--output", "o", "--terminal"])
        self.assertEqual((args.agent, args.timeout, args.wait, args.answerer, args.no_ask, args.json_schema),
                         ("claude", None, None, None, False, None))

    def test_run_no_tiene_d_ni_json(self):
        for opcion in ("-d", "--json"):
            with self.subTest(opcion=opcion), contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit) as ctx:
                    cli.crear_parser().parse_args(["run", opcion])
                self.assertEqual(ctx.exception.code, 2)

    def test_sin_orden_es_error_de_uso(self):
        with contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as ctx:
                cli.main([])
        self.assertEqual(ctx.exception.code, 2)


class LanzadorTest(unittest.TestCase):
    def test_help_enseña_las_ordenes(self):
        r = subprocess.run([LANZADOR, "--help"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        for orden in ORDENES:
            self.assertIn(orden, r.stdout)

    def test_sin_python_valido_sale_con_5(self):
        import shutil
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            # Un PATH con solo lo que usa el lanzador (y ningún python).
            for nombre in ("dirname", "readlink"):
                os.symlink(shutil.which(nombre), os.path.join(tmp, nombre))
            env = dict(os.environ, PATH=tmp)
            r = subprocess.run(["/bin/bash", LANZADOR, "--help"], capture_output=True, text=True, env=env)
        self.assertEqual(r.returncode, 5, r.stderr)
        self.assertIn("3.10", r.stderr)

    def test_funciona_desde_un_enlace(self):
        import tempfile

        with tempfile.TemporaryDirectory() as tmp:
            enlace = os.path.join(tmp, "agent-sandbox.sh")
            os.symlink(LANZADOR, enlace)
            r = subprocess.run([enlace, "--version"], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn(VERSION, r.stdout)


if __name__ == "__main__":
    unittest.main()
