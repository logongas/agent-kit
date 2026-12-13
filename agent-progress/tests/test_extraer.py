"""Tests de extraer.py sobre agent-progress/example/ y sobre planes temporales."""

import sys
import tempfile
import unittest
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP / "lib"))

import extraer  # noqa: E402

EXAMPLE = APP / "example" / "tareas.md"


class ExampleTest(unittest.TestCase):
    def setUp(self):
        self.datos = extraer.extraer(EXAMPLE)
        self.raiz = self.datos["raiz"]

    def test_totales_del_plan(self):
        self.assertEqual(self.raiz["titulo"], "Plan de ejemplo: migración de la tienda")
        self.assertEqual(self.raiz["total"], 14)  # 3 enlaces + 3 + 4 + 4 tareas
        self.assertEqual(self.raiz["hechos"], 0)
        self.assertEqual(self.raiz["fallidos"], 0)

    def test_las_tres_fases_en_orden(self):
        fases = self.raiz["hijos"]
        self.assertEqual([f["titulo"] for f in fases],
                         ["Fase 1: Preparación", "Fase 2: Migración",
                          "Fase 3: Puesta en producción"])
        self.assertEqual([f["total"] for f in fases], [3, 4, 4])
        self.assertEqual([Path(f["fichero"]).name for f in fases],
                         ["tareas-001.md", "tareas-002.md", "tareas-003.md"])

    def test_la_tarea_actual_es_la_primera_pendiente(self):
        actual = self.datos["actual"]
        self.assertEqual(actual["tarea"], "Fase 1: Preparación")
        self.assertEqual(actual["titulo"], "Plan de ejemplo: migración de la tienda")
        self.assertFalse(actual["fallida"])


class PlanTemporalTest(unittest.TestCase):
    def plan(self, principal, fase):
        carpeta = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: [f.unlink() for f in carpeta.iterdir()] or carpeta.rmdir())
        (carpeta / "tareas.md").write_text(principal, encoding="utf-8")
        (carpeta / "tareas-001.md").write_text(fase, encoding="utf-8")
        return carpeta / "tareas.md"

    def test_cuenta_hechas_y_sigue_con_la_primera_pendiente(self):
        fichero = self.plan(
            "# Plan\n\n- [✅] Uno\n- [ ] **Dos** y más\n\nFase: [f](tareas-001.md)\n",
            "# Fase 1\n\n- [x] A\n- [ ] B\n")
        datos = extraer.extraer(fichero)
        self.assertEqual((datos["raiz"]["hechos"], datos["raiz"]["total"]), (2, 4))
        self.assertEqual(datos["raiz"]["hijos"][0]["hechos"], 1)
        self.assertEqual(datos["actual"]["tarea"], "Dos")

    def test_una_tarea_fallida_manda_sobre_las_pendientes(self):
        fichero = self.plan("# Plan\n\n- [ ] Pendiente\n\n[f](tareas-001.md)\n",
                            "# Fase 1\n\n- [✅] A\n- [❌] Rota\n")
        datos = extraer.extraer(fichero)
        self.assertEqual(datos["raiz"]["fallidos"], 1)
        self.assertEqual(datos["actual"]["tarea"], "Rota")
        self.assertTrue(datos["actual"]["fallida"])

    def test_plan_terminado_no_tiene_tarea_actual(self):
        fichero = self.plan("# Plan\n\n- [✅] Uno\n\n[f](tareas-001.md)\n",
                            "# Fase 1\n\n- [✅] A\n")
        self.assertIsNone(extraer.extraer(fichero)["actual"])


if __name__ == "__main__":
    unittest.main()
