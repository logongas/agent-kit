from __future__ import annotations

import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from escaner.grafo import Indice, comprobar_grafo
from escaner.tests.datos import MINIMO, minimo
from escaner.validar import errores_de_vistas

LIB = Path(__file__).resolve().parents[2]

LISTADO = "front/cliente/cliente-listado"
DETALLE = "front/cliente/cliente-detalle"
TABLA = "front/cliente/cliente-tabla"
PEDIDO = "front/pedido/pedido-listado"
API = "front/api/cliente"
CLIENTE = "back/cliente/Cliente"
ANTIGUO = "back/cliente/ClienteAntiguo"
CONTROLLER = "back/cliente/ClienteController"
SERVICE = "back/cliente/ClienteService"
IMPL = "back/cliente/ClienteServiceImpl"

VISTA = "Vista «listado-con-filtro»"
AVISO = "Aviso «El filtro llega hasta el SQL»"
LISTADO_TS = "web/cliente/cliente-listado.ts"
CONTROLLER_JAVA = "servidor/cliente/ClienteController.java"


class Base(unittest.TestCase):
    def setUp(self):
        self.g = minimo()
        self.vistas, self.avisos = self.g["vistas"], self.g["avisos"]
        self.v, self.aviso = self.vistas[0], self.avisos[0]
        self.pasos = self.v["pasos"]

    def errores(self):
        return errores_de_vistas(Indice(self.g), self.vistas, self.avisos)

    def da(self, *esperados):
        """Los errores son esos y ninguno más: romper una cosa no arrastra otras."""
        self.assertEqual(sorted(self.errores()), sorted(esperados))


class General(Base):
    def test_el_minimo_cumple(self):
        self.da()

    def test_sin_vistas_ni_avisos_vale(self):
        self.assertEqual(errores_de_vistas(Indice(self.g), [], []), [])

    def test_vale_para_unas_vistas_que_no_estan_en_el_grafo(self):
        vistas, avisos = copy.deepcopy(self.vistas), copy.deepcopy(self.avisos)
        self.g["vistas"], self.g["avisos"] = [], []
        self.assertEqual(errores_de_vistas(Indice(self.g), vistas, avisos), [])
        vistas[0]["pantalla"]["id"] = "otra"
        self.assertEqual(errores_de_vistas(Indice(self.g), vistas, avisos), [VISTA + ": la pantalla «otra» no existe"])

    def test_no_cambia_lo_que_recibe(self):
        self.pasos[1]["a"] = "raro"
        antes = copy.deepcopy(self.g)
        self.errores()
        self.assertEqual(self.g, antes)

    def test_si_falla_la_forma_solo_salen_esos(self):
        del self.pasos[1]["frase"]
        self.v["otro"] = 1
        del self.aviso["titulo"]
        self.aviso["nodos"] = []
        self.v["visibles"].append("raro")
        self.da("vistas[0].pasos[1]: falta «frase»", "vistas[0]: «otro» no es un campo de aquí",
                "avisos[0]: falta «titulo»", "avisos[0].nodos: necesita al menos 1")

    def test_la_forma_de_una_vista(self):
        self.v["id"] = "Con Mayúsculas"
        self.v["grupo"] = "otro"
        del self.v["comparar"]["nombre"]
        self.da("vistas[0].id: 'Con Mayúsculas' no cumple ^[a-z0-9-]+$",
                "vistas[0].grupo: 'otro' no vale: tiene que ser uno de arquitectura, recorrido, pantalla",
                "vistas[0].comparar: falta «nombre»")

    def test_salen_todos_los_errores_a_la_vez(self):
        self.v["abiertas"].append("raro")
        self.v["visibles"].append(ANTIGUO)
        self.pasos[1]["codigo"]["marca"] = "nada"
        self.pasos[2]["codigo"]["hasta"] = 99
        self.v["rotulos"][TABLA] = "x"
        self.v["pantalla"]["zonas"].append("z")
        self.v["comparar"]["visibles"].append("front")
        self.vistas[1]["pantalla"]["id"] = "otra"
        self.aviso["nodos"].append("raro")
        self.da(
            VISTA + ": «raro», de «abiertas», no existe o no es una carpeta",
            VISTA + ": «{}», de «visibles», ya no existe".format(ANTIGUO),
            VISTA + ", paso 2: «nada» no está dentro de ninguna de las líneas 2-3 de «web/api/cliente-api.ts»",
            VISTA + ", paso 3: «{}» no tiene las líneas 4-99".format(CONTROLLER_JAVA),
            VISTA + ": el rótulo de «{}» no se vería".format(TABLA),
            VISTA + ": la pantalla «clientes» no tiene la zona «z»",
            VISTA + ", comparar: «front», de «visibles», no existe o no es una pieza",
            "Vista «pantalla-clientes»: la pantalla «otra» no existe",
            AVISO + ": «raro» no existe",
        )


