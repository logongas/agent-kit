#!/usr/bin/env python3
"""Apoyo de /do-plan y /do-plan-aplicar: encuentra el último plan y su cadena.

Solo necesita python3, sin dependencias. Uso:

    python3 ~/.claude/skills/do-plan/planes.py hojas [--todas] [carpeta]
    python3 ~/.claude/skills/do-plan/planes.py cadena <ruta-del-plan>
    python3 ~/.claude/skills/do-plan/planes.py carpetas
    python3 ~/.claude/skills/do-plan/planes.py nueva <slug>
    python3 ~/.claude/skills/do-plan/planes.py sesion-inicio <ruta-del-plan> [--tipo aplicar|reparar]
    python3 ~/.claude/skills/do-plan/planes.py sesion-fin <ruta-del-plan> [--aplicado] [--tests <valor>]
    python3 ~/.claude/skills/do-plan/planes.py sesion-datos <ruta-del-plan> --tipo aplicar|reparar
    python3 ~/.claude/skills/do-plan/planes.py solo-md

La carpeta de los planes es la entrada «planes» del agents.config.json de la raíz
del repositorio (por defecto agents_plans), y la de la wiki, la entrada «wiki»
(por defecto agents_wiki). Estructura que entiende (ver SKILL.md de /do-plan):

    <planes>/AAAAMMDD-HHMMSS-n-slug/ <- carpeta del proyecto
    ├── especificacion.md            <- un plan por fichero, con cabecera YAML
    ├── diseno.md                       (description y, si parte de algo, sources)
    ├── diseno/
    │   └── diseno-api.md            <- anexo: nunca es candidato a último plan
    ├── tareas.md
    ├── tareas-001.md                <- partes de tareas.md: tampoco son planes
    └── tareas-002.md

Un .md directamente en la carpeta del proyecto es un plan, salvo que se llame
como otro plan seguido de un guion y tres cifras (tareas-001.md con tareas.md al lado): eso
es una parte de ese plan. Uno en una subcarpeta es un anexo. No hace falta
nada en la cabecera para distinguirlos.

- hojas: lista los planes que ningún otro nombra en su sources (las hojas),
  del modificado más recientemente al más antiguo. Una línea por hoja, con los
  campos separados por tabuladores: ruta, fecha de modificación, título (el
  primer «# » del cuerpo o, si no hay, el nombre del fichero) y description.
  La carpeta (por defecto <planes>) puede ser la de todos los proyectos o la de
  uno solo. Deja fuera los planes aplicados, los que tienen su X.aplicado.json
  (el definitivo; el temporal no cuenta), también con una carpeta; con --todas
  (antes o después de la carpeta) los incluye. Qué es una hoja no cambia: un
  plan aplicado sigue contando como nombrador de sus sources, así que si la
  hoja de un proyecto está aplicada, el proyecto no da ninguna hoja.
- cadena: lista el plan y todos sus antecesores siguiendo sources, del
  primero de la cadena al pedido, con el mismo formato. Tras cada plan salen
  sus partes (plan-001.md, plan-002.md...), en orden. Las rutas de sources
  que no existen se avisan por stderr y salen con «FALTA» en la fecha.
- carpetas: escribe las carpetas de los planes y de la wiki, relativas a la
  raíz del repositorio, separadas por un tabulador.
- nueva: escribe la ruta, relativa a la raíz del repositorio, de la carpeta de
  un proyecto nuevo: <planes>/AAAAMMDD-HHMMSS-n-slug, con la fecha y la hora
  de ahora. n es el número del issue si la rama actual es la de un issue
  (issue_nnn_..., la que crea /do-git-issue-create) y 0 si no.
- sesion-inicio: abre una sesión en el temporal del plan: de aplicarlo (por
  defecto) o, con --tipo reparar, de reparar los tests después.
- sesion-fin: cierra la última sesión del temporal; con --aplicado, además,
  deja el plan como aplicado (escribe el definitivo y borra el temporal), pero
  solo si no le queda ninguna tarea sin hacer; si no, dice cuáles quedan. Con
  --tests guarda en la sesión cómo han quedado los tests.
- sesion-datos: pone el gasto, los tests o los dos en la última sesión de un
  tipo, abierta o cerrada. Los lee de un JSON por la entrada estándar.
- solo-md: escribe «sí» si en el repositorio solo han cambiado ficheros .md (o
  no ha cambiado nada) y «no» si ha cambiado algo más. Mira todo el repositorio,
  también desde una subcarpeta: lo que está sin commitear (cambiado, borrado,
  renombrado o nuevo, sin lo que ignora git) y, con la variable
  AGENT_KIT_SHA_BASE, además lo que cambia entre ese commit y HEAD. En un
  renombrado cuentan los dos nombres. Los *.aplicado.json no cuentan, tampoco
  los temporales. Si git falla (no hay repositorio, el commit no existe), da
  error y no escribe nada.

Los subcomandos de sesión reciben la ruta de un plan (un .md de la raíz de la
carpeta de un proyecto que no es una parte); si no lo es, dan error. Para un
plan <carpeta>/X.md guardan sus sesiones en dos ficheros:

    <carpeta>/.X.aplicado.json   <- temporal: las sesiones mientras se aplica
    <carpeta>/X.aplicado.json    <- definitivo: el plan se aplicó bien

Los dos tienen el mismo formato (JSON con sangrado de 2 espacios). Las horas
van en ISO 8601 local con zona, sin microsegundos, y las duraciones en segundos
enteros. «duracion» de nivel superior solo está en el definitivo: es la suma
de las duraciones de las sesiones que no son null.

    {
      "sesiones": [
        {
          "tipo": "aplicar",
          "sitio": "sandbox",
          "inicio": "2026-12-29T18:00:00+01:00",
          "fin": "2026-12-29T18:42:00+01:00",
          "duracion": 2520,
          "modelos": {
            "claude-sonnet-5-6": {
              "entrada": 12000,
              "salida": 45000,
              "cache_leida": 2900000,
              "cache_escrita": 150000,
              "coste": 2.1
            }
          },
          "total": {"tokens": 3107000, "coste": 2.1},
          "tests": "pasan"
        }
      ],
      "duracion": 2520
    }

- tipo: aplicar o reparar. Las sesiones antiguas no lo tienen: son de aplicar.
- sitio: local, sandbox o cloud. Sale de la variable AGENT_KIT_SITIO (sandbox o
  cloud); sin ella, local.
- modelos: los tokens y el coste (en dólares) de cada modelo, con su nombre
  completo. total: la suma de todos. Lo que no se sabe es null, nunca 0, y un
  total al que le falta algún sumando también es null.
- aproximado: true si el gasto lo ha calculado sesion-fin en local, a partir de
  los .jsonl de Claude Code (ver tokens.py). Va sin coste.
- tests: pasan, fallan, sin comprobar (no hay justfile) o no hacen falta (solo
  han cambiado .md). Solo está si se ha dado.

sesion-inicio lee el temporal (si no hay, empieza sin sesiones), añade una
sesión con el inicio de ahora y fin y duracion a null, y lo escribe. Una sesión
anterior con fin null (se cortó) se deja como está: no se le inventa un fin. No
toca el definitivo. sesion-fin pone el fin de ahora y la duración a la última
sesión del temporal; si no hay temporal o ya está cerrada, da error. Si la
sesión no tiene modelos, en local los calcula con la sesión de Claude Code de
CLAUDE_CODE_SESSION_ID; en el sandbox y en la nube, o si no se puede, modelos y
total quedan a null (en esos sitios los pone después quien lanza el agente).

Con --aplicado, sesion-fin mira además las tareas del plan y de todas sus
partes: las líneas «- [ ] ...» sin sangrar y fuera de los bloques de código. Si
alguna no está hecha (✅ o x), la sesión se cierra en el temporal, el plan no
queda aplicado y se escriben las que quedan; no es un error (sale con 0). Si
están todas hechas, o el plan no tiene tareas, añade las sesiones del temporal a
las del definitivo (si ya había uno), calcula la duracion total, escribe el
definitivo y borra el temporal.

sesion-datos lee {"modelos": {...}, "tests": "..."}, con una de las dos claves o
las dos, y calcula el total. Si pone modelos, quita aproximado. Busca la última sesión del tipo en el temporal y,
si allí no hay ninguna, en el definitivo; si tampoco, da error.

Las carpetas antiguas, AAAA-MM-DD-slug, se siguen reconociendo.

sources es una lista YAML con un `resource` por entrada. Un resource sin «/»
inicial es relativo a la carpeta del fichero que lo contiene; con «/» inicial,
a la raíz del repositorio; con esquema (https:...) es una URL y no se sigue.

    sources:
      - resource: analisis.md
      - resource: /agents_wiki/front/bem/TEMA.md
"""
import argparse
import importlib.util
import json
import os
import re
import subprocess
import sys
from datetime import datetime

