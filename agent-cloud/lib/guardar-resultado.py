#!/usr/bin/env python3
"""Guarda en el .aplicado.json del plan lo que solo se sabe al final, y lo sube a la rama en un commit.

Uso: python3 -I guardar-resultado.py

Pone el gasto en las sesiones de aplicar y de reparar que se han abierto en esta ejecución (las de cloud
que no estaban en SHA_BASE) y, en la de reparar, cómo han quedado los tests. Si el agente no abrió la suya,
su gasto no se guarda. Si la rama ha avanzado, lo rehace sobre la punta nueva. Acaba mal, sin subir nada, si
no puede guardarlo.

Corre con permiso de escritura y lee una rama en la que ha escrito el agente, así que no la baja a
ninguna carpeta: lee de git el plan y sus dos .aplicado.json, comprobando que ni ellos ni sus carpetas
son enlaces, los copia a una carpeta temporal, los cambia con planes.py (el de esta copia de agent-kit)
y hace el commit con la punta de la rama y ese JSON. No se ejecuta nada de la rama.

Variables de entorno:
  PLAN, RAMA         El plan entero, relativo a la raíz, y la rama de trabajo.
  SHA_BASE           Commit en el que estaba la rama antes de lanzar el agente.
  CARPETA_GASTO      Donde están gasto.json y gasto-reparar.json (ver extraer-gasto.sh). Si uno falta, o
                     dice que está incompleto, ese gasto no se conoce y queda a null.
  SOLO_MD            La salida solo-md de subir-cambios.sh.
  COMPILAR, TESTS, TESTS_LENTOS, ARRANCAR, RESPONDE, E2E
                     Las salidas de resumen-comprobacion.sh. Vacías si el job comprobar no ha llegado a
                     ejecutarse.
  GH_TOKEN           Solo lo recibe git, y solo para bajar y subir la rama.
  GITHUB_SERVER_URL, GITHUB_REPOSITORY
                     Las pone GitHub.
"""

import base64
import json
import os
import subprocess
import sys
import tempfile

PLANES = os.path.join(os.path.dirname(os.path.realpath(__file__)), "..", "..", "skills", "global",
                      "do-plan", "planes.py")
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(PLANES))

import planes  # noqa: E402

INTENTOS = 5
GASTOS = {"aplicar": "gasto.json", "reparar": "gasto-reparar.json"}
# De los nombres de gasto.json a los del .aplicado.json.
CLAVES = {"inputTokens": "entrada", "outputTokens": "salida", "cacheReadInputTokens": "cache_leida",
          "cacheCreationInputTokens": "cache_escrita", "costUSD": "coste"}
TESTS = ("TESTS", "TESTS_LENTOS", "E2E")
COMPROBACIONES = ("COMPILAR", *TESTS, "ARRANCAR", "RESPONDE")
BOT = "github-actions[bot]"
CORREO = "41898282+github-actions[bot]@users.noreply.github.com"
NORMALES = ("100644", "100755")
CARPETA = "040000"


class Error(Exception):
    pass


