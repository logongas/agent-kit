from __future__ import annotations

import copy
import unittest

from escaner.grafo import Indice, comprobar_grafo
from escaner.tests.datos import minimo

LISTADO = "front/cliente/cliente-listado"
TABLA = "front/cliente/cliente-tabla"
PEDIDO = "front/pedido/pedido-listado"
API = "front/api/cliente"
CLIENTE = "back/cliente/Cliente"
ANTIGUO = "back/cliente/ClienteAntiguo"
CONTROLLER = "back/cliente/ClienteController"
SERVICE = "back/cliente/ClienteService"
IMPL = "back/cliente/ClienteServiceImpl"
SQL = "back/cliente/cliente-sql"


class Base(unittest.TestCase):
    def setUp(self):
        self.g = minimo()

    def nodo(self, i):
        return next(n for n in self.g["nodos"] if n["id"] == i)

    def relacion(self, de, a):
        return next(r for r in self.g["relaciones"] if (r["de"], r["a"]) == (de, a))

    def da(self, *esperados):
        """Los errores son esos y ninguno más: romper una cosa no arrastra otras."""
        self.assertEqual(sorted(comprobar_grafo(self.g)), sorted(esperados))


class General(Base):
    def test_el_minimo_cumple(self):
        self.da()

    def test_si_falla_la_forma_solo_salen_esos(self):
        self.g["formato"] = 2
        self.nodo(TABLA)["tipo"] = "raro"
        self.da("formato: tiene que ser 1 y es 2")

    def test_salen_todos_los_errores_de_todas_las_partes(self):
        self.g["tipos"].append({"id": "sql", "nombre": "Otro"})
        self.nodo(TABLA)["tipo"] = "raro"
        self.g["ficheros"]["suelto.ts"] = {"lenguaje": "angular-ts", "antes": None, "ahora": ""}
        del self.relacion(API, CONTROLLER)["detalle"]
        self.g["pantallas"][0]["raiz"] = ["front"]
        self.g["fuera"].insert(0, {"ruta": "Z.md", "motivo": "x"})
        self.da(
            "tipos: «sql» está 2 veces",
            "nodo «{}»: el tipo «raro» no está en «tipos»".format(TABLA),
            "fichero «suelto.ts»: no es de ninguna pieza",
            "relación {} -> {} (http): «detalle» va en las «http» y «datos», y solo en ellas".format(API, CONTROLLER),
            "pantalla «clientes»: «front», de «raiz», no es una pieza",
            "fuera: no está por orden de ruta",
        )

    def test_no_mira_las_vistas_ni_los_avisos(self):
        self.g["vistas"][0]["visibles"] = ["no-existe"]
        self.g["avisos"][0]["nodos"] = ["no-existe"]
        self.da()


class Estados(Base):
    MENSAJE = "estados: tienen que estar los cinco, una vez cada uno: nuevo, cambiado, receta, igual, borrado"

    def test_falta_uno(self):
        self.g["estados"].pop()
        self.da(self.MENSAJE)

    def test_uno_repetido(self):
        self.g["estados"].append(dict(self.g["estados"][0]))
        self.da(self.MENSAJE)

    def test_el_orden_es_libre(self):
        self.g["estados"].reverse()
        self.da()


