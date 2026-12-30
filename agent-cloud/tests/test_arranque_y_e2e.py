"""Tests de comprobar-arranque.sh, artefacto-e2e.sh y portada.sh:
python3 -m unittest discover -s agent-cloud/tests"""

import json
import os
import subprocess
import tempfile
import unittest

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")

# "just info" escribe $FALSO_INFO; "curl" apunta la URL en $FALSO_URLS y da el código $FALSO_CODIGO.
JUST_FALSO = """#!/usr/bin/env bash
[[ $1 == info ]] || exit 1
printf '%s\\n' "$FALSO_INFO"
"""
CURL_FALSO = """#!/usr/bin/env bash
printf '%s\\n' "${@: -1}" >>"$FALSO_URLS"
printf '%s' "$FALSO_CODIGO"
[[ $FALSO_CODIGO != 000 ]]
"""

FRONT = "http://localhost:4200"
BACK = "http://localhost:8080"


class Base(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.raiz = temporal.name
        self.proyecto = os.path.join(self.raiz, "proyecto")
        os.makedirs(self.proyecto)

    def ruta(self, nombre):
        return os.path.join(self.raiz, nombre)

    def escribir(self, nombre, texto="x", modo=None):
        ruta = self.ruta(nombre)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as fichero:
            fichero.write(texto)
        if modo:
            os.chmod(ruta, modo)
        return ruta

    def lanzar(self, script, *argumentos, **entorno):
        return subprocess.run(
            ["bash", os.path.join(LIB, script), *argumentos], cwd=self.proyecto,
            env={**os.environ, **entorno}, capture_output=True, text=True, timeout=60)


class Arranque(Base):
    def comprobar(self, servicios, codigo="200"):
        self.escribir("bin/just", JUST_FALSO, 0o755)
        self.escribir("bin/curl", CURL_FALSO, 0o755)
        resultado = self.lanzar(
            "comprobar-arranque.sh",
            PATH=self.ruta("bin") + os.pathsep + os.environ["PATH"],
            FALSO_INFO=json.dumps({"services": servicios}),
            FALSO_URLS=self.ruta("urls"), FALSO_CODIGO=codigo)
        try:
            with open(self.ruta("urls"), encoding="utf-8") as fichero:
                urls = fichero.read().split()
        except FileNotFoundError:
            urls = []
        return resultado, urls

    def test_front_y_back(self):
        resultado, urls = self.comprobar({
            "back": {"url": BACK, "running": True},
            "front": {"url": FRONT, "running": True},
            "db": {"url": "jdbc:postgresql://localhost:5432/app", "running": True}})
        self.assertEqual(resultado.returncode, 0, resultado.stdout + resultado.stderr)
        self.assertEqual(urls, [FRONT])

    def test_solo_back(self):
        resultado, urls = self.comprobar({"back": {"url": BACK, "running": True}}, codigo="404")
        self.assertEqual(resultado.returncode, 0, resultado.stdout + resultado.stderr)
        self.assertEqual(urls, [BACK])

    def test_servicio_parado(self):
        resultado, _ = self.comprobar({
            "front": {"url": FRONT, "running": True},
            "db": {"url": "jdbc:x", "running": False}})
        self.assertEqual(resultado.returncode, 1)
        self.assertIn("::error::just info no da running en db", resultado.stdout)

    def test_codigo_500_o_sin_respuesta(self):
        for codigo in ("500", "503", "000"):
            with self.subTest(codigo=codigo):
                resultado, _ = self.comprobar({"front": {"url": FRONT, "running": True}}, codigo)
                self.assertEqual(resultado.returncode, 1)
                self.assertIn(f"responde {codigo}", resultado.stdout)

    def test_sin_aplicacion(self):
        resultado, urls = self.comprobar({})
        self.assertEqual(resultado.returncode, 0, resultado.stdout + resultado.stderr)
        self.assertEqual(urls, [])

    def test_formato_inesperado(self):
        for servicios in (None, [], "x", {"back": BACK}):
            with self.subTest(servicios=servicios):
                resultado, urls = self.comprobar(servicios)
                self.assertEqual(resultado.returncode, 1)
                self.assertIn("formato esperado", resultado.stdout)
                self.assertEqual(urls, [])

    def test_sin_url_de_la_app(self):
        for servicios in ({"db": {"url": "jdbc:x", "running": True}},
                          {"front": {"url": "-o/tmp/x", "running": True}}):
            with self.subTest(servicios=servicios):
                resultado, urls = self.comprobar(servicios)
                self.assertEqual(resultado.returncode, 1)
                self.assertEqual(urls, [])


class Artefacto(Base):
    def setUp(self):
        super().setUp()
        self.destino = self.ruta("e2e")

    def preparar(self):
        salida = self.escribir("salida", "")
        resultado = self.lanzar("artefacto-e2e.sh", "preparar", self.destino, GITHUB_OUTPUT=salida)
        self.assertEqual(resultado.returncode, 0, resultado.stdout + resultado.stderr)
        with open(salida, encoding="utf-8") as fichero:
            return fichero.read().strip()

    def ficheros(self, carpeta):
        return sorted(
            os.path.relpath(os.path.join(actual, nombre), carpeta)
            for actual, carpetas, nombres in os.walk(carpeta)
            for nombre in nombres + [c for c in carpetas if os.path.islink(os.path.join(actual, c))])

    def portada(self):
        sitio = self.ruta("sitio")
        resultado = self.lanzar(
            "portada.sh", self.destino, sitio, RAMA="r", COMMIT="c", E2E="bien",
            URL_EJECUCION="https://github.com/a/b/actions/runs/1")
        return resultado, sitio

    def test_informe_en_otra_carpeta(self):
        self.escribir("proyecto/web/app/playwright-report/index.html")
        self.escribir("proyecto/web/app/playwright-report/data/a.png")
        self.escribir("proyecto/node_modules/x/playwright-report/index.html", "de node_modules")
        self.escribir("proyecto/.run/videos/un test.webm")
        self.assertEqual(self.preparar(), "hay-informe=true")
        self.assertEqual(self.ficheros(self.destino),
                         ["informe/data/a.png", "informe/index.html", "videos/un test.webm"])
        resultado, sitio = self.portada()
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertEqual(self.ficheros(sitio), [
            "index.html", "informe/data/a.png", "informe/index.html", "videos/un test.webm"])
        with open(os.path.join(sitio, "index.html"), encoding="utf-8") as fichero:
            self.assertIn('src="videos/un%20test.webm"', fichero.read())

    def test_varios_informes(self):
        self.escribir("proyecto/a/b/playwright-report/index.html", "hondo")
        self.escribir("proyecto/z/playwright-report/index.html", "cerca")
        self.preparar()
        with open(os.path.join(self.destino, "informe", "index.html"), encoding="utf-8") as fichero:
            self.assertEqual(fichero.read(), "cerca")

    def test_sin_informe(self):
        self.escribir("proyecto/.run/videos/a.webm")
        self.escribir("proyecto/playwright-report/otro.txt")
        self.assertEqual(self.preparar(), "hay-informe=false")
        self.assertEqual(self.ficheros(self.destino), ["videos/a.webm"])
        resultado, _ = self.portada()
        self.assertEqual(resultado.returncode, 1)
        self.assertIn("No hay informe", resultado.stderr)

    def test_enlaces_simbolicos(self):
        secreto = self.escribir("fuera/index.html", "secreto")
        fuera = self.ruta("fuera")
        self.escribir("proyecto/cliente/playwright-report/index.html")
        os.symlink(secreto, self.ruta("proyecto/cliente/playwright-report/robado"))
        os.symlink(fuera, self.ruta("proyecto/playwright-report"))
        os.symlink(fuera, self.ruta("proyecto/.run"))
        self.assertEqual(self.preparar(), "hay-informe=true")
        self.assertEqual(self.ficheros(self.destino), ["informe/index.html"])
        self.assertTrue(os.path.exists(secreto))

    def test_destino_ocupado(self):
        self.escribir("e2e/x")
        resultado = self.lanzar("artefacto-e2e.sh", "preparar", self.destino,
                                GITHUB_OUTPUT=self.ruta("salida"))
        self.assertEqual(resultado.returncode, 1)

    def test_limpiar(self):
        fuera = self.escribir("fuera/videos/v.webm")
        self.escribir("proyecto/a/playwright-report/index.html")
        modulo = self.escribir("proyecto/node_modules/x/playwright-report/index.html")
        os.symlink(self.ruta("fuera"), self.ruta("proyecto/.run"))
        os.symlink(self.ruta("fuera"), self.ruta("proyecto/playwright-report"))
        resultado = self.lanzar("artefacto-e2e.sh", "limpiar")
        self.assertEqual(resultado.returncode, 0, resultado.stderr)
        self.assertEqual(sorted(os.listdir(self.proyecto)), ["a", "node_modules"])
        self.assertEqual(os.listdir(self.ruta("proyecto/a")), [])
        self.assertTrue(os.path.exists(fuera))
        self.assertTrue(os.path.exists(modulo))


if __name__ == "__main__":
    unittest.main()
