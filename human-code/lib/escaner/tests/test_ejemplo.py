"""Lo que tiene que tener human-code/example. Si al regenerarlo falla algo, es que ha cambiado: se mira por qué antes de tocar un número."""
from __future__ import annotations

import struct
import unittest
from collections import Counter

from escaner.grafo import Indice, comprobar_grafo
from escaner.pantallas import vistas_de_pantallas
from escaner.tests.datos import EJEMPLO, ejemplo
from escaner.validar import errores_de_vistas


class Ejemplo(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.g = ejemplo("grafo.json")
        cls.indice = Indice(cls.g)
        cls.piezas = [n for n in cls.g["nodos"] if n["clase"] == "fichero"]
        cls.a_mano = [v for v in cls.g["vistas"] if v["grupo"] != "pantalla"]

    def test_cumple_el_contrato(self):
        self.assertEqual(comprobar_grafo(self.g), [])
        self.assertEqual(errores_de_vistas(self.indice, self.g["vistas"], self.g["avisos"]), [])

    def test_piezas_carpetas_y_ficheros(self):
        self.assertEqual(Counter(n["clase"] for n in self.g["nodos"]), {"fichero": 156, "carpeta": 46})
        self.assertEqual(len(self.g["ficheros"]), 299)
        self.assertEqual(len(self.g["fuera"]), 284)

    def test_estados(self):
        # Sin «borrado»: el ejemplo no tiene ninguno.
        self.assertEqual(Counter(n["estado"] for n in self.piezas), {"nuevo": 25, "cambiado": 20, "receta": 47, "igual": 64})

    def test_toda_receta_lleva_nombres(self):
        self.assertEqual([n["id"] for n in self.piezas if n["estado"] == "receta" and not n["receta"].get("nombres")], [])

    def test_relaciones(self):
        relaciones = self.g["relaciones"]
        self.assertEqual(len(relaciones), 399)
        self.assertEqual(sum(r["en"] == "ambas" for r in relaciones), 184)
        self.assertEqual(Counter(r["flujo"] for r in relaciones), {"directo": 263, "no": 117, "inverso": 19})
        self.assertEqual(sum(len(r["detalle"]) for r in relaciones if r["clase"] == "http"), 24)

    def test_quien_implementa_depende_de_la_interfaz_y_no_al_reves(self):
        self.assertEqual([(r["clase"], r["flujo"]) for r in self.g["relaciones"]
                          if r["de"].endswith("/TrabajadorModuleImpl") and r["a"].endswith("/ComprobadorUsuario")], [("implementa", "inverso")])

        def entre(de, a):
            return [(r["de"], r["a"]) for r in self.g["relaciones"]
                    if de in self.indice.antecesores(r["de"]) and a in self.indice.antecesores(r["a"])]

        self.assertNotEqual(entre("back/trabajador", "back/shared"), [])
        self.assertEqual(entre("back/shared", "back/trabajador"), [])

    def test_vistas(self):
        self.assertEqual([(v["grupo"], len(v["pasos"])) for v in self.a_mano],
                         [("arquitectura", 9), ("arquitectura", 4), ("arquitectura", 5), ("recorrido", 9), ("recorrido", 9)])
        self.assertEqual(len(self.g["vistas"]), 13)
        self.assertEqual([(v["id"], n) for v in self.a_mano for n, p in enumerate(v["pasos"], 1) if "codigo" not in p], [])
        self.assertEqual([v["id"] for v in self.g["vistas"] if "comparar" in v], ["listado-por-paginas"])

    def test_vistas_json_son_las_escritas_a_mano(self):
        self.assertEqual(ejemplo("vistas.json"), {"vistas": self.a_mano, "avisos": self.g["avisos"]})

    def test_las_otras_ocho_son_las_de_las_pantallas(self):
        de_pantalla = [v for v in self.g["vistas"] if v["grupo"] == "pantalla"]
        self.assertEqual(len(de_pantalla), 8)
        self.assertEqual(vistas_de_pantallas(self.g["nodos"], self.g["relaciones"], self.g["pantallas"]), de_pantalla)

    def test_pantallas_y_sus_capturas(self):
        self.assertEqual(ejemplo("pantallas.json"), {"pantallas": self.g["pantallas"]})
        self.assertEqual(len(self.g["pantallas"]), 8)
        for p in self.g["pantallas"]:
            with self.subTest(p["id"]):
                self.assertEqual(p["imagen"], "capturas/{}.png".format(p["id"]))
                png = (EJEMPLO / p["imagen"]).read_bytes()
                self.assertEqual(png[:8], b"\x89PNG\r\n\x1a\n")
                self.assertEqual(struct.unpack(">II", png[16:24]), (p["ancho"], p["alto"]))


if __name__ == "__main__":
    unittest.main()
