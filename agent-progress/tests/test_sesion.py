"""Tests de sesion.py sobre planes temporales con sus .aplicado.json."""

import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "lib"))

import sesion  # noqa: E402

A = "2026-12-01T10:00:00+01:00"
B = "2026-12-02T10:00:00+01:00"
C = "2026-12-03T10:00:00+01:00"
D = "2026-12-04T10:00:00+01:00"


def sesion_de(inicio, fin=None, **resto):
    return {"inicio": inicio, "fin": fin, **resto}


class PlanTemporalTest(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.carpeta = Path(temporal.name)
        self.plan = self.carpeta / "tareas.md"
        self.plan.write_text("# Plan\n", encoding="utf-8")

    def escribir(self, nombre, *sesiones):
        (self.carpeta / nombre).write_text(json.dumps({"sesiones": sesiones}), encoding="utf-8")

    def comprobar(self, *pares, plan=None):
        # Se comparan como fechas: la zona en la que se dan es la de la máquina
        self.assertEqual([tuple(s[c] and datetime.fromisoformat(s[c]) for c in ("inicio", "fin"))
                          for s in sesion.sesiones(plan or self.plan)],
                         [tuple(f and datetime.fromisoformat(f) for f in par) for par in pares])


class SesionesTest(PlanTemporalTest):
    def test_sin_ficheros_no_hay_ninguna(self):
        self.assertEqual(sesion.sesiones(self.plan), [])

    def test_lleva_todos_los_datos_y_se_puede_pasar_a_json(self):
        self.escribir("tareas.aplicado.json",
                      sesion_de(A, B, tipo="reparar", sitio="cloud", tests="pasan", duracion=86400))
        leidas = sesion.sesiones(self.plan)
        self.assertEqual(json.loads(json.dumps(leidas)), leidas)
        self.assertEqual(set(leidas[0]), {"tipo", "sitio", "inicio", "fin", "tests"})
        self.assertEqual([leidas[0][c] for c in ("tipo", "sitio", "tests")],
                         ["reparar", "cloud", "pasan"])
        self.comprobar((A, B))

    def test_sin_tipo_es_de_aplicar_y_sin_sitio_es_local(self):
        self.escribir("tareas.aplicado.json", sesion_de(A, B))
        leida = sesion.sesiones(self.plan)[0]
        self.assertEqual((leida["tipo"], leida["sitio"], leida["tests"]), ("aplicar", "local", None))

    def test_junta_los_dos_ficheros_de_la_mas_antigua_a_la_mas_nueva(self):
        self.escribir(".tareas.aplicado.json", sesion_de(B, None))
        self.escribir("tareas.aplicado.json", sesion_de(C, D), sesion_de(A, B))
        self.comprobar((A, B), (B, None), (C, D))

    def test_ordena_por_la_hora_real_aunque_cambie_la_zona(self):
        utc = "2026-12-01T09:30:00+00:00"  # las 10:30 de +01:00
        madrid = "2026-12-01T10:15:00+01:00"
        self.escribir("tareas.aplicado.json", sesion_de(utc), sesion_de(madrid), sesion_de(A))
        self.comprobar((A, None), (madrid, None), (utc, None))

    def test_de_las_repetidas_queda_la_que_tiene_fin(self):
        con_fin, sin_fin = sesion_de(A, B), sesion_de(A, None, tipo="aplicar")
        for temporal, definitivo in ((con_fin, sin_fin), (sin_fin, con_fin), (con_fin, con_fin)):
            self.escribir(".tareas.aplicado.json", temporal)
            self.escribir("tareas.aplicado.json", definitivo)
            self.comprobar((A, B))

    def test_es_repetida_aunque_este_en_otra_zona(self):
        self.escribir("tareas.aplicado.json", sesion_de(A, B),
                      sesion_de("2026-12-01T09:00:00+00:00", None))
        self.comprobar((A, B))

    def test_con_el_mismo_inicio_y_otro_tipo_no_es_repetida(self):
        self.escribir(".tareas.aplicado.json", sesion_de(A, None, tipo="reparar"))
        self.escribir("tareas.aplicado.json", sesion_de(A, A))
        self.assertEqual([s["tipo"] for s in sesion.sesiones(self.plan)], ["aplicar", "reparar"])

    def test_una_fase_usa_los_de_su_plan(self):
        self.escribir(".tareas.aplicado.json", sesion_de(A))
        self.comprobar((A, None), plan=self.carpeta / "tareas-001.md")

    def test_lo_que_no_se_entiende_se_salta(self):
        (self.carpeta / ".tareas.aplicado.json").write_text('{"sesiones": [', encoding="utf-8")
        self.escribir("tareas.aplicado.json", sesion_de(None), sesion_de("ayer"), sesion_de(A, "hoy"),
                      {}, None, "x", sesion_de(A, tipo=["aplicar"]), sesion_de(A, sitio=3),
                      sesion_de(A, B))
        self.comprobar((A, B))

    def test_un_resultado_de_los_tests_que_no_se_entiende_no_quita_la_sesion(self):
        self.escribir("tareas.aplicado.json", sesion_de(A, B, tests=["pasan"]))
        self.assertIsNone(sesion.sesiones(self.plan)[0]["tests"])


class FilasTest(unittest.TestCase):
    # Sin zona, para que la hora local sea la misma en cualquier máquina
    INICIO = datetime(2027, 1, 1, 12, 33, 51).astimezone()

    def sesion(self, segundos=None, inicio=INICIO, tipo="aplicar", sitio="local", tests=None):
        """Una sesión que dura esos segundos, o sin cerrar."""
        fin = None if segundos is None else (inicio + timedelta(seconds=segundos)).isoformat()
        return {"tipo": tipo, "sitio": sitio, "inicio": inicio.isoformat(), "fin": fin, "tests": tests}

    def filas(self, *sesiones, pendientes=False, lleva=8):
        return sesion.filas(list(sesiones), pendientes, self.INICIO + timedelta(seconds=lleva))

    def test_sin_sesiones_no_hay_filas(self):
        self.assertEqual(self.filas(pendientes=True), [])

    def test_cerrada(self):
        self.assertEqual(self.filas(self.sesion(444)), [
            {"tipo": "Aplicar", "sitio": "local", "inicio": "01/01/2027 12:33:51",
             "duracion": ("7 min 24 s", None), "resultado": []}])

    def test_la_ultima_sin_cerrar_esta_en_marcha_y_avanza(self):
        for lleva, texto in ((8, "lleva 8 s"), (69, "lleva 1 min 09 s")):
            fila, = self.filas(self.sesion(), pendientes=True, lleva=lleva)
            self.assertEqual(fila["duracion"], (texto, sesion.AVISO))
            self.assertEqual(fila["resultado"], [])

    def test_una_anterior_sin_cerrar_esta_cortada(self):
        despues = self.INICIO + timedelta(hours=1)
        primera, segunda = self.filas(
            self.sesion(), self.sesion(3725, despues, tipo="reparar", sitio="cloud"))
        self.assertEqual(primera["duracion"], ("cortada", None))
        self.assertEqual((segunda["tipo"], segunda["sitio"], segunda["duracion"]),
                         ("Reparar", "cloud", ("1 h 02 min 05 s", None)))

    def test_parado_solo_la_ultima_si_esta_cerrada_y_quedan_tareas(self):
        una, otra = self.sesion(5), self.sesion(5, self.INICIO + timedelta(minutes=1))
        self.assertEqual([f["resultado"] for f in self.filas(una, otra, pendientes=True)],
                         [[], [("parado", sesion.MAL)]])
        self.assertEqual([f["resultado"] for f in self.filas(una, otra)], [[], []])

    def test_cada_resultado_de_los_tests(self):
        for valor, estado in (("pasan", sesion.BIEN), ("no hacen falta", sesion.BIEN),
                              ("fallan", sesion.MAL), ("sin comprobar", sesion.AVISO),
                              ("otro", None)):
            with self.subTest(valor):
                self.assertEqual(self.filas(self.sesion(5, tests=valor))[0]["resultado"],
                                 [(f"tests: {valor}", estado)])

    def test_los_tests_y_parado_salen_los_dos(self):
        self.assertEqual(self.filas(self.sesion(5, tests="fallan"), pendientes=True)[0]["resultado"],
                         [("tests: fallan", sesion.MAL), ("parado", sesion.MAL)])


if __name__ == "__main__":
    unittest.main()