# Salida en UTF-8 y con \n en cualquier sistema (en Windows sería la página de códigos local y \r\n).
for _flujo in (sys.stdout, sys.stderr):
    if hasattr(_flujo, "reconfigure"):
        _flujo.reconfigure(encoding="utf-8", newline="\n")

# Nombre de la carpeta de un proyecto: AAAAMMDD-HHMMSS-n-slug (o el antiguo AAAA-MM-DD-slug).
CARPETA = r"(\d{8}-\d{6}-\d+|\d{4}-\d{2}-\d{2})-[a-z0-9]+(-[a-z0-9]+)*"
PROYECTO = re.compile("^" + CARPETA + "$")
RAMA_ISSUE = re.compile(r"^issue_(\d+)_")
RESOURCE = re.compile(r"^\s*(?:-\s*)?resource\s*:\s*(.*)$")
URL = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:")


def rel(ruta):
    """La ruta relativa a la carpeta actual, siempre con «/». Si no se puede (otra
    unidad en Windows), la ruta tal cual."""
    try:
        ruta = os.path.relpath(ruta)
    except ValueError:
        pass
    return ruta.replace(os.sep, "/")


def sin_comillas(valor):
    valor = valor.strip()
    if len(valor) >= 2 and valor[0] == valor[-1] and valor[0] in "\"'":
        valor = valor[1:-1]
    return valor