class Lista(Base):
    def test_id_repetido(self):
        self.vistas[1]["id"] = self.v["id"]
        self.da("vistas: «listado-con-filtro» está 2 veces")

    def otras(self, cuantas, grupo):
        for i in range(cuantas):
            self.vistas.append(dict(copy.deepcopy(self.v), id="otra-{}".format(i), grupo=grupo))

    def test_cuatro_de_arquitectura_valen_y_los_recorridos_no_cuentan(self):
        self.otras(3, "arquitectura")
        self.vistas += [dict(copy.deepcopy(self.v), id="recorrido-{}".format(i), grupo="recorrido") for i in range(5)]
        self.da()

    def test_la_quinta_de_arquitectura(self):
        self.otras(4, "arquitectura")
        self.da("vistas: hay 5 de arquitectura y como máximo son 4")


class AbiertasYVisibles(Base):
    def test_abierta_que_no_existe(self):
        self.v["abiertas"].append("front/raro")
        self.da(VISTA + ": «front/raro», de «abiertas», no existe o no es una carpeta")

    def test_abierta_que_es_una_pieza(self):
        self.v["abiertas"].append(LISTADO)
        self.da(VISTA + ": «{}», de «abiertas», no existe o no es una carpeta".format(LISTADO))

    def test_abierta_dentro_de_una_cerrada(self):
        self.v["abiertas"].remove("front")
        self.v["grupo"] = "recorrido"
        self.da(VISTA + ": «front/api» está abierta dentro de «front», que no lo está",
                VISTA + ": «front/cliente» está abierta dentro de «front», que no lo está")

    def test_visible_que_no_existe(self):
        self.v["visibles"].append("raro")
        self.da(VISTA + ": «raro», de «visibles», no existe o no es una pieza")

    def test_visible_que_es_una_carpeta(self):
        self.v["visibles"].append("front/pedido")
        self.da(VISTA + ": «front/pedido», de «visibles», no existe o no es una pieza")

    def test_visible_que_solo_es_de_antes(self):
        self.v["visibles"].append(ANTIGUO)
        self.da(VISTA + ": «{}», de «visibles», ya no existe".format(ANTIGUO))

    def test_visible_dentro_de_una_carpeta_cerrada_vale(self):
        self.v["abiertas"].remove("front/api")
        self.da()


