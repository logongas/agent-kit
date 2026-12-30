"""Tests de lo que solo se puede comprobar leyendo los workflows compartidos:
python3 -m unittest discover -s agent-cloud/tests"""

import os
import re
import unittest

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
EJECUTAR = os.path.join(RAIZ, ".github", "workflows", "agent-cloud-ejecutar.yml")


def job(nombre):
    with open(EJECUTAR, encoding="utf-8") as fichero:
        texto = fichero.read()
    return re.search(rf"^  {nombre}:\n(.*?)(?=^  \S|\Z)", texto, re.M | re.S).group(1)


class Pages(unittest.TestCase):
    """Un artefacto recién subido puede no salir todavía al publicarlo."""

    def test_reintenta_la_publicacion_sin_volver_a_subir(self):
        pages = job("pages")
        self.assertEqual(pages.count("uses: actions/deploy-pages@"), 2)
        self.assertEqual(pages.count("uses: actions/upload-pages-artifact@"), 1)
        self.assertIn("continue-on-error: true", pages)
        self.assertEqual(pages.count("if: ${{ steps.desplegar.outcome == 'failure' }}"), 2)
        self.assertIn("run: sleep 60", pages)

    def test_la_url_sale_del_intento_que_publica(self):
        url = "${{ steps.desplegar.outputs.page_url || steps.reintentar.outputs.page_url }}"
        self.assertEqual(job("pages").count(url), 2)


class Trabajar(unittest.TestCase):
    def test_da_tiempo_a_subir_despues_del_limite(self):
        trabajar = job("trabajar")
        minutos = int(re.search(r"^    timeout-minutes: (\d+)$", trabajar, re.M).group(1))
        limite = int(re.search(r"\+ (\d+) \* 60", trabajar).group(1))
        self.assertEqual(limite, 330)
        self.assertTrue(limite + 15 <= minutos < 360)
        self.assertLess(trabajar.index("id: limite"), trabajar.index("uses:"))

    def test_los_dos_agentes_se_lanzan_igual(self):
        pasos = [p for p in job("trabajar").split("      - name: ") if "lib/ejecutar-agente.sh" in p]
        self.assertEqual(len(pasos), 2)
        aplicar, reparar = (p[p.index("          AGENTE:"):p.index("        run:")] for p in pasos)
        self.assertNotEqual(aplicar, reparar)
        self.assertEqual(aplicar.replace("peticion/prompt.txt", "prompt-reparar.txt")
                         .replace("/agente-", "/reparar-"), reparar)

    def test_el_proyecto_se_prepara_antes_de_lanzar_el_agente(self):
        trabajar = job("trabajar")
        orden = [trabajar.index("agent-cloud-preparar"), trabajar.index('pasar-receta.sh" setup'),
                 trabajar.index("lib/instalar-agente.sh"), trabajar.index("lib/ejecutar-agente.sh")]
        self.assertEqual(orden, sorted(orden))

    def test_los_cambios_se_guardan_antes_de_ponerse_en_rojo(self):
        trabajar = job("trabajar")
        orden = [trabajar.index("sesion-plan.sh\" " + "reparar"), trabajar.index("id: reparar"),
                 trabajar.index("sesion-plan.sh\" " + "cerrar"), trabajar.index("id: guardar"),
                 trabajar.index("name: agent-cloud-bundle"), trabajar.index("lib/resultado-agente.sh")]
        self.assertEqual(orden, sorted(orden))


class Comprobar(unittest.TestCase):
    def test_los_tests_caben_en_el_job(self):
        minutos = [int(m) for m in re.findall(r"^        timeout-minutes: (\d+)$", job("comprobar"), re.M)]
        self.assertEqual(len(minutos), 3)
        self.assertLessEqual(sum(minutos), 300)

    def test_todas_las_recetas_pueden_no_estar_implementadas(self):
        comprobar = job("comprobar")
        self.assertEqual(re.findall(r"pasar-receta\.sh\" (\S+)", comprobar),
                         ["setup", "build", "test-offline-fast", "test-offline-slow", "start", "info",
                          "test-online-slow", "stop"])
        self.assertNotIn("run: just", comprobar)


class Resultado(unittest.TestCase):
    def test_recibe_todas_las_comprobaciones(self):
        salidas = re.findall(r"steps\.resumen\.outputs\.(\S+)", job("comprobar"))
        self.assertEqual(len(salidas), 6)
        pasos = [p for p in job("resultado").split("      - name: ") if "needs.comprobar.outputs" in p]
        self.assertEqual(len(pasos), 2)
        for paso in pasos:
            for salida in salidas:
                self.assertIn(f"{salida.upper().replace('-', '_')}: ${{{{ needs.comprobar.outputs.{salida} }}}}", paso)


class ConEscritura(unittest.TestCase):
    """Los jobs que pueden escribir en la rama no ejecutan nada de ella."""

    def test_quien_escribe(self):
        con = [n for n in ("trabajar", "subir", "comprobar", "pages", "resultado", "cancelado")
               if "contents: write" in job(n)]
        self.assertEqual(con, ["subir", "resultado"])
        for nombre in con:
            for texto in ("just ", "pasar-receta.sh", "agent-cloud-preparar"):
                self.assertNotIn(texto, job(nombre))
        self.assertNotIn("path: proyecto", job("resultado"))
        self.assertNotIn("secrets.", job("comprobar") + job("resultado"))

    def test_nunca_se_cierra_el_issue(self):
        with open(EJECUTAR, encoding="utf-8") as fichero:
            self.assertNotRegex(fichero.read(), "issue close")


if __name__ == "__main__":
    unittest.main()