def cabecera(ruta):
    """Devuelve el diccionario de la cabecera YAML: las claves simples y, en
    «sources», la lista de los resource de sus entradas."""
    try:
        with open(ruta, encoding="utf-8") as f:
            lineas = f.read().splitlines()
    except OSError:
        lineas = []
    datos = {"sources": []}
    if not lineas or lineas[0].strip() != "---":
        return datos
    clave = None
    for linea in lineas[1:]:
        if linea.strip() == "---":
            break
        m = re.match(r"^([A-Za-z_][\w-]*)\s*:\s*(.*)$", linea)
        if m:
            clave = m.group(1)
            if clave != "sources":
                datos[clave] = sin_comillas(m.group(2))
        elif clave == "sources":
            m = RESOURCE.match(linea)
            if m and sin_comillas(m.group(1)):
                datos["sources"].append(sin_comillas(m.group(1)))
    return datos


CONFIG = "agents.config.json"
POR_DEFECTO = {"planes": "agents_plans", "wiki": "agents_wiki"}


def raiz_repositorio(desde=None):
    """La raíz del repositorio: la primera carpeta, subiendo desde «desde» (por
    defecto la actual), que tiene agents.config.json o .git. Si no hay ninguna,
    la carpeta actual."""
    actual = os.path.abspath(desde or os.getcwd())
    while True:
        if os.path.isfile(os.path.join(actual, CONFIG)) or os.path.exists(os.path.join(actual, ".git")):
            return actual
        if actual == os.path.dirname(actual):
            return os.getcwd()
        actual = os.path.dirname(actual)