class Pasos(Base):
    def test_solo_el_primero_puede_empezar_sin_de(self):
        self.pasos[1]["de"] = None
        self.da(VISTA + ", paso 2: solo el primero puede empezar sin «de»")

    def test_el_primero_puede_llevar_de(self):
        del self.pasos[0]
        self.da()

    def test_puntas_que_no_estan_en_visibles(self):
        self.v["visibles"].remove(CONTROLLER)
        self.da(VISTA + ", paso 3: «{}» no está en «visibles»".format(CONTROLLER),
                VISTA + ", paso 4: «{}» no está en «visibles»".format(CONTROLLER))

    def test_la_punta_del_primero_tambien_se_mira(self):
        self.v["visibles"].append(TABLA)
        self.pasos[:] = [{"de": None, "a": PEDIDO, "frase": "x"}]
        self.da(VISTA + ", paso 1: «{}» no está en «visibles»".format(PEDIDO))

    def test_salto_que_no_hay_en_ningun_sentido(self):
        self.pasos[2]["de"] = LISTADO
        self.da(VISTA + ", paso 3: no hay ningún salto de cliente-listado a ClienteController.")

    def test_salto_que_solo_existe_al_reves_propone_vuelta(self):
        del self.pasos[4]["vuelta"]
        self.da(VISTA + ", paso 5: no hay ningún salto de cliente-detalle a cliente-listado."
                "\n  Al revés sí lo hay: si es la respuesta, ponle \"vuelta\": true.")

    def test_vuelta_false_es_como_no_ponerla(self):
        self.pasos[4]["vuelta"] = False
        self.assertIn("ponle \"vuelta\": true", self.errores()[0])

    def test_vuelta_que_sobra(self):
        self.pasos[1]["vuelta"] = True
        self.da(VISTA + ", paso 2: no hay ningún salto de cliente a cliente-listado."
                "\n  Al revés sí lo hay: quítale «vuelta».")

    def test_vuelta_sin_salto_en_ningun_sentido(self):
        self.pasos[4].update(de=CONTROLLER)
        self.da(VISTA + ", paso 5: no hay ningún salto de cliente-listado a ClienteController.")

    def test_vuelta_pasando_por_la_interfaz_vale(self):
        self.pasos.append({"de": IMPL, "a": CONTROLLER, "frase": "Responde", "vuelta": True})
        self.da()

    def test_las_dos_puntas_en_la_misma_carpeta_cerrada(self):
        self.v["abiertas"].remove("back/cliente")
        self.da(VISTA + ", paso 4: no se vería, las dos puntas están dentro de «back/cliente», que está cerrada")

    def test_la_cerrada_que_se_dice_es_la_de_mas_afuera(self):
        self.v["abiertas"] = [c for c in self.v["abiertas"] if not c.startswith("back")]
        self.da(VISTA + ", paso 4: no se vería, las dos puntas están dentro de «back», que está cerrada")

    def test_en_un_recorrido_si_pueden_estar_en_la_misma_cerrada(self):
        self.v["abiertas"].remove("back/cliente")
        self.v["grupo"] = "recorrido"
        self.da()

    def test_que_no_se_veria_sale_aunque_haya_otra_cosa_mal_en_visibles(self):
        self.v["abiertas"].remove("back/cliente")
        self.v["visibles"].remove(IMPL)
        self.v["visibles"].append("raro")
        self.da(VISTA + ": «raro», de «visibles», no existe o no es una pieza",
                VISTA + ", paso 4: «{}» no está en «visibles»".format(IMPL),
                VISTA + ", paso 4: no se vería, las dos puntas están dentro de «back/cliente», que está cerrada")

    def test_puntas_que_no_existen_no_rompen_el_comprobador(self):
        self.pasos[:] = [{"de": "raro", "a": "front", "frase": "x"}]
        self.da(VISTA + ", paso 1: «raro» no está en «visibles»", VISTA + ", paso 1: «front» no está en «visibles»",
                VISTA + ", paso 1: no hay ningún salto de raro a front.")


class Flechas(Base):
    def test_punta_que_no_esta_en_visibles(self):
        self.v["flechas"] = [{"de": LISTADO, "a": TABLA}]
        self.da(VISTA + ", flecha de cliente-listado a cliente-tabla: «{}» no está en «visibles»".format(TABLA))

    def test_salto_que_no_hay(self):
        self.v["flechas"] = [{"de": DETALLE, "a": LISTADO}]
        self.da(VISTA + ", flecha de cliente-detalle a cliente-listado: no hay ningún salto entre ellas")

    def test_la_que_salta_la_interfaz_vale(self):
        self.v["flechas"] = [{"de": CONTROLLER, "a": IMPL}]
        self.da()

    def test_la_que_solo_usa_el_tipo_no_vale(self):
        self.v["visibles"] += [SERVICE, CLIENTE]
        self.v["flechas"] = [{"de": SERVICE, "a": CLIENTE}]
        self.da(VISTA + ", flecha de ClienteService a Cliente: no hay ningún salto entre ellas")


