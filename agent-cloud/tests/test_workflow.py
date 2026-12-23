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


if __name__ == "__main__":
    unittest.main()