class Repositorio:
    """Una copia sin ficheros de la rama de origin."""

    def __init__(self, carpeta, url, servidor, token):
        self.url = url
        self.entorno = {**{k: v for k, v in os.environ.items() if k != "GH_TOKEN"},
                        "GIT_DIR": os.path.join(carpeta, "git"),
                        "GIT_INDEX_FILE": os.path.join(carpeta, "indice"),
                        "GIT_LITERAL_PATHSPECS": "1", "GIT_TERMINAL_PROMPT": "0",
                        "GIT_AUTHOR_NAME": BOT, "GIT_AUTHOR_EMAIL": CORREO,
                        "GIT_COMMITTER_NAME": BOT, "GIT_COMMITTER_EMAIL": CORREO}
        self.credenciales = {}
        if token:
            clave = base64.b64encode(f"x-access-token:{token}".encode()).decode()
            # Por el entorno, para que no se vean en la lista de procesos.
            self.credenciales = {"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": f"http.{servidor}/.extraheader",
                                 "GIT_CONFIG_VALUE_0": f"AUTHORIZATION: basic {clave}"}
        self.git("init", "--quiet", "--bare")

    def lanzar(self, *args, entrada=None, red=False):
        entorno = {**self.entorno, **self.credenciales} if red else self.entorno
        return subprocess.run(["git", *args], input=entrada, capture_output=True, env=entorno)

    def git(self, *args, **opciones):
        r = self.lanzar(*args, **opciones)
        if r.returncode:
            raise Error(f"ha fallado git {args[0]}: {r.stderr.decode(errors='replace').strip()}")
        return r.stdout

    def punta(self, rama):
        """Baja la rama y devuelve su último commit."""
        self.git("fetch", "--quiet", "--no-tags", self.url, f"+refs/heads/{rama}:refs/heads/punta", red=True)
        return self.git("rev-parse", "refs/heads/punta").decode().strip()

    def leer(self, commit, ruta):
        """(modo, contenido) de un fichero, o None si no está. Da error si él o una de sus carpetas es un
        enlace o cualquier otra cosa."""
        partes = ruta.split("/")
        for i in range(1, len(partes) + 1):
            parcial = "/".join(partes[:i])
            entrada = self.git("ls-tree", "-z", commit, "--", parcial)
            if not entrada:
                return None
            modo, _, objeto = entrada.split(b"\t")[0].decode().split()
            if modo not in (NORMALES if i == len(partes) else (CARPETA,)):
                raise Error(f"{parcial} no es {'un fichero normal' if i == len(partes) else 'una carpeta'}")
        return modo, self.git("cat-file", "blob", objeto)

    def commit(self, padre, ficheros, mensaje):
        """Un commit sobre «padre» que solo cambia esos ficheros, {ruta: (modo, contenido)}."""
        self.git("read-tree", padre)
        for ruta, (modo, contenido) in ficheros.items():
            objeto = self.git("hash-object", "-w", "--stdin", entrada=contenido).decode().strip()
            self.git("update-index", "--add", "--cacheinfo", f"{modo},{objeto},{ruta}")
        arbol = self.git("write-tree").decode().strip()
        return self.git("commit-tree", arbol, "-p", padre, "-m", mensaje).decode().strip()

    def subir(self, commit, rama):
        """El motivo por el que no se ha podido subir, o None si ha ido bien. Nunca fuerza."""
        r = self.lanzar("push", "--quiet", self.url, f"{commit}:refs/heads/{rama}", red=True)
        return r.stderr.decode(errors="replace").strip() or "git push" if r.returncode else None


def gasto(tipo):
    """El gasto por modelo, como lo quiere planes.py, o None si no se conoce entero."""
    try:
        with open(os.path.join(os.environ["CARPETA_GASTO"], GASTOS[tipo]), encoding="utf-8") as f:
            datos = json.load(f)
    except FileNotFoundError:
        return None
    if not isinstance(datos, dict) or datos.get("incompleto") or not isinstance(datos.get("modelUsage"), dict):
        return None
    return {nombre: {nuestra: uso.get(suya) for suya, nuestra in CLAVES.items()}
            for nombre, uso in datos["modelUsage"].items()} or None


def tests():
    """Cómo han quedado los tests, según el job comprobar."""
    if os.environ.get("SOLO_MD") == "true":
        return "no hacen falta"
    # No se mira cómo ha acabado el job: también falla si no se ha podido preparar la máquina, y eso no dice
    # nada de los tests.
    if "mal" in [os.environ.get(paso) for paso in COMPROBACIONES]:
        return "fallan"
    # Sin justfile, o sin ninguna receta de test implementada, no se ha probado nada.
    return "pasan" if "bien" in [os.environ.get(paso) for paso in TESTS] else "sin comprobar"


def comprobar_ruta(repositorio, plan, base):
    """Da error si el plan no está dentro de la carpeta de planes que tenía el proyecto en SHA_BASE."""
    with tempfile.TemporaryDirectory() as raiz:
        config = repositorio.leer(base, planes.CONFIG)
        if config:
            escribir(os.path.join(raiz, planes.CONFIG), config[1])
        carpeta = planes.config("planes", raiz)
    if plan != os.path.normpath(plan) or ".." in plan.split("/") or not plan.startswith(carpeta + "/"):
        raise Error(f"el plan no está en la carpeta de planes, {carpeta}")


def escribir(ruta, contenido):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, "wb") as f:
        f.write(contenido)


