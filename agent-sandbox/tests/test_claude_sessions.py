"""Las sesiones de Claude recogidas de la VM (claude_sessions.py): cuáles hay, cuál es la última y qué respondió."""

import json
import os
import tempfile
import unittest
from unittest import mock

import _path  # noqa: F401  (pone agent-sandbox/lib/ en sys.path)

from agent_sandbox import claude_sessions

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")


def linea(tipo, hora, texto, **campos):
    """Una línea `user` o `assistant` de las 2026-12-12T<hora>Z."""
    mensaje = {"role": tipo, "content": [{"type": "text", "text": texto}]}
    if tipo == "assistant":
        mensaje["model"] = campos.pop("model", "claude-haiku-5-5")
    return dict({"type": tipo, "timestamp": "2026-12-12T%s.000Z" % hora, "message": mensaje}, **campos)


class ReadConversationsTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name

    def sesion(self, sid, *lineas, subagente=None):
        nombre = sid + ".jsonl" if subagente is None else os.path.join(sid, "subagents", "agent-%s.jsonl" % subagente)
        ruta = os.path.join(self.dir, "-p", nombre)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("".join((l if isinstance(l, str) else json.dumps(l)) + "\n" for l in lineas))
        return ruta

    def leer(self):
        return claude_sessions.read_conversations(self.dir)

    def ids(self):
        return [c.session_id for c in self.leer()]

    def test_sin_nada(self):
        self.assertEqual(self.leer(), [])
        self.assertEqual(claude_sessions.read_conversations(os.path.join(self.dir, "no-esta")), [])

    def test_una_real_con_su_subagente(self):
        conv, = claude_sessions.read_conversations(os.path.join(DATA, "claude_subagentes", "claude-projects"))
        self.assertEqual(conv.session_id, "54824df0-bb4b-484c-9e97-4069a172af7a")
        self.assertEqual([os.path.basename(r) for r in conv.subagent_paths], ["agent-a564bbf83cdafb1a6.jsonl"])
        self.assertTrue(conv.readable)
        self.assertTrue(conv.final_message)

    def test_un_error_de_la_api_no_es_una_respuesta(self):
        conv, = claude_sessions.read_conversations(os.path.join(DATA, "claude_error", "claude-projects"))
        self.assertIsNone(conv.final_message)

    def test_la_ultima_es_la_del_assistant_mas_reciente(self):
        # `a` se reanudó con `/resume` después de abrir `b`; `c` no llegó a tener respuesta.
        self.sesion("a", linea("user", "10:00:00", "uno"), linea("assistant", "12:00:00", "UNO"))
        b = self.sesion("b", linea("user", "11:00:00", "dos"), linea("assistant", "11:00:01", "DOS"))
        self.sesion("c", linea("user", "13:00:00", "tres"))
        os.utime(b, (4e9, 4e9))  # el `mtime` no cuenta
        self.assertEqual(self.ids(), ["c", "b", "a"])

    def test_sin_ninguna_respuesta_la_del_ultimo_mensaje(self):
        self.sesion("a", linea("user", "11:00:00", "uno"))
        self.sesion("b", linea("user", "10:00:00", "dos"), linea("user", "12:00:00", "de Claude", isMeta=True))
        self.assertEqual(self.ids(), ["b", "a"])

    def test_la_respuesta_final_es_el_ultimo_texto_del_agente(self):
        varios = linea("assistant", "10:00:02", "antes")
        varios["message"]["content"] += [{"type": "text", "text": "la buena"}, {"type": "tool_use", "id": "t", "name": "Bash"}]
        repetida = linea("assistant", "10:00:01", "la primera", uuid="u1")
        self.sesion(
            "a", linea("user", "10:00:00", "uno"), repetida, varios, repetida,
            linea("assistant", "10:00:03", "  "), linea("user", "10:00:04", "dos"),
            linea("assistant", "10:00:05", "No response requested.", model="<synthetic>"))
        self.sesion("a", linea("assistant", "10:00:09", "del subagente"), subagente="x")
        conv, = self.leer()
        self.assertEqual(conv.final_message, "la buena")
        self.assertEqual(conv.last_assistant, claude_sessions.parse_ts("2026-12-12T10:00:05Z"))

    def test_lo_que_no_se_entiende_se_salta(self):
        self.sesion("a", "no es json", "[]", {"type": "assistant"}, {"type": "assistant", "message": {"content": 3}},
                    linea("assistant", "10:00:00", "HOLA"), {"type": "cost-state"})
        conv, = self.leer()
        self.assertEqual((conv.readable, conv.final_message), (True, "HOLA"))

    def test_una_que_no_se_puede_abrir_va_al_principio(self):
        self.sesion("a", linea("assistant", "10:00:00", "UNO"))
        mala = self.sesion("b", linea("assistant", "11:00:00", "DOS"))
        real = open

        def abrir(ruta, *a, **kw):
            if ruta == mala:
                raise PermissionError(13, "Permission denied")
            return real(ruta, *a, **kw)

        with mock.patch("builtins.open", abrir):
            convs = self.leer()
        self.assertEqual([(c.session_id, c.readable) for c in convs], [("b", False), ("a", True)])


if __name__ == "__main__":
    unittest.main()
