#!/usr/bin/env python3
"""Apoyo de /do-plan y /do-plan-aplicar: encuentra el último plan y su cadena.

Solo necesita python3, sin dependencias. Uso:

    python3 ~/.claude/skills/do-plan/planes.py hojas [carpeta]
    python3 ~/.claude/skills/do-plan/planes.py cadena <ruta-del-plan>
    python3 ~/.claude/skills/do-plan/planes.py carpetas
    python3 ~/.claude/skills/do-plan/planes.py nueva <slug>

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
  primer «# » del cuerpo o, si no hay, el nombre del fichero) y description. La carpeta (por defecto <planes>) puede ser la de todos los
  proyectos o la de uno solo.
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

Las carpetas antiguas, AAAA-MM-DD-slug, se siguen reconociendo.

sources es una lista YAML con un `resource` por entrada. Un resource sin «/»
inicial es relativo a la carpeta del fichero que lo contiene; con «/» inicial,
a la raíz del repositorio; con esquema (https:...) es una URL y no se sigue.

    sources:
      - resource: analisis.md
      - resource: /agents_wiki/front/bem/TEMA.md
"""
import json
import os
import re
import subprocess
import sys
from datetime import datetime

# Nombre de la carpeta de un proyecto: AAAAMMDD-HHMMSS-n-slug (o el antiguo AAAA-MM-DD-slug).
CARPETA = r"(\d{8}-\d{6}-\d+|\d{4}-\d{2}-\d{2})-[a-z0-9]+(-[a-z0-9]+)*"
PROYECTO = re.compile("^" + CARPETA + "$")
RAMA_ISSUE = re.compile(r"^issue_(\d+)_")
RESOURCE = re.compile(r"^\s*(?:-\s*)?resource\s*:\s*(.*)$")
URL = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:")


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
        return "\t".join([os.path.relpath(ruta), fecha, "", ""])
    fecha = datetime.fromtimestamp(os.path.getmtime(ruta)).strftime("%Y-%m-%d %H:%M")
    return "\t".join([os.path.relpath(ruta), fecha,
                      titulo(ruta), cabecera(ruta).get("description", "")])


def hojas(carpeta):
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
        resultado += [r for r in planes_raiz(p) if os.path.normpath(r) not in usados]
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
            print(f"Aviso: sources apunta a {os.path.relpath(r)}, que no existe",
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
    print(config("planes", raiz_repositorio()) + "/" + nombre)


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "hojas" and len(sys.argv) <= 3:
        raiz = raiz_repositorio()
        hojas(sys.argv[2] if len(sys.argv) == 3 else os.path.join(raiz, config("planes", raiz)))
    elif len(sys.argv) == 3 and sys.argv[1] == "cadena":
        cadena(sys.argv[2])
    elif len(sys.argv) == 2 and sys.argv[1] == "carpetas":
        raiz = raiz_repositorio()
        print(config("planes", raiz) + "\t" + config("wiki", raiz))
    elif len(sys.argv) == 3 and sys.argv[1] == "nueva":
        nueva(sys.argv[2])
    else:
        sys.exit(__doc__)
