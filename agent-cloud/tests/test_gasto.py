"""Tests de resultado-agente.sh, extraer-gasto.sh y lo que comentario-gasto.sh hace con su gasto:
python3 -m unittest discover -s agent-cloud/tests

Los ejemplos de OpenCode son salidas reales de la 2.6.7 recortadas: solo los campos que se usan y sin
texto de la conversación."""

import json
import os
import subprocess
import tempfile
import unittest

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")

MODELO = "opencode/big-pickle"
PRINCIPAL = "ses_d5b609aa7ffeRaainAiGT4esYS"
HIJA = "ses_d5b608723ffegTEtZU8326t8PW"
AJENA = "ses_d5b60f60effe9o6amxzK7wj3bm"

# "opencode api --standalone GET <ruta>": apunta la ruta y da las páginas de $FALSO_PAGINAS en orden.
OPENCODE_FALSO = """#!/usr/bin/env python3
import json, os, sys
assert sys.argv[1:4] == ["api", "--standalone", "GET"], sys.argv
with open(os.environ["FALSO_RUTAS"], "a+", encoding="utf-8") as fichero:
    fichero.write(sys.argv[4] + "\\n")
    fichero.seek(0)
    numero = len(fichero.readlines()) - 1
paginas = json.loads(os.environ["FALSO_PAGINAS"])
if numero >= len(paginas):
    sys.exit(1)
print(json.dumps(paginas[numero]))
"""


def tokens(entrada, salida, razonamiento, leida):
    return {"input": entrada, "output": salida, "reasoning": razonamiento,
            "cache": {"read": leida, "write": 0}}


def evento(tipo, hora, sesion=PRINCIPAL, **resto):
    return {"type": tipo, "timestamp": hora, "sessionID": sesion, **resto}


def paso(hora, uso, coste=0, razon="stop"):
    return evento("step_finish", hora, part={"type": "step-finish", "reason": razon, "cost": coste,
                                             "tokens": uso})


# Una ejecución con un subagente: sus pasos no salen.
BIEN = [
    evento("step_start", 1000, part={"type": "step-start"}),
    evento("tool_use", 2000, part={"type": "tool", "tool": "subagent"}),
    paso(3000, tokens(507, 105, 102, 4608), razon="tool-calls"),
    paso(4000, tokens(739, 38, 160, 4608)),
    evento("background_wait", 5000),
    paso(19000, tokens(382, 12, 150, 5120)),
]


def error(tipo, mensaje, **resto):
    return evento("error", 1000, error={"type": tipo, "message": mensaje, **resto})


MODELO_QUE_NO_EXISTE = [error("provider.no-route", "Model unavailable: opencode/no-existe")]
CLAVE_MALA = [
    evento("step_start", 980, part={"type": "step-start"}),
    error("provider.auth", "Reconnect OpenCode Console to continue.", status=401,
          response={"body": "cuerpo de la respuesta"}),
]
MAL_NOMBRE = [evento("error", 1000, sesion="",
                     error={"type": "unknown", "message": "Invalid model reference: sinbarra"})]


def sesion(identificador, uso, padre=None, modelo=MODELO, coste=0):
    proveedor, nombre = modelo.split("/", 1)
    datos = {"id": identificador, "cost": coste, "tokens": uso,
             "model": {"id": nombre, "providerID": proveedor, "variant": "default"}}
    return {**datos, "parentID": padre} if padre else datos


def pagina(*sesiones, siguiente="eyJh"):
    return {"data": list(sesiones), "cursor": {"next": siguiente if sesiones else None}}


SESION_PRINCIPAL = sesion(PRINCIPAL, tokens(2113, 172, 796, 14336))
SESION_HIJA = sesion(HIJA, tokens(1766, 166, 445, 1024), padre=PRINCIPAL)
SESION_AJENA = sesion(AJENA, tokens(479, 12, 26, 4608))


def fila(coste, entrada, salida, leida, escrita=0):
    return {"costUSD": coste, "inputTokens": entrada, "outputTokens": salida,
            "cacheReadInputTokens": leida, "cacheCreationInputTokens": escrita}


