from __future__ import annotations

import itertools
import unittest

from escaner.grafo import Indice, comprobar_grafo
from escaner.pantallas import alcance, vistas_de_pantallas
from escaner.tests.datos import minimo
from escaner.validar import errores_de_vistas

LISTADO = "front/cliente/cliente-listado"
DETALLE = "front/cliente/cliente-detalle"
TABLA = "front/cliente/cliente-tabla"
PEDIDO = "front/pedido/pedido-listado"
API = "front/api/cliente"
CONTROLLER = "back/cliente/ClienteController"


def relacion(de, a, clase="usa", en="ahora"):
    return {"de": de, "a": a, "clase": clase, "flujo": "directo", "en": en}


class Alcance(unittest.TestCase):
    def test_lo_que_usa_y_lo_que_usa_eso(self):
        self.assertEqual(alcance(["a"], [relacion("a", "b"), relacion("b", "c", en="ambas"), relacion("x", "a")]), {"a", "b", "c"})

    def test_no_pasa_por_una_abre(self):
        self.assertEqual(alcance(["a"], [relacion("a", "b", "abre"), relacion("b", "c")]), {"a"})

    def test_se_para_en_la_primera_a_la_que_llega_por_http(self):
        self.assertEqual(alcance(["a"], [relacion("a", "b", "http"), relacion("b", "c")]), {"a", "b"})

    def test_sigue_si_ademas_llega_por_otro_camino(self):
        relaciones = [relacion("a", "b", "http"), relacion("a", "m"), relacion("m", "b"), relacion("b", "c")]
        for orden in itertools.permutations(relaciones):
            self.assertEqual(alcance(["a"], orden), {"a", "b", "c", "m"})

    def test_no_cuenta_lo_de_antes(self):
        self.assertEqual(alcance(["a"], [relacion("a", "b", en="antes")]), {"a"})

    def test_desde_varias_y_con_un_ciclo(self):
        self.assertEqual(alcance(["a", "x"], [relacion("a", "b"), relacion("b", "a"), relacion("x", "y")]), {"a", "b", "x", "y"})


class Vistas(unittest.TestCase):
    def setUp(self):
        self.g = minimo()
        self.pantalla = self.g["pantallas"][0]

    def vistas(self):
        return vistas_de_pantallas(self.g["nodos"], self.g["relaciones"], self.g["pantallas"])

    def test_la_del_grafo_minimo(self):
        self.assertEqual(self.vistas(), [v for v in self.g["vistas"] if v["grupo"] == "pantalla"])

    def test_entran_las_piezas_de_las_zonas(self):
        self.assertIn(DETALLE, self.vistas()[0]["visibles"])            # solo se llega por una «abre»
        self.pantalla["zonas"] = [z for z in self.pantalla["zonas"] if z["nodo"] != DETALLE]
        self.assertEqual(self.vistas()[0]["visibles"], [CONTROLLER, API, LISTADO, TABLA])

    def test_solo_se_abren_las_carpetas_del_arbol_de_raiz(self):
        v = self.vistas()[0]
        self.assertIn(CONTROLLER, v["visibles"])
        self.assertEqual(v["abiertas"], ["front", "front/api", "front/cliente"])

    def test_con_raices_en_dos_arboles_se_abren_los_dos(self):
        self.pantalla["raiz"] = [LISTADO, CONTROLLER]
        self.assertEqual(self.vistas()[0]["abiertas"], ["back", "back/cliente", "front", "front/api", "front/cliente"])

    def test_una_pieza_sin_carpeta(self):
        self.g["nodos"].append({"id": "suelta", "padre": None})
        self.pantalla.update(raiz=["suelta"], zonas=[])
        v = self.vistas()[0]
        self.assertEqual((v["visibles"], v["abiertas"]), (["suelta"], []))

    def test_una_por_pantalla_en_su_orden(self):
        self.g["pantallas"].append(dict(self.pantalla, id="altas", nombre="Altas", raiz=[PEDIDO], zonas=[]))
        self.assertEqual([(v["id"], v["nombre"], v["pantalla"]) for v in self.vistas()], [
            ("pantalla-clientes", "Clientes", {"id": "clientes", "zonas": ["tabla", "ver"]}),
            ("pantalla-altas", "Altas", {"id": "altas", "zonas": []})])
        self.assertEqual(self.vistas()[1]["abiertas"], ["front", "front/api", "front/pedido"])

    def test_cumplen_el_contrato(self):
        self.g["pantallas"].append(dict(self.pantalla, id="pedidos", raiz=[PEDIDO], zonas=[]))
        self.g["vistas"] = self.vistas()
        self.assertEqual(comprobar_grafo(self.g), [])
        self.assertEqual(errores_de_vistas(Indice(self.g), self.g["vistas"], []), [])


if __name__ == "__main__":
    unittest.main()