def copiar(repositorio, commit, plan, raiz):
    """Deja en la carpeta el plan y sus .aplicado.json como están en el commit. Devuelve los que hay de
    estos, {ruta: (modo, contenido)}, y todas sus sesiones, las del temporal al final."""
    fichero = repositorio.leer(commit, plan)
    if fichero is None:
        return {}, []
    escribir(os.path.join(raiz, plan), fichero[1])
    temporal, definitivo = planes.rutas_aplicado(os.path.join(raiz, plan))
    copiados, sesiones = {}, []
    for ruta in (definitivo, temporal):
        relativa = os.path.relpath(ruta, raiz)
        fichero = repositorio.leer(commit, relativa)
        if fichero is not None:
            escribir(ruta, fichero[1])
            copiados[relativa] = fichero
            sesiones += planes.leer_aplicado(ruta)["sesiones"]
    return copiados, sesiones


def poner_datos(raiz, plan, tipo, datos):
    r = subprocess.run([sys.executable, "-I", "-B", PLANES, "sesion-datos", os.path.join(raiz, plan),
                        "--tipo", tipo], input=json.dumps(datos).encode(), capture_output=True, cwd=raiz,
                       env={k: v for k, v in os.environ.items() if k != "GH_TOKEN"})
    if r.returncode:
        # Solo la última línea: si es un error de Python, el motivo.
        raise Error("planes.py: " + r.stderr.decode(errors="replace").strip().split("\n")[-1])


def cambios(repositorio, punta, plan, de_antes, raiz):
    """Los .aplicado.json que cambian al poner los datos, {ruta: (modo, contenido)}."""
    copiados, sesiones = copiar(repositorio, punta, plan, raiz)
    for tipo in GASTOS:
        # sesion-datos cambia la última de su tipo: solo se le deja si es de esta ejecución. La cola por
        # rama no deja que haya otra de cloud a la vez.
        del_tipo = [s for s in sesiones if s.get("tipo", "aplicar") == tipo]
        if not del_tipo or del_tipo[-1].get("sitio") != "cloud" or del_tipo[-1].get("inicio") in de_antes:
            print(f"No hay ninguna sesión de {tipo} de esta ejecución.")
            continue
        datos = {"modelos": gasto(tipo)}
        if datos["modelos"] is None:
            print(f"No se conoce el gasto de {tipo}.")
        if tipo == "reparar":
            datos["tests"] = tests()
        poner_datos(raiz, plan, tipo, datos)
    cambiados = {}
    for ruta, (modo, antes) in copiados.items():
        with open(os.path.join(raiz, ruta), "rb") as f:
            ahora = f.read()
        if ahora != antes:
            cambiados[ruta] = (modo, ahora)
    return cambiados


def guardar(temporal):
    plan, rama, base = (os.environ[v] for v in ("PLAN", "RAMA", "SHA_BASE"))
    servidor = os.environ["GITHUB_SERVER_URL"]
    repositorio = Repositorio(temporal, f"{servidor}/{os.environ['GITHUB_REPOSITORY']}", servidor,
                              os.environ.get("GH_TOKEN"))
    punta = repositorio.punta(rama)
    comprobar_ruta(repositorio, plan, base)
    with tempfile.TemporaryDirectory(dir=temporal) as raiz:
        de_antes = [s.get("inicio") for s in copiar(repositorio, base, plan, raiz)[1]]

    for _ in range(INTENTOS):
        with tempfile.TemporaryDirectory(dir=temporal) as raiz:
            cambiados = cambios(repositorio, punta, plan, de_antes, raiz)
        if not cambiados:
            print("No hay nada que guardar.")
            return
        commit = repositorio.commit(punta, cambiados, "chore: Guardar el gasto y los tests del plan")
        motivo = repositorio.subir(commit, rama)
        if motivo is None:
            print("Guardado en " + ", ".join(cambiados))
            return
        # Solo se reintenta si la rama se ha movido entretanto.
        anterior, punta = punta, repositorio.punta(rama)
        if punta == anterior:
            break
        print("La rama se ha movido durante el push.")
    raise Error(f"no se ha podido hacer push: {motivo}")


def main():
    try:
        with tempfile.TemporaryDirectory() as temporal:
            guardar(temporal)
        return 0
    except SystemExit as e:  # Los errores de planes.py.
        motivo = str(e.code)
    except Error as e:
        motivo = str(e)
    except Exception as e:  # Un JSON o un gasto que no tienen la forma que toca.
        motivo = f"error inesperado ({type(e).__name__})"
    # En una sola línea, para que nada de fuera parezca una orden del workflow.
    motivo = " ".join(motivo.split())[:500].replace("%", "%25")
    print(f"::error::No se ha guardado el resultado en el .aplicado.json del plan: {motivo}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
