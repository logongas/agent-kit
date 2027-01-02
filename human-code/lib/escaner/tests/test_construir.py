from __future__ import annotations

import base64
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from escaner import construir as modulo
from escaner.construir import HUECO, ErrorHumanCode, construir, incrustar
from escaner.grafo import comprobar_grafo
from escaner.tests.datos import minimo

ABRE = '<script type="application/json" id="datos">'
PAGINA = '<!doctype html>\n<meta name="human-code" content="formato=1">\n' + ABRE + HUECO + "</script>\n"
PNG = b"\x89PNG\r\n\x1a\n\x00\xff"
TRAMPAS = ["</script>", "<!--", "<script>", "$&", "\\1", "\\g<0>", "\u2028", HUECO, '<img src=x onerror="alert(1)">', "ñ 😀"]


def datos_de(pagina):
    """El texto que el navegador daría como contenido de #datos."""
    return pagina.split(ABRE, 1)[1].split("</script>", 1)[0]


class Base(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.raiz = Path(temporal.name)
        self.carpeta = self.raiz / "salida"
        self.carpeta.mkdir()
        self.g = minimo()
        self.html = self.carpeta / "human-code.html"
        # Como en el kit: construir.py busca la plantilla en la carpeta de encima de la suya
        self.programa = self.raiz / "lib" / "escaner" / "construir.py"
        self.programa.parent.mkdir(parents=True)
        shutil.copyfile(modulo.__file__, str(self.programa))
        plantilla = self.raiz / "lib" / "plantilla.html"
        plantilla.write_bytes(PAGINA.encode("utf-8"))
        parche = mock.patch.object(modulo, "PLANTILLA", plantilla)
        parche.start()
        self.addCleanup(parche.stop)

    def guardar(self):
        self.assertEqual(comprobar_grafo(self.g), [])
        (self.carpeta / "grafo.json").write_text(json.dumps(self.g), encoding="utf-8")

    def construido(self):
        return json.loads(datos_de(self.html.read_bytes().decode("utf-8")))

    def con_plantilla(self, cambiar):
        modulo.PLANTILLA.write_bytes(cambiar(PAGINA).encode("utf-8"))

    def falla(self, trozo, *resto):
        antes = self.ficheros()
        with self.assertRaises(ErrorHumanCode) as e:
            construir(self.carpeta, *resto)
        self.assertIn(trozo, str(e.exception))
        self.assertEqual(self.ficheros(), antes)

    def ficheros(self):
        return {str(f): f.read_bytes() for f in self.raiz.rglob("*") if f.is_file()}


class Construir(Base):
    def test_los_datos_vuelven_iguales_y_la_plantilla_no_cambia(self):
        self.guardar()
        self.assertEqual(construir(self.carpeta), [])
        self.assertEqual(self.construido(), self.g)
        pagina = self.html.read_bytes().decode("utf-8")
        self.assertEqual(pagina.replace(datos_de(pagina), HUECO), modulo.PLANTILLA.read_bytes().decode("utf-8"))

    def test_los_textos_tramposos_vuelven_iguales(self):
        for trampa in TRAMPAS:
            with self.subTest(trampa):
                self.g["avisos"][0]["titulo"] = "a " + trampa + " b"
                self.guardar()
                construir(self.carpeta)
                self.assertEqual(self.construido(), self.g)
                self.assertNotIn("<", datos_de(self.html.read_bytes().decode("utf-8")))

    def test_en_otra_salida(self):
        self.guardar()
        otra = self.raiz / "otra.html"
        construir(str(self.carpeta), str(otra))
        self.assertTrue(otra.is_file())
        self.assertFalse(self.html.exists())

    def test_la_imagen_va_dentro_y_el_grafo_no_cambia(self):
        (self.carpeta / "capturas").mkdir()
        (self.carpeta / "capturas" / "clientes.png").write_bytes(PNG)
        self.g["pantallas"][0]["imagen"] = "capturas/clientes.png"
        self.guardar()
        antes = (self.carpeta / "grafo.json").read_bytes()
        self.assertEqual(construir(self.carpeta), [])
        cabeza, datos = self.construido()["pantallas"][0]["imagen"].split(",")
        self.assertEqual((cabeza, base64.b64decode(datos)), ("data:image/png;base64", PNG))
        self.assertEqual((self.carpeta / "grafo.json").read_bytes(), antes)

    def test_una_imagen_que_falta_queda_en_null_con_un_aviso(self):
        self.g["pantallas"][0]["imagen"] = "capturas/no-esta.png"
        self.guardar()
        avisos = construir(self.carpeta)
        self.assertEqual(len(avisos), 1)
        self.assertIn("«clientes»", avisos[0])
        self.assertIn("capturas/no-esta.png", avisos[0])
        self.assertIsNone(self.construido()["pantallas"][0]["imagen"])


class Fallos(Base):
    def test_cero_y_dos_huecos(self):
        for hueco in ("", HUECO * 2):
            with self.subTest(hueco):
                with self.assertRaisesRegex(ErrorHumanCode, "just build"):
                    incrustar("<p>" + hueco + "</p>", self.g)
                self.guardar()
                self.con_plantilla(lambda t: t.replace(HUECO, hueco))
                self.falla("just build")

    def test_otro_formato(self):
        self.guardar()
        self.con_plantilla(lambda t: t.replace("formato=1", "formato=2"))
        self.falla("formato 1 y la página lee el 2")

    def test_una_plantilla_sin_formato_o_que_no_esta(self):
        self.guardar()
        self.con_plantilla(lambda t: t.replace("formato=1", ""))
        self.falla("just build")
        modulo.PLANTILLA.unlink()
        self.falla("just build")

    def test_sin_grafo_o_con_uno_que_no_lo_es(self):
        self.falla("grafo.json")
        for texto in ("{", "[]"):
            (self.carpeta / "grafo.json").write_text(texto, encoding="utf-8")
            self.falla("volver a generarlo")

    def test_si_falla_al_escribir_queda_la_pagina_de_antes_y_nada_a_medias(self):
        self.guardar()
        self.html.write_text("la de antes", encoding="utf-8")
        with mock.patch.object(modulo.os, "replace", side_effect=OSError("disco lleno")):
            self.falla("disco lleno")

    def test_una_salida_imposible(self):
        self.guardar()
        self.falla("no se puede escribir", self.raiz / "no-existe" / "x.html")
        self.falla("no se puede escribir", self.carpeta)


class Programa(Base):
    def lanzar(self, *argumentos):
        p = subprocess.run([sys.executable, "-B", "-X", "utf8", str(self.programa)] + [str(a) for a in argumentos], cwd=str(self.raiz),
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding="utf-8")
        return p.returncode, p.stdout, p.stderr

    def test_bien_con_un_aviso(self):
        self.g["pantallas"][0]["imagen"] = "no-esta.png"
        self.guardar()
        codigo, salida, errores = self.lanzar("salida")
        self.assertEqual((codigo, Path(salida.strip()).resolve()), (0, self.html.resolve()))
        self.assertTrue(errores.startswith("Aviso: Pantalla «clientes»"))
        self.assertEqual(self.lanzar("salida", "otra.html")[0], 0)
        self.assertTrue((self.raiz / "otra.html").is_file())

    def test_mal_sin_traza(self):
        codigo, salida, errores = self.lanzar(self.carpeta)
        self.assertEqual((codigo, salida), (1, ""))
        self.assertTrue(errores.startswith("ERROR: no se puede leer"))
        self.assertNotIn("Traceback", errores)
        codigo, _, errores = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("Uso:", errores)


if __name__ == "__main__":
    unittest.main()