def lineas(eventos):
    return "".join(json.dumps(e) + "\n" for e in eventos)


class Resultado(unittest.TestCase):
    def resultado(self, salida, codigo=0, errores="", agente="opencode"):
        with tempfile.TemporaryDirectory() as carpeta:
            rutas = {nombre: os.path.join(carpeta, nombre) for nombre in ("salida", "errores")}
            for nombre, texto in (("salida", salida), ("errores", errores)):
                with open(rutas[nombre], "w", encoding="utf-8") as fichero:
                    fichero.write(texto)
            return subprocess.run(
                ["bash", os.path.join(LIB, "resultado-agente.sh")], capture_output=True, text=True,
                env={**os.environ, "AGENTE": agente, "FICHERO_RESULTADO": rutas["salida"],
                     "FICHERO_ERRORES": rutas["errores"], "CODIGO_AGENTE": str(codigo)}, timeout=60)

    def assertFalla(self, texto, *argumentos, **variables):
        resultado = self.resultado(*argumentos, **variables)
        self.assertEqual(resultado.returncode, 1, resultado.stdout + resultado.stderr)
        self.assertTrue(resultado.stdout.startswith("::error::"), resultado.stdout)
        self.assertEqual(resultado.stdout.count("\n"), 1)
        self.assertIn(texto, resultado.stdout)
        return resultado.stdout

    def test_bien(self):
        resultado = self.resultado(lineas(BIEN))
        self.assertEqual(resultado.returncode, 0, resultado.stdout + resultado.stderr)
        self.assertIn("OpenCode ha acabado sin errores.", resultado.stdout)

    def test_modelo_que_no_existe(self):
        self.assertFalla("provider.no-route · Model unavailable", lineas(MODELO_QUE_NO_EXISTE), 1)

    def test_clave_mala_sin_el_cuerpo_de_la_respuesta(self):
        texto = self.assertFalla("provider.auth · HTTP 401", lineas(CLAVE_MALA), 1)
        self.assertNotIn("cuerpo de la respuesta", texto)

    def test_modelo_mal_escrito(self):
        self.assertFalla("Invalid model reference", lineas(MAL_NOMBRE), 1)

    def test_un_error_con_codigo_cero(self):
        self.assertFalla("provider.auth", lineas(BIEN + CLAVE_MALA), 0)

    def test_sin_salida(self):
        self.assertFalla("no ha dejado un resultado (código de salida 127). no existe opencode", "",
                         127, errores="no existe opencode\n")

    def test_salida_a_medias(self):
        self.assertFalla("código de salida 137", lineas(BIEN) + '{"type":"te', 137)

    def test_sin_ningun_paso_acabado(self):
        self.assertFalla("ningún paso", lineas(BIEN[:2]))

    def test_claude(self):
        resultado = self.resultado(json.dumps({"is_error": False}), agente="claude")
        self.assertEqual(resultado.returncode, 0, resultado.stdout)
        self.assertFalla("Claude ha terminado con el código de salida 1",
                         json.dumps({"is_error": False}), 1, agente="")

    def test_agente_no_valido(self):
        self.assertFalla("El agente no es válido", lineas(BIEN), agente="otro")