class Nodos(Base):
    def mal(self, i, *textos):
        self.da(*("nodo «{}»: {}".format(i, t) for t in textos))

    def test_id_repetido(self):
        self.g["nodos"].append(dict(self.nodo("front/api")))
        self.da("nodos: «front/api» está 2 veces")

    def test_padre_que_no_existe(self):
        self.nodo(TABLA)["padre"] = "nada"
        self.mal(TABLA, "su padre «nada» no existe o no es una carpeta")

    def test_padre_que_es_una_pieza(self):
        self.nodo(TABLA)["padre"] = LISTADO
        self.mal(TABLA, "su padre «{}» no existe o no es una carpeta".format(LISTADO))

    def test_una_carpeta_sin_su_padre_no_arrastra_a_lo_de_dentro(self):
        self.nodo("front/cliente")["padre"] = "nada"
        self.mal("front/cliente", "su padre «nada» no existe o no es una carpeta")

    def test_ciclo(self):
        self.nodo("back")["padre"] = "back/cliente"
        self.da(*("nodo «{}»: sus padres dan vueltas: no llega a ninguna raíz".format(i) for i in ("back", "back/cliente")))

    def test_tipo_que_no_esta(self):
        self.nodo(TABLA)["tipo"] = "raro"
        self.mal(TABLA, "el tipo «raro» no está en «tipos»")

    def test_en_que_no_cuadra_con_el_estado(self):
        for estado, toca in (("borrado", "antes"), ("nuevo", "ahora"), ("cambiado", "ambas")):
            with self.subTest(estado):
                self.g = minimo()
                n = self.nodo(SQL)
                n["estado"], n["en"] = estado, "antes" if toca == "ahora" else "ahora"
                self.assertIn("nodo «{}»: con estado «{}», «en» tiene que ser «{}» y es «{}»".format(SQL, estado, toca, n["en"]), comprobar_grafo(self.g))

    def test_igual_con_lineas(self):
        self.nodo(CLIENTE)["lineas"]["mas"] = 1
        self.mal(CLIENTE, "está igual, pero tiene líneas cambiadas")

    def test_ruta_antes_de_otro(self):
        self.nodo(IMPL)["rutaAntes"]["otro.java"] = "viejo.java"
        self.mal(IMPL, "«rutaAntes» nombra un fichero que no es suyo")

    def test_receta_sin_hermana(self):
        del self.nodo(PEDIDO)["receta"]
        self.mal(PEDIDO, "es receta y no dice de quién")

    def test_receta_de_algo_que_no_es_otra_pieza(self):
        for de in ("nada", "front/cliente", PEDIDO):
            with self.subTest(de):
                self.nodo(PEDIDO)["receta"]["de"] = de
                self.mal(PEDIDO, "la receta «{}» no es otra pieza".format(de))

    def test_receta_en_una_pieza_que_no_es_nueva(self):
        self.nodo(SQL)["receta"] = {"de": CLIENTE, "parecido": 0.5}
        self.mal(SQL, "solo una pieza nueva puede llevar «receta»")

    def test_receta_en_una_nueva_vale(self):
        self.nodo(TABLA)["receta"] = {"de": LISTADO, "parecido": 0.5}
        self.da()

    def test_grupo_de_nombres_vacio(self):
        self.nodo(PEDIDO)["receta"]["nombres"][1] = {"mio": [], "suyo": []}
        self.mal(PEDIDO, "un grupo de «nombres» está vacío en los dos lados")

    def test_grupo_de_nombres_vacio_en_un_solo_lado_vale(self):
        self.nodo(PEDIDO)["receta"]["nombres"][1]["mio"] = []
        self.da()

    def test_varios_errores_del_mismo_nodo(self):
        n = self.nodo(PEDIDO)
        n["padre"], n["tipo"], n["receta"]["de"], n["receta"]["nombres"] = "back", "raro", "nada", [{"mio": [], "suyo": []}]
        self.da(
            "nodo «{}»: el tipo «raro» no está en «tipos»".format(PEDIDO),
            "nodo «{}»: la receta «nada» no es otra pieza".format(PEDIDO),
            "nodo «{}»: un grupo de «nombres» está vacío en los dos lados".format(PEDIDO),
            "carpeta «front/pedido»: está vacía",
        )

    def test_en_de_una_carpeta_que_no_cuadra_con_lo_que_lleva_dentro(self):
        self.nodo("front/pedido")["en"] = "ambas"
        self.da("carpeta «front/pedido»: «en» tiene que ser «ahora», por lo que lleva dentro")

    def test_una_carpeta_es_de_ambas_con_una_pieza_de_cada_version(self):
        self.nodo(ANTIGUO)["padre"] = "front/pedido"
        self.nodo("front/pedido")["en"] = "ambas"
        self.da()

    def test_carpeta_vacia(self):
        self.g["nodos"].append({"id": "front/vacia", "padre": "front", "nombre": "vacia", "clase": "carpeta", "en": "ahora"})
        self.da("carpeta «front/vacia»: está vacía")


