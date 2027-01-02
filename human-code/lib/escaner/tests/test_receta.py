from __future__ import annotations

import unittest

from escaner import esquema
from escaner.receta import entidad_propia, formas, nombres, plural, sin_acentos, usadas


def pieza(id_pieza, *textos):
    return {"id": id_pieza, "textos": list(textos)}


class Formas(unittest.TestCase):
    def test_las_diez_escrituras_de_un_nombre_de_dos_palabras(self):
        r = formas("pedido-urgente")
        self.assertEqual(len(r), 10)
        self.assertEqual(set(r), {"pedido-urgente", "pedido_urgente", "PEDIDO_URGENTE", "pedidoUrgente", "PedidoUrgente",
                                  "pedidourgente", "pedido urgente", "Pedido urgente", "Pedido Urgente", "PEDIDO URGENTE"})

    def test_de_la_mas_larga_a_la_mas_corta(self):
        largos = [len(f) for f in formas("pedido-urgente")]
        self.assertEqual(largos, sorted(largos, reverse=True))

    def test_las_de_una_palabra_no_se_repiten(self):
        self.assertEqual(sorted(formas("cliente")), ["CLIENTE", "Cliente", "cliente"])


class Plural(unittest.TestCase):
    def test_tras_vocal(self):
        self.assertEqual(plural("cliente"), "clientes")

    def test_tras_consonante(self):
        self.assertEqual(plural("proveedor"), "proveedores")

    def test_en_cada_palabra(self):
        self.assertEqual(plural("proveedor-externo"), "proveedores-externos")

    def test_irregular(self):
        self.assertEqual(plural("lapiz", {"lapiz": "lapices"}), "lapices")
        self.assertEqual(plural("cliente", {"lapiz": "lapices"}), "clientes")


class SinAcentos(unittest.TestCase):
    def test_no_mueve_las_posiciones_y_deja_la_enye(self):
        self.assertEqual(sin_acentos("Número, AÑO, señal, pingüino"), "Numero, AÑO, señal, pinguino")


class Usadas(unittest.TestCase):
    def test_solo_las_que_aparecen_con_el_plural_aparte(self):
        self.assertEqual(usadas("cliente", ["new Cliente(cliente)", "GET /clientes"]), (["Cliente", "cliente"], ["clientes"]))

    def test_una_mayuscula_detras_no_es_el_plural(self):
        self.assertEqual(usadas("cliente", ["ClienteService"]), (["Cliente"], []))

    def test_gana_la_mas_larga(self):
        self.assertEqual(usadas("cliente", ["listarClientes()"]), ([], ["Clientes"]))
        self.assertEqual(usadas("proveedor", ["Proveedores"]), ([], ["Proveedores"]))

    def test_salen_con_sus_acentos(self):
        self.assertEqual(usadas("categoria-fiscal", ["Categoría fiscal, categoriaFiscal y CATEGORÍAS FISCALES"]),
                         (["Categoría fiscal", "categoriaFiscal"], ["CATEGORÍAS FISCALES"]))

    def test_el_mismo_nombre_con_y_sin_acento_son_dos(self):
        self.assertEqual(usadas("articulo", ["articulo", "artículo"]), (["articulo", "artículo"], []))

    def test_plural_irregular(self):
        self.assertEqual(usadas("lapiz", ["Lápiz", "lápices"], {"lapiz": "lapices"}), (["Lápiz"], ["lápices"]))

    def test_si_el_plural_es_igual_va_con_el_singular(self):
        self.assertEqual(usadas("crisis", ["Crisis"], {"crisis": "crisis"}), (["Crisis"], []))


class EntidadPropia(unittest.TestCase):
    ENTIDADES = ["cliente", "pedido", "pedido-urgente"]

    def test_la_del_ultimo_tramo_manda_sobre_la_de_sus_carpetas(self):
        self.assertEqual(entidad_propia("front/cliente/pedido-selector", self.ENTIDADES), "pedido")

    def test_sin_ella_la_de_la_carpeta_mas_cercana(self):
        self.assertEqual(entidad_propia("front/cliente/pedido/tabla/fila", self.ENTIDADES), "pedido")

    def test_la_mas_larga_de_un_tramo(self):
        self.assertEqual(entidad_propia("back/PedidoUrgenteService", self.ENTIDADES), "pedido-urgente")

    def test_en_plural(self):
        self.assertEqual(entidad_propia("front/lapices", ["lapiz"], {"lapiz": "lapices"}), "lapiz")

    def test_ninguna(self):
        self.assertIsNone(entidad_propia("front/ui/boton", self.ENTIDADES))


class Nombres(unittest.TestCase):
    ENTIDADES = ["cliente", "pedido", "factura"]

    def nombres(self, mia, suya, **mas):
        r = nombres(mia, suya, self.ENTIDADES, **mas)
        if r:
            self.assertEqual(esquema.errores(r, {"type": "array", "minItems": 1, "maxItems": 2, "items": esquema.definicion("nombres")}), [])
        return r

    def test_el_singular_y_el_plural_en_grupos_aparte(self):
        r = self.nombres(pieza("front/pedido/pedido-tabla", "web/pedido/pedido-tabla.ts", "class PedidoTabla { pedidos }"),
                         pieza("front/cliente/cliente-tabla", "web/cliente/cliente-tabla.ts", "class ClienteTabla { clientes; Clientes }"))
        self.assertEqual(r, [{"mio": ["Pedido", "pedido"], "suyo": ["Cliente", "cliente"]},
                             {"mio": ["pedidos"], "suyo": ["Clientes", "clientes"]}])

    def test_solo_el_nombre_propio(self):
        r = self.nombres(pieza("back/PedidoEntity", "class PedidoEntity { Cliente cliente; }"),
                         pieza("back/FacturaEntity", "class FacturaEntity { Pedido pedido; }"))
        self.assertEqual(r, [{"mio": ["Pedido"], "suyo": ["Factura"]}])

    def test_un_grupo_de_un_solo_lado_lleva_la_otra_lista_vacia(self):
        mia, suya = pieza("back/Pedido", "Pedido"), pieza("back/Cliente", "Cliente", "clientes")
        self.assertEqual(self.nombres(mia, suya), [{"mio": ["Pedido"], "suyo": ["Cliente"]}, {"mio": [], "suyo": ["clientes"]}])
        self.assertEqual(self.nombres(suya, mia), [{"mio": ["Cliente"], "suyo": ["Pedido"]}, {"mio": ["clientes"], "suyo": []}])

    def test_el_grupo_vacio_en_los_dos_no_sale(self):
        self.assertEqual(self.nombres(pieza("back/Pedido", "pedidos"), pieza("back/Cliente", "clientes")),
                         [{"mio": ["pedidos"], "suyo": ["clientes"]}])

    def test_sin_entidad_no_hay_nombres(self):
        self.assertEqual(self.nombres(pieza("ui/boton", "pedido"), pieza("ui/tabla", "cliente")), [])

    def test_plurales_irregulares(self):
        r = nombres(pieza("back/Lapiz", "Lapiz", "lapices"), pieza("back/Pedido", "Pedido", "pedidos"), ["lapiz", "pedido"], {"lapiz": "lapices"})
        self.assertEqual(r, [{"mio": ["Lapiz"], "suyo": ["Pedido"]}, {"mio": ["lapices"], "suyo": ["pedidos"]}])


if __name__ == "__main__":
    unittest.main()
