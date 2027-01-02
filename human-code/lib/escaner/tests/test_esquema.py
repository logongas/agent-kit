from __future__ import annotations

import unittest

from escaner import esquema
from escaner.tests.datos import minimo

SIN_REGLA = {"$schema", "$defs", "title", "description"}           # las palabras que no comprueban nada

# palabra -> (esquema, un valor que vale, otro que no, el error)
CASOS = {
    "$ref": ({"$ref": "#/$defs/texto"}, "a", "", "x: está vacío"),
    "type": ({"type": ["string", "null"]}, None, 3, "x: tiene que ser un texto o null"),
    "const": ({"const": 1}, 1, 2, "x: tiene que ser 1 y es 2"),
    "enum": ({"enum": ["antes", "ahora"]}, "ahora", "luego", "x: 'luego' no vale: tiene que ser uno de antes, ahora"),
    "pattern": ({"pattern": "^[a-z]+$"}, "abc", "Abc", "x: 'Abc' no cumple ^[a-z]+$"),
    "minLength": ({"minLength": 1}, "a", "", "x: está vacío"),
    "minimum": ({"minimum": 1}, 1, 0, "x: 0 está fuera de lo permitido"),
    "maximum": ({"maximum": 1}, 1, 1.5, "x: 1.5 está fuera de lo permitido"),
    "minItems": ({"minItems": 1}, [0], [], "x: necesita al menos 1"),
    "maxItems": ({"maxItems": 1}, [0], [0, 1], "x: no puede tener más de 1"),
    "uniqueItems": ({"uniqueItems": True}, ["a", "b"], ["a", "b", "a"], "x: 'a' está repetido"),
    "items": ({"items": {"type": "string"}}, ["a"], ["a", 1], "x[1]: tiene que ser un texto"),
    "properties": ({"properties": {"a": {"type": "string"}}}, {"a": "", "b": 1}, {"a": 1}, "x.a: tiene que ser un texto"),
    "required": ({"required": ["a"]}, {"a": 1}, {}, "x: falta «a»"),
    "additionalProperties": ({"properties": {"a": {}}, "additionalProperties": False}, {"a": 1}, {"b": 1}, "x: «b» no es un campo de aquí"),
    "if": ({"if": {"type": "string"}, "then": {"minLength": 1}}, 3, "", "x: está vacío"),
    "then": ({"if": {"type": "string"}, "then": {"const": "a"}}, "a", "b", "x: tiene que ser 'a' y es 'b'"),
    "else": ({"if": {"type": "string"}, "else": {"type": "null"}}, None, 3, "x: tiene que ser null"),
}


def palabras(trozo):
    """Las palabras de un esquema y de todos los que lleva dentro."""
    r = set(trozo)
    for k, v in trozo.items():
        if k in ("properties", "$defs"):
            dentro = list(v.values())
        else:
            dentro = [v] if k in ("items", "additionalProperties", "if", "then", "else") and isinstance(v, dict) else []
        r = r.union(*(palabras(x) for x in dentro))
    return r


class Palabras(unittest.TestCase):
    def test_hay_un_caso_por_cada_palabra_que_comprueba_algo(self):
        self.assertEqual(set(CASOS), esquema.CONOCIDAS - SIN_REGLA)

    def test_cada_palabra_deja_pasar_lo_que_vale_y_dice_lo_que_no(self):
        for palabra, (trozo, vale, no_vale, error) in CASOS.items():
            with self.subTest(palabra):
                self.assertIn(palabra, trozo)
                self.assertEqual(esquema.errores(vale, trozo, "x"), [])
                self.assertEqual(esquema.errores(no_vale, trozo, "x"), [error])

    def test_additional_properties_con_un_esquema_se_aplica_a_los_demas_campos(self):
        trozo = {"properties": {"a": {}}, "additionalProperties": {"type": "string"}}
        self.assertEqual(esquema.errores({"a": 1, "b": "", "c": 2}, trozo), ["c: tiene que ser un texto"])

    def test_true_no_es_un_numero(self):
        self.assertEqual(esquema.errores(True, {"type": "integer"}, "x"), ["x: tiene que ser un número entero"])
        self.assertEqual(esquema.errores(True, {"type": "number"}, "x"), ["x: tiene que ser un número"])
        self.assertEqual(esquema.errores(True, {"const": 1}, "x"), ["x: tiene que ser 1 y es True"])

    def test_un_patron_no_deja_pasar_un_salto_de_linea_al_final(self):
        self.assertEqual(len(esquema.errores("abc\n", {"pattern": "^[a-z]+$"})), 1)

    def test_lo_que_acompana_a_ref_y_a_if_tambien_cuenta(self):
        self.assertEqual(esquema.errores("b", {"$ref": "#/$defs/texto", "const": "a"}, "x"), ["x: tiene que ser 'a' y es 'b'"])
        self.assertEqual(esquema.errores("b", {"if": {"type": "string"}, "const": "a"}, "x"), ["x: tiene que ser 'a' y es 'b'"])


class Desconocidas(unittest.TestCase):
    def test_una_palabra_desconocida_falla(self):
        with self.assertRaisesRegex(ValueError, "maxLength"):
            esquema.errores("a", {"type": "string", "maxLength": 3})

    def test_tambien_dentro_y_junto_a_ref(self):
        for trozo in ({"items": {"format": "uri"}}, {"$ref": "#/$defs/texto", "format": "uri"}):
            with self.subTest(trozo), self.assertRaisesRegex(ValueError, "format"):
                esquema.errores(["a"] if "items" in trozo else "a", trozo)

    def test_el_esquema_del_grafo_solo_usa_palabras_conocidas(self):
        self.assertEqual(palabras(esquema.ESQUEMA) - esquema.CONOCIDAS, set())


class ElGrafo(unittest.TestCase):
    def test_el_minimo_vale(self):
        self.assertEqual(esquema.errores(minimo()), [])

    def test_dice_donde(self):
        grafo = minimo()
        del grafo["vistas"][0]["pasos"][1]["frase"]
        grafo["sobra"] = 1
        self.assertEqual(esquema.errores(grafo), ["vistas[0].pasos[1]: falta «frase»", "la raíz: «sobra» no es un campo de aquí"])

    def test_una_parte_suelta(self):
        self.assertEqual(esquema.errores({"titulo": "Salvo"}, esquema.definicion("nota"), "nota"), ["nota: falta «texto»"])


if __name__ == "__main__":
    unittest.main()