class Comparar(Base):
    def setUp(self):
        super().setUp()
        self.comparar = self.v["comparar"]

    def test_flecha_que_no_existe(self):
        self.comparar["flechas"] = [{"de": PEDIDO, "a": LISTADO}]
        self.da(VISTA + ", comparar, flecha de pedido-listado a cliente-listado: no hay ningún salto entre ellas")

    def test_punta_que_no_esta_en_ninguno_de_los_dos_visibles(self):
        self.comparar["flechas"] = [{"de": LISTADO, "a": TABLA}]
        self.da(VISTA + ", comparar, flecha de cliente-listado a cliente-tabla: «{}» no está en «visibles»".format(TABLA))

    def test_visible_que_no_existe_o_solo_es_de_antes(self):
        self.comparar["visibles"] += ["raro", ANTIGUO]
        self.da(VISTA + ", comparar: «raro», de «visibles», no existe o no es una pieza",
                VISTA + ", comparar: «{}», de «visibles», ya no existe".format(ANTIGUO))

    def test_lo_que_solo_esta_en_comparar_no_vale_para_los_pasos(self):
        self.pasos.append({"de": PEDIDO, "a": API, "frase": "x"})
        self.da(VISTA + ", paso 6: «{}» no está en «visibles»".format(PEDIDO))


class RotulosYPantalla(Base):
    def test_rotulo_de_algo_que_no_se_ve(self):
        self.v["rotulos"] = {TABLA: "x", "raro": "x"}
        self.da(VISTA + ": el rótulo de «{}» no se vería".format(TABLA), VISTA + ": el rótulo de «raro» no se vería")

    def test_rotulo_de_una_carpeta_sin_nada_visible(self):
        del self.v["comparar"]
        self.v["rotulos"] = {"front/pedido": "x"}
        self.da(VISTA + ": el rótulo de «front/pedido» no se vería")

    def test_rotulos_que_valen(self):
        self.v["rotulos"] = {"back": "una carpeta", "front/pedido": "la de algo de comparar", PEDIDO: "algo de comparar"}
        self.da()

    def test_pantalla_que_no_existe(self):
        self.v["pantalla"] = {"id": "otra", "zonas": ["ver"]}
        self.da(VISTA + ": la pantalla «otra» no existe")

    def test_zona_que_no_existe(self):
        self.v["pantalla"]["zonas"] = ["ver", "otra"]
        self.da(VISTA + ": la pantalla «clientes» no tiene la zona «otra»")


class Codigo(Base):
    def setUp(self):
        super().setUp()
        self.codigo = self.pasos[0]["codigo"]                           # cliente-listado.ts, que tiene 10 líneas

    def lineas(self, desde, hasta):
        self.codigo.update(desde=desde, hasta=hasta)
        self.codigo.pop("marca", None)

    def test_fichero_que_no_esta(self):
        self.codigo["fichero"] = "web/raro.ts"
        self.da(VISTA + ", paso 1: el fichero «web/raro.ts» no está en el grafo o ya no existe")

    def test_fichero_que_ya_no_existe(self):
        self.codigo["fichero"] = "servidor/cliente/ClienteAntiguo.java"
        self.da(VISTA + ", paso 1: el fichero «servidor/cliente/ClienteAntiguo.java» no está en el grafo o ya no existe")

    def test_de_una_pieza_que_no_es_ninguna_de_las_puntas(self):
        self.pasos[1]["codigo"] = {"fichero": CONTROLLER_JAVA, "desde": 1, "hasta": 1}
        self.da(VISTA + ", paso 2: «{}» no es de ninguna de sus dos puntas".format(CONTROLLER_JAVA))

    def test_puede_ser_de_cualquiera_de_las_dos_puntas(self):
        self.pasos[1]["codigo"] = {"fichero": LISTADO_TS, "desde": 5, "hasta": 5, "marca": "this.api.listar"}
        self.da()

    def test_la_ultima_linea_vale(self):
        self.lineas(10, 10)
        self.da()

    def test_la_siguiente_a_la_ultima_no_existe_aunque_acabe_en_salto(self):
        self.assertTrue(self.g["ficheros"][LISTADO_TS]["ahora"].endswith("\n"))
        for desde, hasta in ((11, 11), (10, 11)):
            self.lineas(desde, hasta)
            self.da(VISTA + ", paso 1: «{}» no tiene las líneas {}-{}".format(LISTADO_TS, desde, hasta))

    def test_la_ultima_linea_de_un_texto_sin_salto_final_vale(self):
        f = self.g["ficheros"][LISTADO_TS]
        f["ahora"] = f["ahora"][:-1]
        self.lineas(10, 10)
        self.da()

    def test_un_texto_vacio_no_tiene_lineas(self):
        self.g["ficheros"][LISTADO_TS]["ahora"] = ""
        self.pasos.pop()
        self.lineas(1, 1)
        self.da(VISTA + ", paso 1: «{}» no tiene las líneas 1-1".format(LISTADO_TS))

    def test_lineas_al_reves(self):
        self.lineas(5, 4)
        self.da(VISTA + ", paso 1: «{}» no tiene las líneas 5-4".format(LISTADO_TS))

    def test_marca_que_no_esta_en_sus_lineas(self):
        self.codigo["marca"] = "this.dialogo"                           # está en la 8
        self.da(VISTA + ", paso 1: «this.dialogo» no está dentro de ninguna de las líneas 5-5 de «{}»".format(LISTADO_TS))

    def test_marca_repartida_entre_dos_lineas(self):
        marca = "abrir(id: number) {\n    this.dialogo"
        self.assertIn(marca, self.g["ficheros"][LISTADO_TS]["ahora"])
        self.codigo.update(desde=7, hasta=8, marca=marca)
        self.da(VISTA + ", paso 1: «{}» no está dentro de ninguna de las líneas 7-8 de «{}»".format(marca, LISTADO_TS))

    def test_marca_en_cualquiera_de_las_lineas(self):
        self.codigo.update(desde=7, hasta=8, marca="this.dialogo")
        self.da()