def config(clave, raiz):
    """El valor de texto de «clave» en el agents.config.json de «raiz», o el de
    POR_DEFECTO si el fichero o la clave no existen."""
    try:
        with open(os.path.join(raiz, CONFIG), encoding="utf-8") as f:
            datos = json.load(f)
    except (OSError, ValueError):
        datos = {}
    valor = datos.get(clave) if isinstance(datos, dict) else None
    valor = valor.strip().strip("/") if isinstance(valor, str) else ""
    return valor or POR_DEFECTO[clave]


def sources(ruta, raiz):
    """Rutas absolutas de los ficheros que nombra el sources de un fichero."""
    rutas = []
    for ref in cabecera(ruta).get("sources", []):
        if URL.match(ref):
            continue
        base = raiz if ref.startswith("/") else os.path.dirname(os.path.abspath(ruta))
        rutas.append(os.path.normpath(os.path.join(base, ref.lstrip("/"))))
    return rutas


def carpeta_proyecto(ruta):
    """La carpeta AAAAMMDD-HHMMSS-n-slug que contiene el fichero (o su carpeta)."""
    d = os.path.dirname(os.path.abspath(ruta))
    actual = d
    while actual != os.path.dirname(actual):
        if PROYECTO.match(os.path.basename(actual)):
            return actual
        actual = os.path.dirname(actual)
    return d


PARTE = re.compile(r"^(.+)-\d{3}\.md$")


def es_parte(ruta):
    """Si el fichero es una parte de un plan: se llama como un plan de su misma
    carpeta seguido de un guion y tres cifras (tareas-001.md junto a tareas.md)."""
    m = PARTE.match(os.path.basename(ruta))
    return bool(m) and os.path.isfile(os.path.join(os.path.dirname(ruta), m.group(1) + ".md"))


def partes(ruta):
    """Las partes de un plan (plan-001.md, plan-002.md...), en orden."""
    carpeta = os.path.dirname(os.path.abspath(ruta))
    base = os.path.splitext(os.path.basename(ruta))[0]
    patron = re.compile(re.escape(base) + r"-\d{3}\.md$")
    return [os.path.join(carpeta, n) for n in sorted(os.listdir(carpeta))
            if patron.match(n) and os.path.isfile(os.path.join(carpeta, n))]


# Una tarea: «- [ ] título», sin sangrar (lo sangrado es la explicación de la tarea).
TAREA = re.compile(r"^- \[([ x✅❌])\]\s+(.*)")
# El principio o el final de un bloque de código, también sangrado.
VALLA = re.compile(r"^\s*(`{3,}(?!.*`)|~{3,})\s*(.*)")


def tareas_sin_hacer(plan):
    """Las tareas del plan y de sus partes que no están en ✅ ni en x: una lista
    de (fichero, marca, título)."""
    resultado = []
    for ruta in [plan] + partes(plan):
        with open(ruta, encoding="utf-8", errors="replace") as f:
            lineas = f.read().splitlines()
        valla = None
        for linea_md in lineas:
            m = VALLA.match(linea_md)
            if valla:
                if m and m.group(1).startswith(valla) and not m.group(2):
                    valla = None
                continue
            if m:
                valla = m.group(1)
                continue
            m = TAREA.match(linea_md)
            if m and m.group(1) not in "x✅":
                resultado.append((ruta, m.group(1), m.group(2)))
    return resultado


def planes_raiz(proyecto):
    """Los planes del proyecto: los .md de su raíz que no son partes de otro
    (los de las subcarpetas son anexos)."""
    return [r for r in (os.path.join(proyecto, n) for n in sorted(os.listdir(proyecto)))
            if r.endswith(".md") and os.path.isfile(r) and not es_parte(r)]