class Gasto(unittest.TestCase):
    def gasto(self, salida, paginas=(), **variables):
        """Devuelve el gasto (None: no hay fichero), las rutas pedidas y la salida del script."""
        with tempfile.TemporaryDirectory() as carpeta:
            ruta = lambda nombre: os.path.join(carpeta, nombre)
            with open(ruta("opencode"), "w", encoding="utf-8") as fichero:
                fichero.write(OPENCODE_FALSO)
            os.chmod(ruta("opencode"), 0o755)
            with open(ruta("salida"), "w", encoding="utf-8") as fichero:
                fichero.write(salida)
            resultado = subprocess.run(
                ["bash", os.path.join(LIB, "extraer-gasto.sh")], capture_output=True, text=True,
                env={**os.environ, "PATH": carpeta + os.pathsep + os.environ["PATH"],
                     "AGENTE": "opencode", "MODELO": MODELO, "FICHERO_RESULTADO": ruta("salida"),
                     "FICHERO_GASTO": ruta("gasto.json"), "GITHUB_OUTPUT": ruta("salidas"),
                     "FALSO_RUTAS": ruta("rutas"), "FALSO_PAGINAS": json.dumps(list(paginas)),
                     **variables}, timeout=60)
            self.assertEqual(resultado.returncode, 0, resultado.stderr)

            def leer(nombre):
                if not os.path.exists(ruta(nombre)):
                    return None
                with open(ruta(nombre), encoding="utf-8") as fichero:
                    return fichero.read()

            texto = leer("gasto.json")
            self.assertEqual(leer("salidas"), "hay-gasto=%s\n" % ("false" if texto is None else "true"))
            return (None if texto is None else json.loads(texto)), (leer("rutas") or "").split(), resultado

    def test_suma_las_sesiones_de_los_subagentes(self):
        nieta = sesion("ses_nieta", tokens(1, 2, 3, 4), padre=HIJA, modelo="openrouter/a/b:free@1",
                       coste=0.5)
        gasto, rutas, _ = self.gasto(
            lineas(BIEN),
            [pagina(SESION_AJENA, nieta), pagina(SESION_HIJA, SESION_PRINCIPAL, siguiente="c2"),
             pagina()])
        self.assertEqual(gasto, {
            "total_cost_usd": 0.5, "num_turns": 3, "duration_ms": 18000, "is_error": False,
            "modelUsage": {MODELO: fila(0, 3879, 1579, 15360),
                           "openrouter/a/b:free@1": fila(0.5, 1, 5, 4)}})
        self.assertEqual(rutas, ["/api/session?limit=100", "/api/session?cursor=eyJh",
                                 "/api/session?cursor=c2"])

    def test_sin_las_sesiones_solo_cuenta_la_principal_y_lo_dice(self):
        sin_principal = [pagina(SESION_AJENA), pagina()]
        a_medias = [pagina(SESION_PRINCIPAL)]  # La segunda página falla.
        for paginas in ([], a_medias, sin_principal, [{"error": "x"}]):
            with self.subTest(paginas=paginas):
                gasto, _, _ = self.gasto(lineas(BIEN), paginas)
                self.assertIs(gasto["incompleto"], True)
                self.assertEqual(gasto["modelUsage"], {MODELO: fila(0, 1628, 567, 14336)})

    def test_sin_sesiones_ni_modelo(self):
        gasto, _, _ = self.gasto(lineas(BIEN), MODELO="")
        self.assertEqual(gasto["modelUsage"], {})
        self.assertIs(gasto["incompleto"], True)

    def test_un_nombre_de_modelo_raro_no_sale(self):
        rara = sesion(HIJA, tokens(1, 1, 1, 1), padre=PRINCIPAL, modelo="x/un nombre | raro")
        gasto, _, _ = self.gasto(lineas(BIEN), [pagina(SESION_PRINCIPAL, rara), pagina()])
        self.assertEqual(list(gasto["modelUsage"]), [MODELO])
        self.assertIs(gasto["incompleto"], True)

    def test_clave_mala(self):
        vacia = sesion(PRINCIPAL, tokens(0, 0, 0, 0))
        gasto, _, _ = self.gasto(lineas(CLAVE_MALA), [pagina(vacia), pagina()])
        self.assertIs(gasto["is_error"], True)
        self.assertEqual(gasto["modelUsage"], {MODELO: fila(0, 0, 0, 0)})

    def test_solo_salen_numeros_y_modelos(self):
        secreto = "texto de la conversación"
        principal = {**SESION_PRINCIPAL, "title": secreto}
        eventos = BIEN + [evento("text", 20000, part={"type": "text", "text": secreto})]
        gasto, _, resultado = self.gasto(lineas(eventos), [pagina(principal), pagina()])
        self.assertNotIn("conversaci", json.dumps(gasto, ensure_ascii=False) + resultado.stdout)

    def test_sin_resultado_no_hay_fichero(self):
        for salida in ("", "no es json\n", lineas(MAL_NOMBRE)):
            with self.subTest(salida=salida):
                gasto, rutas, resultado = self.gasto(salida)
                self.assertIsNone(gasto)
                self.assertEqual(rutas, [])
                self.assertIn("OpenCode no ha dejado un resultado", resultado.stdout)

    def test_claude(self):
        uso = fila(1.5, 1, 2, 3, 4)
        salida = json.dumps({"is_error": False, "total_cost_usd": 1.5, "result": "texto",
                             "modelUsage": {"claude-sonnet-5": uso, "otro/modelo": uso}})
        gasto, rutas, _ = self.gasto(salida, AGENTE="")
        self.assertEqual(gasto, {"is_error": False, "total_cost_usd": 1.5,
                                 "modelUsage": {"claude-sonnet-5": uso}})
        self.assertEqual(rutas, [])

    def comentario(self, **variables):
        return subprocess.run(
            ["bash", os.path.join(LIB, "comentario-gasto.sh")], capture_output=True, text=True,
            env={**os.environ, "GITHUB_SERVER_URL": "https://github.com", "GITHUB_REPOSITORY": "a/b",
                 "GITHUB_RUN_ID": "1", "AGENTE": "", "MODELO": "", "FICHERO_GASTO": "", **variables},
            timeout=60, check=True).stdout

    def test_el_comentario_dice_el_agente_y_el_modelo(self):
        texto = self.comentario(MODELO="sonnet[1m]")
        self.assertIn("## Gasto de Claude\n\nAgente: Claude. Modelo pedido: `sonnet[1m]`.\n", texto)
        self.assertIn("Claude no ha dejado un resultado", texto)
        self.assertIn("suscripción", texto)

        texto = self.comentario(AGENTE="opencode", MODELO="opencode/big-pickle")
        self.assertIn("## Gasto de OpenCode\n\nAgente: OpenCode. Modelo pedido: `opencode/big-pickle`.", texto)
        self.assertIn("OpenCode no ha dejado un resultado", texto)
        self.assertNotIn("Claude", texto)
        self.assertNotIn("suscripción", texto)

    def test_el_comentario_no_repite_un_modelo_raro(self):
        texto = self.comentario(MODELO="x` @alguien")
        self.assertIn("\nAgente: Claude.\n", texto)
        self.assertNotIn("alguien", texto)

    def test_el_comentario_con_el_error_y_el_total_de_opencode(self):
        with tempfile.TemporaryDirectory() as carpeta:
            fichero_gasto = os.path.join(carpeta, "gasto.json")
            with open(fichero_gasto, "w", encoding="utf-8") as fichero:
                json.dump({"is_error": True, "total_cost_usd": 1.5}, fichero)
            texto = self.comentario(AGENTE="opencode", FICHERO_GASTO=fichero_gasto)
        self.assertIn("**OpenCode ha terminado con error.**", texto)
        self.assertIn("Total que da OpenCode: 1.5000 $.", texto)
        self.assertNotIn("Claude", texto)

    def test_el_comentario_con_proveedor_modelo_e_incompleto(self):
        gasto, _, _ = self.gasto(lineas(BIEN))
        with tempfile.TemporaryDirectory() as carpeta:
            fichero_gasto = os.path.join(carpeta, "gasto.json")
            for incompleto in (True, False):
                with open(fichero_gasto, "w", encoding="utf-8") as fichero:
                    json.dump({**gasto, "incompleto": incompleto}, fichero)
                texto = subprocess.run(
                    ["bash", os.path.join(LIB, "comentario-gasto.sh")], capture_output=True, text=True,
                    env={**os.environ, "GITHUB_SERVER_URL": "https://github.com",
                         "GITHUB_REPOSITORY": "a/b", "GITHUB_RUN_ID": "1",
                         "FICHERO_GASTO": fichero_gasto}, timeout=60, check=True).stdout
                self.assertIn("| `opencode/big-pickle` | 0.0000 $ | 1628 |", texto)
                self.assertEqual("**Falta gasto:**" in texto, incompleto)


if __name__ == "__main__":
    unittest.main()
