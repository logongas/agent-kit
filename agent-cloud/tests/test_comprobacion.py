"""Tests de pasar-receta.sh, con el just de verdad, y de resumen-comprobacion.sh:
python3 -m unittest discover -s agent-cloud/tests"""

import os
import shutil
import subprocess
import tempfile
import time
import unittest

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")


class Base(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.raiz = temporal.name

    def lanzar(self, script, *argumentos, **variables):
        """Devuelve el código, lo que escribe y lo que deja en GITHUB_OUTPUT."""
        salidas = os.path.join(self.raiz, "salidas")
        open(salidas, "w").close()
        r = subprocess.run(["bash", os.path.join(LIB, script), *argumentos], cwd=self.raiz, text=True,
                           env={**os.environ, "GITHUB_OUTPUT": salidas,
                                "GITHUB_STEP_SUMMARY": os.path.join(self.raiz, "resumen"), **variables},
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=60)
        with open(salidas, encoding="utf-8") as fichero:
            return r.returncode, r.stdout, fichero.read()


@unittest.skipUnless(shutil.which("just"), "no está just")
class PasarReceta(Base):
    def receta(self, cuerpo, nombre="test-offline-slow", **variables):
        with open(os.path.join(self.raiz, "justfile"), "w", encoding="utf-8") as fichero:
            fichero.write(cuerpo)
        return self.lanzar("pasar-receta.sh", nombre, **variables)

    def test_bien_y_mal(self):
        codigo, log, salidas = self.receta("test-offline-slow:\n    @echo hola\n")
        self.assertEqual((codigo, salidas), (0, "resultado=bien\n"))
        self.assertIn("hola\n", log)
        codigo, log, salidas = self.receta("test-offline-slow:\n    @echo motivo >&2; exit 3\n")
        self.assertEqual((codigo, salidas), (1, "resultado=mal\n"))
        self.assertIn("motivo\n", log)

    def test_no_implementada(self):
        mensaje = "ERROR: test-offline-slow.sh no está implementado"
        for cuerpo in ("build:\n    @true\n", f"test-offline-slow:\n    @echo '{mensaje}' >&2; exit 1\n"):
            with self.subTest(cuerpo=cuerpo):
                codigo, _, salidas = self.receta(cuerpo)
                self.assertEqual((codigo, salidas), (0, "resultado=no implementada\n"))
        # Que lo diga un test en otra línea, o que el justfile esté mal, sí es un fallo.
        for cuerpo in (f"test-offline-slow:\n    @echo 'x {mensaje}'; exit 1\n", "test-offline-slow:\nmal\n"):
            with self.subTest(cuerpo=cuerpo):
                codigo, _, salidas = self.receta(cuerpo)
                self.assertEqual((codigo, salidas), (1, "resultado=mal\n"))

    def test_sin_la_app(self):
        cuerpo = "test-online-slow:\n    @echo 'La app no está arrancada: lanza antes start' >&2; exit 1\n"
        for arrancar, esperado in [("no implementada", (0, "resultado=no implementada\n")),
                                   ("bien", (1, "resultado=mal\n"))]:
            codigo, _, salidas = self.receta(cuerpo, "test-online-slow", ARRANCAR=arrancar)
            self.assertEqual((codigo, salidas), esperado)

    def test_no_espera_a_lo_que_deja_en_segundo_plano(self):
        inicio = time.monotonic()
        codigo, log, _ = self.receta("start:\n    @sleep 20 & echo $! ; echo arrancada\n", "start")
        self.assertLess(time.monotonic() - inicio, 10)
        self.assertEqual(codigo, 0)
        subprocess.run(["kill", log.split("\n")[0]])


class Resumen(Base):
    def test_resumen(self):
        codigo, _, salidas = self.lanzar(
            "resumen-comprobacion.sh", COMPILAR="bien", TESTS="failure", TESTS_LENTOS="no implementada",
            ARRANCAR="cancelled", RESPONDE="skipped", E2E="")
        self.assertEqual(codigo, 0)
        self.assertEqual(salidas, "compilar=bien\ntests=mal\ntests-lentos=no implementada\narrancar=mal\n"
                                  "responde=no ejecutado\ne2e=no ejecutado\n")


if __name__ == "__main__":
    unittest.main()