def titulo(ruta):
    """El primer encabezado «# » del cuerpo (tras la cabecera YAML) o, si no
    hay, el nombre del fichero sin .md."""
    try:
        with open(ruta, encoding="utf-8") as f:
            lineas = f.read().splitlines()
    except OSError:
        lineas = []
    inicio = 0
    if lineas and lineas[0].strip() == "---":
        for i, l in enumerate(lineas[1:], 1):
            if l.strip() == "---":
                inicio = i + 1
                break
    for l in lineas[inicio:]:
        m = re.match(r"^#\s+(.*?)\s*#*\s*$", l)
        if m and m.group(1):
            return m.group(1)
    return os.path.splitext(os.path.basename(ruta))[0]


def nombrados(proyecto):
    """Rutas absolutas que nombra algún sources del proyecto (planes y anexos)."""
    usados = set()
    for carpeta, _, ficheros in os.walk(proyecto):
        for n in ficheros:
            if n.endswith(".md"):
                usados.update(sources(os.path.join(carpeta, n), raiz_repositorio(proyecto)))
    return usados


def linea(ruta, fecha=None):
    if fecha is not None:
        return "\t".join([rel(ruta), fecha, "", ""])
    fecha = datetime.fromtimestamp(os.path.getmtime(ruta)).strftime("%Y-%m-%d %H:%M")
    return "\t".join([rel(ruta), fecha,
                      titulo(ruta), cabecera(ruta).get("description", "")])


def aplicado(ruta):
    """Si el plan <carpeta>/X.md tiene su X.aplicado.json (el definitivo; el
    temporal no cuenta)."""
    return os.path.isfile(os.path.splitext(ruta)[0] + ".aplicado.json")


def hojas(carpeta, todas=False):
    carpeta = os.path.abspath(carpeta)
    if not os.path.isdir(carpeta):
        sys.exit(f"No existe la carpeta {carpeta}")
    if PROYECTO.match(os.path.basename(carpeta)):
        proyectos = [carpeta]
    else:
        proyectos = [os.path.join(carpeta, n) for n in os.listdir(carpeta)
                     if os.path.isdir(os.path.join(carpeta, n))]
    resultado = []
    for p in proyectos:
        usados = nombrados(p)
        resultado += [r for r in planes_raiz(p) if os.path.normpath(r) not in usados
                      and (todas or not aplicado(r))]
    resultado.sort(key=os.path.getmtime, reverse=True)
    for r in resultado:
        print(linea(r))


def cadena(ruta):
    if not os.path.isfile(ruta):
        sys.exit(f"No existe el plan {ruta}")
    raiz = raiz_repositorio(carpeta_proyecto(ruta))
    orden, vistos = [], set()

    def visitar(r):
        r = os.path.normpath(os.path.abspath(r))
        if r in vistos:
            return
        vistos.add(r)
        if not os.path.isfile(r):
            print(f"Aviso: sources apunta a {rel(r)}, que no existe",
                  file=sys.stderr)
            orden.append((r, "FALTA"))
            return
        for ref in sources(r, raiz):
            visitar(ref)
        orden.append((r, None))
        if not es_parte(r):
            for p in partes(r):
                if os.path.normpath(p) not in vistos:
                    vistos.add(os.path.normpath(p))
                    orden.append((p, None))

    visitar(ruta)
    for r, fecha in orden:
        print(linea(r, fecha))