class Ficheros(Base):
    def test_falta_un_fichero(self):
        del self.g["ficheros"]["servidor/cliente/cliente.sql"]
        self.da("nodo «{}»: «servidor/cliente/cliente.sql» no está en «ficheros»".format(SQL))

    def test_falta_un_test(self):
        del self.g["ficheros"]["web/cliente/cliente-listado.spec.ts"]
        self.da("nodo «{}»: «web/cliente/cliente-listado.spec.ts» no está en «ficheros»".format(LISTADO))

    def test_texto_en_la_version_en_la_que_no_existe(self):
        for i, ruta, otra in ((TABLA, "web/cliente/cliente-tabla.ts", "antes"), (ANTIGUO, "servidor/cliente/ClienteAntiguo.java", "ahora")):
            with self.subTest(i):
                self.g = minimo()
                self.g["ficheros"][ruta][otra] = "x\n"
                self.da("nodo «{}»: solo es de «{}», pero «{}» tiene texto en la otra versión".format(i, self.nodo(i)["en"], ruta))

    def test_en_dos_piezas(self):
        self.nodo(CLIENTE)["ficheros"].append("servidor/cliente/cliente.sql")
        self.da("fichero «servidor/cliente/cliente.sql»: está en varias piezas: {}, {}".format(CLIENTE, SQL))

    def test_en_ninguna(self):
        self.nodo(LISTADO)["tests"] = []
        self.da("fichero «web/cliente/cliente-listado.spec.ts»: no es de ninguna pieza")

    def test_sin_texto_en_ninguna_version(self):
        self.g["ficheros"]["web/cliente/cliente-tabla.ts"]["ahora"] = None
        self.da("fichero «web/cliente/cliente-tabla.ts»: no tiene texto en ninguna versión")

    def test_un_fichero_vacio_si_tiene_texto(self):
        self.g["ficheros"]["web/cliente/cliente-tabla.ts"]["ahora"] = ""
        self.da()


class Relaciones(Base):
    def test_con_una_carpeta_o_con_algo_que_no_existe(self):
        self.relacion(PEDIDO, API).update(de="front/pedido", a="nada")
        que = "relación front/pedido -> nada (usa): «{}» no existe o no es una pieza"
        self.da(que.format("front/pedido"), que.format("nada"))

    def test_repetida(self):
        self.g["relaciones"].append(dict(self.relacion(PEDIDO, API), flujo="no"))
        self.da("relaciones: «{} -> {} (usa, ahora)» está 2 veces".format(PEDIDO, API))

    def test_con_otra_clase_o_con_otro_en_no_es_repetida(self):
        r = self.relacion(CONTROLLER, SERVICE)
        self.g["relaciones"] += [dict(r, clase="abre"), dict(r, en="antes")]
        self.da()

    def test_consigo_misma(self):
        self.relacion(PEDIDO, API)["a"] = PEDIDO
        self.da("relación {0} -> {0} (usa): es consigo misma".format(PEDIDO))

    def test_en_una_version_en_la_que_falta_una_punta(self):
        self.relacion(CONTROLLER, ANTIGUO)["en"] = "ahora"
        self.da("relación {} -> {} (usa): es de «ahora», pero «{}» solo de «antes»".format(CONTROLLER, ANTIGUO, ANTIGUO))

    def test_de_ambas_con_una_punta_de_una_sola(self):
        self.relacion(PEDIDO, API)["en"] = "ambas"
        self.da("relación {} -> {} (usa): es de «ambas», pero «{}» solo de «ahora»".format(PEDIDO, API, PEDIDO))

    def test_detalle_que_falta(self):
        for de, a, clase in ((API, CONTROLLER, "http"), (IMPL, SQL, "datos")):
            with self.subTest(clase):
                self.g = minimo()
                del self.relacion(de, a)["detalle"]
                self.da("relación {} -> {} ({}): «detalle» va en las «http» y «datos», y solo en ellas".format(de, a, clase))

    def test_detalle_que_sobra(self):
        self.relacion(PEDIDO, API)["detalle"] = ["x"]
        self.da("relación {} -> {} (usa): «detalle» va en las «http» y «datos», y solo en ellas".format(PEDIDO, API))

    def test_una_clase_desconocida_vale(self):
        self.relacion(PEDIDO, API)["clase"] = "hereda"
        self.da()


class Pantallas(Base):
    def setUp(self):
        super().setUp()
        self.p = self.g["pantallas"][0]

    def test_id_repetido(self):
        self.g["pantallas"].append(copy.deepcopy(self.p))
        self.da("pantallas: «clientes» está 2 veces")

    def test_raiz_que_no_es_una_pieza(self):
        self.p["raiz"].insert(0, "front/cliente")
        self.da("pantalla «clientes»: «front/cliente», de «raiz», no es una pieza")

    def test_zona_repetida(self):
        self.p["zonas"][1]["id"] = "tabla"
        self.da("pantalla «clientes», zonas: «tabla» está 2 veces")

    def test_zona_que_no_es_de_una_pieza(self):
        self.p["zonas"][0]["nodo"] = "front/cliente"
        self.da("pantalla «clientes», zona «tabla»: «front/cliente» no es una pieza")

    def test_zona_de_fuera_sin_rotulo(self):
        self.p["zonas"][0]["fuera"] = True
        self.da("pantalla «clientes», zona «tabla»: no se ve en la captura y no lo dice ningún «rotulo»")
        self.p["zonas"][0]["rotulo"] = "tabla, más abajo"
        self.da()

    def test_zonas_de_menor_a_mayor(self):
        self.p["zonas"].reverse()
        self.da("pantalla «clientes»: las zonas van de mayor a menor, o las grandes taparían a las pequeñas")