class Avisos(Base):
    def test_nodo_que_no_existe(self):
        self.aviso["nodos"].append("raro")
        self.da(AVISO + ": «raro» no existe")

    def test_sin_codigo_vale(self):
        del self.aviso["codigo"]
        self.da()

    def test_su_codigo_puede_ser_de_cualquier_pieza(self):
        self.aviso["codigo"] = {"fichero": LISTADO_TS, "desde": 1, "hasta": 2}
        self.da()

    def test_su_codigo_cumple_las_mismas_reglas(self):
        self.aviso["codigo"]["marca"] = "nada"
        self.da(AVISO + ": «nada» no está dentro de ninguna de las líneas 3-3 de «servidor/cliente/ClienteServiceImpl.java»")
        self.aviso["codigo"] = {"fichero": "raro", "desde": 1, "hasta": 1}
        self.da(AVISO + ": el fichero «raro» no está en el grafo o ya no existe")


class Programa(Base):
    """python3 -B -m escaner.grafo, desde human-code/lib."""

    def lanzar(self, *argumentos):
        p = subprocess.run([sys.executable, "-B", "-X", "utf8", "-m", "escaner.grafo"] + [str(a) for a in argumentos], cwd=str(LIB),
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding="utf-8")
        return p.returncode, p.stdout, p.stderr

    def lanzar_roto(self):
        with tempfile.TemporaryDirectory() as d:
            fichero = Path(d) / "grafo.json"
            fichero.write_text(json.dumps(self.g), encoding="utf-8")
            codigo, salida, errores = self.lanzar(fichero)
            return codigo, salida.replace(str(fichero), "grafo.json"), errores

    def test_el_minimo_sale_con_0(self):
        self.assertEqual(self.lanzar(MINIMO), (0, "{}: cumple el contrato\n".format(MINIMO), ""))

    def test_con_las_vistas_rotas_dice_los_errores_y_sale_con_1(self):
        self.v["pantalla"]["id"] = "otra"
        self.aviso["nodos"].append("raro")
        self.assertEqual(self.lanzar_roto(), (1, "grafo.json: 2 errores\n",
                         "ERROR: {}: la pantalla «otra» no existe\nERROR: {}: «raro» no existe\n".format(VISTA, AVISO)))

    def test_con_el_grafo_roto_dice_sus_errores_y_sale_con_1(self):
        self.g["fuera"].append({"ruta": "A.md", "motivo": "x"})
        self.assertEqual(comprobar_grafo(self.g), ["fuera: no está por orden de ruta"])
        codigo, _, errores = self.lanzar_roto()
        self.assertEqual((codigo, errores), (1, "ERROR: fuera: no está por orden de ruta\n"))

    def test_sin_fichero_dice_como_se_usa(self):
        codigo, _, errores = self.lanzar()
        self.assertEqual(codigo, 1)
        self.assertIn("Uso:", errores)


if __name__ == "__main__":
    unittest.main()