def numero_issue():
    """El número del issue de la rama actual (issue_nnn_...) o 0."""
    try:
        rama = subprocess.run(["git", "branch", "--show-current"], capture_output=True,
                              text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return 0
    m = RAMA_ISSUE.match(rama)
    return int(m.group(1)) if m else 0


def nueva(slug):
    nombre = f"{datetime.now():%Y%m%d-%H%M%S}-{numero_issue()}-{slug}"
    if not PROYECTO.match(nombre):
        sys.exit(f"Slug no válido: {slug} (minúsculas, cifras y guiones, sin tildes)")
    print(config("planes", raiz_repositorio()).replace(os.sep, "/") + "/" + nombre)


def rutas_aplicado(ruta):
    """Valida que «ruta» es un plan y devuelve (temporal, definitivo): los
    ficheros .X.aplicado.json y X.aplicado.json junto a <carpeta>/X.md."""
    if not os.path.isfile(ruta):
        sys.exit(f"No existe el plan {ruta}")
    ruta = os.path.abspath(ruta)
    carpeta, nombre = os.path.split(ruta)
    if not nombre.endswith(".md") or not PROYECTO.match(os.path.basename(carpeta)) or es_parte(ruta):
        sys.exit(f"{rel(ruta)} no es un plan (un .md de la raíz de la carpeta de un "
                 "proyecto que no es una parte)")
    base = nombre[:-len(".md")]
    return (os.path.join(carpeta, f".{base}.aplicado.json"),
            os.path.join(carpeta, f"{base}.aplicado.json"))


TIPOS = ("aplicar", "reparar")
SITIOS = ("local", "sandbox", "cloud")
TESTS = ("pasan", "fallan", "sin comprobar", "no hacen falta")
TOKENS = ("entrada", "salida", "cache_leida", "cache_escrita")


def leer_aplicado(fichero):
    """El JSON de aplicado, o uno sin sesiones si el fichero no existe."""
    if not os.path.isfile(fichero):
        return {"sesiones": []}
    try:
        with open(fichero, encoding="utf-8") as f:
            datos = json.load(f)
        if not isinstance(datos["sesiones"], list) or not all(isinstance(s, dict) for s in datos["sesiones"]):
            raise ValueError("«sesiones» no es una lista de objetos")
        return datos
    except (OSError, ValueError, KeyError, TypeError) as e:
        sys.exit(f"No se puede leer {rel(fichero)}: {e}")


def escribir_json(fichero, datos):
    with open(fichero, "w", encoding="utf-8", newline="\n") as f:
        json.dump(datos, f, indent=2, ensure_ascii=False)
        f.write("\n")


def ahora():
    return datetime.now().astimezone().replace(microsecond=0)


def sitio_actual():
    """Dónde se está ejecutando: AGENT_KIT_SITIO o, sin ella, local."""
    sitio = os.environ.get("AGENT_KIT_SITIO") or "local"
    if sitio not in SITIOS:
        sys.exit(f"AGENT_KIT_SITIO no válida: {sitio} (sandbox o cloud)")
    return sitio


def sesion_inicio(ruta, tipo):
    temporal, _ = rutas_aplicado(ruta)
    sesiones = leer_aplicado(temporal)["sesiones"]
    sesiones.append({"tipo": tipo, "sitio": sitio_actual(),
                     "inicio": ahora().isoformat(), "fin": None, "duracion": None})
    escribir_json(temporal, {"sesiones": sesiones})


def tokens_locales(inicio, fin):
    """El gasto por modelo de la sesión de Claude Code entre las dos horas, o None si
    no se puede saber: un fallo aquí no puede impedir que se cierre la sesión."""
    id_sesion = os.environ.get("CLAUDE_CODE_SESSION_ID")
    if not id_sesion:
        return None
    try:
        # Por su ruta: con python -I la carpeta de este fichero no está en sys.path, y
        # así tampoco se importa otro módulo que se llame igual.
        ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tokens.py")
        spec = importlib.util.spec_from_file_location("tokens", ruta)
        tokens = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(tokens)
        return tokens.modelos(id_sesion, inicio, fin)
    except Exception as e:
        print(f"Aviso: no se han podido calcular los tokens: {e!r}", file=sys.stderr)
        return None


def sesion_fin(ruta, aplicado, tests):
    temporal, definitivo = rutas_aplicado(ruta)
    sesiones = leer_aplicado(temporal)["sesiones"]
    if not sesiones or sesiones[-1].get("fin") is not None:
        sys.exit(f"No hay ninguna sesión abierta de {rel(ruta)}")
    sesion = sesiones[-1]
    fin = ahora()
    inicio = datetime.fromisoformat(sesion["inicio"])
    sesion["fin"] = fin.isoformat()
    sesion["duracion"] = max(0, int((fin - inicio).total_seconds()))
    if "modelos" not in sesion:
        local = sesion.get("sitio", "local") == "local"
        poner_modelos(sesion, tokens_locales(inicio, fin) if local else None)
        if sesion["modelos"]:
            sesion["aproximado"] = True
    if tests:
        sesion["tests"] = tests
    pendientes = tareas_sin_hacer(ruta) if aplicado else []
    if not aplicado or pendientes:
        escribir_json(temporal, {"sesiones": sesiones})
        if pendientes:
            print(f"El plan {rel(ruta)} no queda aplicado. Tareas sin hacer:")
            for fichero, marca, texto in pendientes:
                print(f"- [{marca}] {texto} ({os.path.basename(fichero)})")
        return
    todas = leer_aplicado(definitivo)["sesiones"] + sesiones
    escribir_json(definitivo, {"sesiones": todas,
                               "duracion": sum(s["duracion"] for s in todas
                                               if s.get("duracion") is not None)})
    os.remove(temporal)
    print(f"El plan {rel(ruta)} queda aplicado")


def suma(valores):
    """La suma, o None si falta alguno: no se sabe el total."""
    valores = list(valores)
    return None if None in valores else sum(valores)


def poner_modelos(sesion, modelos):
    """Pone en la sesión el gasto por modelo y su total. Sin ningún modelo no se
    sabe el gasto: los dos quedan a None."""
    if not modelos:
        sesion["modelos"] = sesion["total"] = None
        return
    sesion["modelos"] = {nombre: {c: gasto.get(c) for c in TOKENS + ("coste",)}
                         for nombre, gasto in modelos.items()}
    gastos = sesion["modelos"].values()
    coste = suma(g["coste"] for g in gastos)
    sesion["total"] = {"tokens": suma(g[c] for g in gastos for c in TOKENS),
                       # Sin los decimales de más que deja sumar en coma flotante.
                       "coste": None if coste is None else round(coste, 6)}


def comprobar_datos(datos):
    """Acaba con un error si el JSON de sesion-datos no tiene la forma que toca."""
    if not isinstance(datos, dict) or not datos or set(datos) - {"modelos", "tests"}:
        sys.exit("El JSON tiene que ser un objeto con «modelos», «tests» o los dos")
    if datos.get("tests") not in TESTS + (None,):
        sys.exit(f"«tests» no válido: {datos['tests']} ({', '.join(TESTS)})")
    modelos = datos.get("modelos")
    if modelos is not None and not isinstance(modelos, dict):
        sys.exit("«modelos» tiene que ser un objeto con el gasto de cada modelo")
    for nombre, gasto in (modelos or {}).items():
        if not isinstance(gasto, dict) or set(gasto) - set(TOKENS + ("coste",)):
            sys.exit(f"El gasto de {nombre} solo puede tener {', '.join(TOKENS)} y coste")
        for clave, valor in gasto.items():
            tipos = (int, float) if clave == "coste" else (int,)
            if valor is not None and (type(valor) not in tipos or not valor >= 0):
                sys.exit(f"«{clave}» de {nombre} no válido: {valor}")


def sesion_datos(ruta, tipo):
    ficheros = rutas_aplicado(ruta)
    try:
        datos = json.loads(sys.stdin.buffer.read())
    except ValueError as e:
        sys.exit(f"La entrada no es un JSON válido: {e}")
    comprobar_datos(datos)
    for fichero in ficheros:
        contenido = leer_aplicado(fichero)
        sesiones = [s for s in contenido["sesiones"] if s.get("tipo", "aplicar") == tipo]
        if sesiones:
            if "modelos" in datos:
                poner_modelos(sesiones[-1], datos["modelos"])
                sesiones[-1].pop("aproximado", None)
            if "tests" in datos:
                sesiones[-1]["tests"] = datos["tests"]
            escribir_json(fichero, contenido)
            return
    sys.exit(f"No hay ninguna sesión de tipo {tipo} de {rel(ruta)}")


def git_nombres(*args):
    """Lo que escribe una orden de git que separa los nombres por nulos."""
    try:
        r = subprocess.run(["git", "--no-optional-locks", *args], capture_output=True)
    except OSError as e:
        sys.exit(f"No se puede lanzar git: {e}")
    if r.returncode:
        sys.exit(f"Ha fallado git {args[0]}: {os.fsdecode(r.stderr).strip()}")
    return [os.fsdecode(n) for n in r.stdout.split(b"\0") if n]


def cambios_sin_commitear():
    """Los ficheros cambiados y los nuevos que no ignora git, de todo el repositorio."""
    # Cada entrada es «XY nombre». Con --no-renames, un renombrado son dos entradas.
    return [e[3:] for e in git_nombres("status", "--porcelain", "-z", "--no-renames",
                                       "--untracked-files=all")]


def cambios_entre(desde, hasta):
    """Los ficheros distintos entre dos commits, de todo el repositorio."""
    return git_nombres("diff", "--name-only", "-z", "--no-renames", "--no-relative",
                       desde, hasta, "--")


def solo_md(ficheros):
    """La regla: si todos son .md, sin contar los *.aplicado.json, que los escribe
    el propio proceso de aplicar un plan."""
    return all(f.endswith((".md", ".aplicado.json")) for f in ficheros)


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    ordenes = parser.add_subparsers(dest="orden", metavar="orden", required=True)
    p = ordenes.add_parser("hojas")
    p.add_argument("carpeta", nargs="?")
    p.add_argument("--todas", action="store_true")
    p = ordenes.add_parser("cadena")
    p.add_argument("plan")
    ordenes.add_parser("carpetas")
    p = ordenes.add_parser("nueva")
    p.add_argument("slug")
    p = ordenes.add_parser("sesion-inicio")
    p.add_argument("plan")
    p.add_argument("--tipo", choices=TIPOS, default="aplicar")
    p = ordenes.add_parser("sesion-fin")
    p.add_argument("plan")
    p.add_argument("--aplicado", action="store_true")
    p.add_argument("--tests", choices=TESTS)
    p = ordenes.add_parser("sesion-datos")
    p.add_argument("plan")
    p.add_argument("--tipo", choices=TIPOS, required=True)
    ordenes.add_parser("solo-md")
    args = parser.parse_args()

    raiz = raiz_repositorio()
    if args.orden == "hojas":
        hojas(args.carpeta or os.path.join(raiz, config("planes", raiz)), args.todas)
    elif args.orden == "cadena":
        cadena(args.plan)
    elif args.orden == "carpetas":
        print((config("planes", raiz) + "\t" + config("wiki", raiz)).replace(os.sep, "/"))
    elif args.orden == "nueva":
        nueva(args.slug)
    elif args.orden == "sesion-inicio":
        sesion_inicio(args.plan, args.tipo)
    elif args.orden == "sesion-fin":
        sesion_fin(args.plan, args.aplicado, args.tests)
    elif args.orden == "sesion-datos":
        sesion_datos(args.plan, args.tipo)
    elif args.orden == "solo-md":
        ficheros = cambios_sin_commitear()
        base = os.environ.get("AGENT_KIT_SHA_BASE")
        if base:
            ficheros += cambios_entre(base, "HEAD")
        print("sí" if solo_md(ficheros) else "no")


if __name__ == "__main__":
    main()
