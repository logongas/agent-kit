"""Tests de sesion.py sobre planes temporales con sus .aplicado.json."""

import json
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "lib"))

import sesion  # noqa: E402

A = "2026-12-01T10:00:00+01:00"
B = "2026-12-02T10:00:00+01:00"
C = "2026-12-03T10:00:00+01:00"


class UltimaTest(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.carpeta = Path(temporal.name)
        self.plan = self.carpeta / "tareas.md"
        self.plan.write_text("# Plan\n", encoding="utf-8")

    def escribir(self, nombre, *pares):
        (self.carpeta / nombre).write_text(
            json.dumps({"sesiones": [{"inicio": i, "fin": f} for i, f in pares]}), encoding="utf-8")

    def comprobar(self, inicio, fin, plan=None):
        # Se comparan como fechas: la zona en la que se dan es la de la máquina
        self.assertEqual([f and datetime.fromisoformat(f) for f in sesion.ultima(plan or self.plan)],
                         [f and datetime.fromisoformat(f) for f in (inicio, fin)])

    def test_sin_ficheros_no_hay_tiempos(self):
        self.comprobar(None, None)

    def test_sesion_abierta_en_el_temporal(self):
        self.escribir(".tareas.aplicado.json", (A, None))
        self.comprobar(A, None)

    def test_plan_aplicado(self):
        self.escribir("tareas.aplicado.json", (A, B))
        self.comprobar(A, B)

    def test_con_varias_vale_la_del_inicio_mayor_aunque_no_sea_la_ultima(self):
        self.escribir("tareas.aplicado.json", (A, B), (C, None), (B, C))
        self.comprobar(C, None)

    def test_el_mayor_se_busca_en_los_dos_ficheros(self):
        self.escribir("tareas.aplicado.json", (A, B))
        self.escribir(".tareas.aplicado.json", (C, None))
        self.comprobar(C, None)
        self.escribir(".tareas.aplicado.json", ("2026-11-01T10:00:00+01:00", None))
        self.comprobar(A, B)

    def test_compara_la_hora_real_aunque_cambie_la_zona(self):
        utc = "2026-12-01T09:30:00+00:00"  # las 10:30 de +01:00
        self.escribir("tareas.aplicado.json", (utc, None), (A, B))
        self.comprobar(utc, None)

    def test_una_fase_usa_los_de_su_plan(self):
        self.escribir(".tareas.aplicado.json", (A, None))
        self.comprobar(A, None, self.carpeta / "tareas-001.md")

    def test_lo_que_no_se_entiende_se_salta(self):
        (self.carpeta / ".tareas.aplicado.json").write_text('{"sesiones": [', encoding="utf-8")
        self.escribir("tareas.aplicado.json", (None, None), ("ayer", None), (A, B))
        self.comprobar(A, B)


if __name__ == "__main__":
    unittest.main()