class Fuera(Base):
    def rutas(self, *rutas):
        self.g["fuera"] = [{"ruta": r, "motivo": "x"} for r in rutas]

    def test_desordenado(self):
        self.rutas("b.md", "a.md")
        self.da("fuera: no está por orden de ruta")

    def test_repetido(self):
        self.rutas("a.md", "a.md")
        self.da("fuera: «a.md» está 2 veces")

    def test_algo_que_si_esta_en_el_mapa(self):
        for ruta in ("web/api/cliente-api.ts", "web/cliente/cliente-listado.spec.ts"):
            with self.subTest(ruta):
                self.rutas(ruta)
                self.da("fuera: «{}» sí está en el mapa".format(ruta))


class ElIndice(Base):
    def test_consultas(self):
        i = Indice(self.g)
        self.assertTrue(i.es_pieza(TABLA) and i.es_carpeta("front") and i.existe_ahora("front"))
        self.assertFalse(i.es_pieza("front") or i.es_carpeta(TABLA) or i.existe_ahora(ANTIGUO))
        self.assertFalse(i.es_pieza("nada") or i.es_carpeta("nada") or i.existe_ahora("nada"))
        self.assertEqual(i.duena("web/cliente/cliente-listado.html"), LISTADO)
        self.assertEqual(i.duena("web/cliente/cliente-listado.spec.ts"), LISTADO)
        self.assertIsNone(i.duena("LEEME.md"))
        self.assertEqual(i.antecesores(TABLA), ["front", "front/cliente"])
        self.assertEqual(i.antecesores("front"), [])

    def test_no_cambia_el_grafo(self):
        i = Indice(self.g)
        for n in self.g["nodos"]:
            i.antecesores(n["id"])
            i.saltos_desde(n["id"])
        comprobar_grafo(self.g)
        self.assertEqual(self.g, minimo())

    def test_antecesores_no_se_cuelga_con_un_ciclo(self):
        self.nodo("back")["padre"] = "back/cliente"
        self.nodo("front")["padre"] = "front"
        i = Indice(self.g)
        self.assertEqual(i.antecesores(SQL), ["back", "back/cliente"])
        self.assertEqual(i.antecesores("front"), ["front"])


class Saltos(Base):
    def vale(self, x, y):
        return Indice(self.g).salto_valido(x, y)

    def test_directo(self):
        self.assertTrue(self.vale(LISTADO, API))
        self.assertFalse(self.vale(API, LISTADO))

    def test_de_una_interfaz_a_quien_la_implementa(self):
        self.assertTrue(self.vale(SERVICE, IMPL))
        self.assertFalse(self.vale(IMPL, SERVICE))

    def test_saltandose_la_interfaz(self):
        self.assertTrue(self.vale(CONTROLLER, IMPL))
        self.assertFalse(self.vale(IMPL, CONTROLLER))

    def test_no_se_salta_otra_pieza_que_no_sea_una_interfaz(self):
        self.assertFalse(self.vale(LISTADO, CONTROLLER))

    def test_con_flujo_no(self):
        self.assertFalse(self.vale(SERVICE, CLIENTE))

    def test_con_en_antes(self):
        self.assertFalse(self.vale(CONTROLLER, ANTIGUO))

    def test_una_interfaz_implementada_solo_antes(self):
        self.relacion(IMPL, SERVICE)["en"] = "antes"
        self.assertFalse(self.vale(SERVICE, IMPL) or self.vale(CONTROLLER, IMPL))

    def test_saltos_desde(self):
        i = Indice(self.g)
        self.assertEqual(i.saltos_desde(CONTROLLER), [SERVICE, IMPL])
        self.assertEqual(i.saltos_desde("nada"), [])


if __name__ == "__main__":
    unittest.main()
