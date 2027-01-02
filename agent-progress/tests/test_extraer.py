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

    def test_el_texto_de_un_check_es_solo_su_linea(self):
        fichero = self.plan("# Plan\n\n- [✅] Uno\n- [ ] Dos\n  Explicación de Dos,\n  en varias líneas.\n- [ ] Tres\n",
                            "# Fase 1\n\n- [ ] A\n")
        datos = extraer.extraer(fichero)
        self.assertEqual(datos["raiz"]["total"], 3)
        self.assertEqual(datos["actual"]["tarea"], "Dos")

    def test_plan_terminado_no_tiene_tarea_actual(self):
        fichero = self.plan("# Plan\n\n- [✅] Uno\n\n[f](tareas-001.md)\n",
                            "# Fase 1\n\n- [✅] A\n")
        self.assertIsNone(extraer.extraer(fichero)["actual"])


class EnlacesTest(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.planes = Path(temporal.name)

    def escribir(self, ruta, texto):
        fichero = self.planes / ruta
        fichero.parent.mkdir(parents=True, exist_ok=True)
        fichero.write_text(texto, encoding="utf-8")
        return fichero

    def test_no_cuenta_los_enlaces_fuera_de_la_carpeta_del_plan(self):
        self.escribir("anterior/tareas.md", "# Anterior\n\n- [✅] Vieja\n- [❌] Rota\n")
        self.escribir("nuevo/analisis.md", "# Análisis\n\nParte del [anterior](../anterior/tareas.md).\n")
        fichero = self.escribir("nuevo/tareas.md",
                                "# Nuevo\n\n- [ ] Una\n\n[a](analisis.md) y [v](../anterior/tareas.md)\n")
        datos = extraer.extraer(fichero)
        self.assertEqual((datos["raiz"]["hechos"], datos["raiz"]["total"]), (0, 1))
        self.assertEqual(datos["raiz"]["hijos"], [])
        self.assertEqual(datos["actual"]["tarea"], "Una")

    def test_no_cuenta_el_plan_anterior_aunque_este_en_la_misma_carpeta(self):
        self.escribir("plan/tareas.md", "# Anterior\n\n[f](tareas-001.md)\n")
        self.escribir("plan/tareas-001.md", "# Fase 1\n\n- [✅] Vieja\n- [✅] Otra\n")
        fichero = self.escribir(
            "plan/siguiente.md",
            "---\ndescription: Sigue al plan anterior.\nsources:\n  - resource: tareas.md\n---\n\n"
            "# Siguiente\n\nParte de [tareas.md](tareas.md).\n\n- [✅] Una\n- [ ] Dos\n")
        datos = extraer.extraer(fichero)
        self.assertEqual((datos["raiz"]["hechos"], datos["raiz"]["total"]), (1, 2))
        self.assertEqual(datos["raiz"]["hijos"], [])
        self.assertEqual(datos["actual"]["tarea"], "Dos")

    def test_no_cuenta_el_plan_siguiente_que_se_menciona_en_la_misma_carpeta(self):
        self.escribir(
            "plan/tareas-2.md",
            "---\ndescription: El siguiente.\nsources:\n  - resource: diseno.md\n---\n\n"
            "# Siguiente\n\n[f](tareas-2-001.md)\n")
        self.escribir("plan/tareas-2-001.md", "# Fase 1 del siguiente\n\n- [ ] Ajena\n")
        self.escribir("plan/tareas-1-001.md",
                      "---\ndescription: Una fase.\n---\n\n# Fase 1\n\n- [ ] Propia\n")
        fichero = self.escribir(
            "plan/tareas-1.md",
            "---\ndescription: Este.\nsources:\n  - resource: diseno.md\n---\n\n"
            "# Este\n\nVa antes del [2](tareas-2.md).\n\n1. [Fase 1](tareas-1-001.md)\n")
        datos = extraer.extraer(fichero)
        self.assertEqual(datos["raiz"]["total"], 1)
        self.assertEqual([h["titulo"] for h in datos["raiz"]["hijos"]], ["Fase 1"])
        self.assertEqual(datos["actual"]["tarea"], "Propia")

    def test_cuenta_las_subcarpetas_y_lo_que_enlazan_dentro_del_plan(self):
        self.escribir("plan/partes/api.md", "# API\n\n- [ ] A\n\n[w](../web.md)\n")
        self.escribir("plan/web.md", "# Web\n\n- [ ] B\n")
        fichero = self.escribir("plan/tareas.md", "# Plan\n\n[api](partes/api.md)\n")
        self.assertEqual(extraer.extraer(fichero)["raiz"]["total"], 2)


if __name__ == "__main__":
    unittest.main()
