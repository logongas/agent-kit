"""Tests de tokens.py, con ficheros inventados. Solo biblioteca estándar:

    python3 -m unittest discover -s skills/global/do-plan -p 'test_*.py'
"""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tokens  # noqa: E402

ID = "0a1b"
SONNET, HAIKU = "claude-sonnet-5-6", "claude-haiku-5-5"
# En hora local con zona, como las de planes.py: de 09:00 a 10:00 en UTC.
INICIO = datetime.fromisoformat("2026-12-29T10:00:00+01:00")
FIN = datetime.fromisoformat("2026-12-29T11:00:00+01:00")


def linea(ident, hora="09:30:00.000", modelo=SONNET, usage=(1, 2, 3, 4), tipo="assistant"):
    """Una línea del .jsonl. usage: entrada, salida, caché leída y caché escrita."""
    claves = ("input_tokens", "output_tokens", "cache_read_input_tokens",
              "cache_creation_input_tokens")
    return json.dumps({"type": tipo, "timestamp": f"2026-12-29T{hora}Z",
                       "message": {"id": ident, "model": modelo, "usage": dict(zip(claves, usage))}})


def gasto(entrada, salida, cache_leida, cache_escrita):
    return {"entrada": entrada, "salida": salida, "cache_leida": cache_leida,
            "cache_escrita": cache_escrita, "coste": None}


class TokensTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.proyecto = os.path.join(tmp.name, ".claude", "projects", "-un-proyecto")
        entorno = mock.patch.dict(os.environ, {"HOME": tmp.name, "USERPROFILE": tmp.name})
        entorno.start()
        self.addCleanup(entorno.stop)

    def escribir(self, nombre, *lineas):
        ruta = os.path.join(self.proyecto, nombre)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("\n".join(lineas) + "\n")

    def modelos(self):
        return tokens.modelos(ID, INICIO, FIN)

    def test_un_mensaje_repetido_cuenta_una_vez_con_el_ultimo_usage(self):
        self.escribir(f"{ID}.jsonl", linea("a", usage=(1, 1, 30, 4)),
                      linea("a", usage=(1, 20, 30, 4)), linea("b", usage=(5, 6, 7, 8)))
        self.assertEqual(self.modelos(), {SONNET: gasto(6, 26, 37, 12)})

    def test_la_hora_de_un_mensaje_es_la_de_su_primera_linea(self):
        self.escribir(f"{ID}.jsonl",
                      linea("a", "08:59:59.000"), linea("a", "09:00:01.000"),
                      linea("b", "09:59:59.000", usage=(1, 1, 1, 1)),
                      linea("b", "10:00:01.000", usage=(9, 9, 9, 9)))
        self.assertEqual(self.modelos(), {SONNET: gasto(9, 9, 9, 9)})

    def test_solo_los_de_la_franja(self):
        self.escribir(f"{ID}.jsonl", linea("a", "08:59:59.999"), linea("b", "09:00:00.000"),
                      linea("c", "10:00:00.000"), linea("d", "10:00:00.001"),
                      linea("e", "10:30:00.000"))
        self.assertEqual(self.modelos(), {SONNET: gasto(2, 4, 6, 8)})

    def test_sin_mensajes_en_la_franja(self):
        self.escribir(f"{ID}.jsonl", linea("a", "12:00:00.000"))
        self.assertEqual(self.modelos(), {})

    def test_los_subagentes_y_sus_mensajes_repetidos_en_otro_fichero(self):
        self.escribir(f"{ID}.jsonl", linea("a"))
        self.escribir(f"{ID}/subagents/agent-1.jsonl", linea("a"), linea("b"))
        self.escribir(f"{ID}/subagents/workflows/w/agent-2.jsonl", linea("c"))
        self.escribir(f"{ID}/subagents/otro.jsonl", linea("d"))
        self.escribir("otra-sesion.jsonl", linea("e"))
        self.assertEqual(self.modelos(), {SONNET: gasto(3, 6, 9, 12)})

    def test_varios_modelos_sin_el_sintetico(self):
        self.escribir(f"{ID}.jsonl", linea("a"), linea("b", modelo=HAIKU, usage=(5, 6, 7, 8)),
                      linea("c", modelo="<synthetic>"), linea("d"))
        self.assertEqual(self.modelos(), {SONNET: gasto(2, 4, 6, 8), HAIKU: gasto(5, 6, 7, 8)})

    def test_se_saltan_las_demas_lineas_y_las_que_no_son_json(self):
        self.escribir(f"{ID}.jsonl", '{"type": "mode"}', linea("a", tipo="user"), "", "{a medias",
                      linea("b"))
        self.assertEqual(self.modelos(), {SONNET: gasto(1, 2, 3, 4)})

    def test_sin_fichero_da_error(self):
        with self.assertRaises(FileNotFoundError):
            self.modelos()


if __name__ == "__main__":
    unittest.main()
