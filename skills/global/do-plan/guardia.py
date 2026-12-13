#!/usr/bin/env python3
"""Hook PreToolUse de la skill /do-plan: vigila que no se modifique el proyecto mientras se planifica.

Lo lanza Claude Code solo, desde el frontmatter de SKILL.md, mientras la skill
está activa. Recibe por stdin el JSON de la llamada a la herramienta. Solo
protege el repositorio del proyecto: investigar puede hacer lo que quiera fuera
de él (carpetas temporales, máquinas virtuales, contenedores...). Es una red,
no un muro: lo que toca el repositorio no se deniega, se **pregunta** al usuario
(JSON con permissionDecision «ask» por stdout y código 0). Solo se deniega
(código 2, con el motivo en stderr) lo que el proyecto prohíbe. Con 0 y sin
salida, la llamada pasa. Solo necesita python, sin dependencias. Lo lanza
guardia.sh, que elige el python (python3, python o py) y, si no hay ninguno,
bloquea con el código 2.

- Edit, Write, NotebookEdit: preguntan si el fichero está dentro del repositorio,
  salvo los planes (<planes>/AAAAMMDD-HHMMSS-n-slug/*.md) y sus anexos
  (<planes>/AAAAMMDD-HHMMSS-n-slug/<plan>/...). <planes> es la entrada «planes»
  del agents.config.json de la raíz del repositorio (por defecto agents_plans).
- PowerShell: pregunta (no se puede comprobar; en Windows se lee con Bash).
- Bash: pregunta cuando una orden que escribe (rm, mv, cp, mkdir, touch, tee,
  sed -i, una redirección...) toca una ruta del repositorio, o cuando una orden
  de git que modifica o de instalación de paquetes se lanza desde él. Las rutas
  relativas se resuelven desde el cwd de la llamada, así que trabajar desde otra
  carpeta no pregunta. Las órdenes de máquinas virtuales y contenedores (sbx,
  docker, podman...) solo preguntan si nombran una ruta del repositorio (por
  ejemplo, al montarlo con «-v .:/w»). Se deniegan las que casen con alguna
  expresión regular de $CLAUDE_PROJECT_DIR/.claude/do-plan-prohibido.txt (una
  por línea; las líneas vacías y las que empiezan por # se ignoran). Ahí pone
  cada proyecto lo suyo, como los métodos de una API que escriben.
"""
import io
import json
import os
import re
import shlex
import sys

from planes import CARPETA, config, raiz_repositorio

PLAN = re.compile(CARPETA + r"/"
                  r"([A-Za-z0-9-]+\.md|[a-z0-9-]+/[^\0]+)$")

# Órdenes que escriben en las rutas que reciben.
VERBOS_ESCRIBE = {"rm", "rmdir", "mv", "cp", "touch", "mkdir", "ln", "chmod", "chown", "truncate", "dd",
                  "install", "rsync", "shred", "unlink", "patch", "sed", "perl", "tee"}
BASH_ESCRIBE = re.compile(r"(^|[\s;&|(`'\"])(" + "|".join(sorted(VERBOS_ESCRIBE - {"sed", "perl"})) + r")\s"
                          r"|\b(sed|perl)\s+(-[a-zA-Z]*\s+)*-[a-zA-Z]*i")

# Órdenes que modifican el repositorio o el proyecto si se lanzan desde él.
BASH_PREGUNTA = [
    (r"\bgit\s+(-C\s+\S+\s+)?(add|commit|push|pull|reset|checkout|switch|restore|stash|rebase|merge|"
     r"cherry-pick|revert|clean|rm|mv|tag|branch\s+-[dDmM]|init|clone|worktree|apply|am|config)\b",
     "orden de git que modifica el repositorio"),
    (r"\b(npm|pnpm|yarn|pip|pip3|uv|apt|apt-get|cargo|gem)\s+(install|add|remove|uninstall|update|upgrade)\b",
     "instalación o desinstalación de paquetes"),
]

# Programas que lanzan máquinas virtuales o contenedores: lo que hagan, lo hacen dentro de ellos.
EJECUTORES = {"sbx", "docker", "podman", "multipass", "vagrant", "limactl"}
OPERADORES = {";", "&&", "||", "|", "&", "\n"}

REDIRECCION = re.compile(r"(?<![<>=-])\d*(>>?|>\|)\s*(&?[^\s;|&)]*)")


RAIZ = raiz_repositorio(os.environ.get("CLAUDE_PROJECT_DIR") or None)
PLANES = config("planes", RAIZ)


def es_plan(ruta, raiz=None, planes=None):
    """Si la ruta (absoluta o relativa a la raíz) es un plan o un anexo de <planes>.
    Vale con «/» y con «\\» (Windows): todo se normaliza a «/» antes de comprobar."""
    raiz = RAIZ if raiz is None else raiz
    planes = PLANES if planes is None else planes
    if not ruta:
        return False
    ruta = ruta.replace("\\", "/")
    raiz = raiz.replace("\\", "/")
    if "/../" in ruta or ruta.endswith("/..") or ruta.startswith("../") or ruta == "..":
        return False
    try:
        relativa = os.path.relpath(os.path.normpath(os.path.join(raiz, ruta)), raiz)
    except ValueError:  # otra unidad
        return False
    relativa = relativa.replace("\\", "/")
    prefijo = planes.replace("\\", "/") + "/"
    return relativa.startswith(prefijo) and bool(PLAN.fullmatch(relativa[len(prefijo):]))


def en_repositorio(ruta, cwd, raiz=None):
    """Si la ruta (absoluta, o relativa al cwd) está dentro del repositorio. Si no se puede resolver, sí."""
    raiz = os.path.realpath(RAIZ if raiz is None else raiz)
    if not ruta or "\0" in ruta:
        return True
    try:
        real = os.path.realpath(os.path.join(cwd, os.path.expanduser(ruta)))
    except (UnicodeError, OSError, ValueError):
        return True
    return real == raiz or real.startswith(raiz + os.sep)


def segmentos(orden):
    """Las órdenes simples de una línea de Bash, como listas de palabras (separadas por ; && || |).
    None si no se puede partir."""
    try:
        palabras = shlex.split(orden, posix=True)
    except ValueError:
        return None
    resultado, actual = [], []
    for p in palabras:
        if p in OPERADORES:
            resultado.append(actual)
            actual = []
        else:
            actual.append(p)
    resultado.append(actual)
    return [s for s in resultado if s]


def programa(palabras):
    """El programa de una orden simple, sin sudo, time ni env."""
    palabras = list(palabras)
    while palabras and (palabras[0] in ("sudo", "time", "env", "nohup") or "=" in palabras[0].split("/")[0]):
        palabras.pop(0)
    return (os.path.basename(palabras[0]) if palabras else ""), palabras[1:]


def explicita(palabra):
    """Si la palabra parece una ruta (lleva «/», «.» o «~»), y no un nombre suelto de la orden."""
    return "/" in palabra or palabra.startswith((".", "~"))


def toca_el_repositorio(orden, cwd):
    """El motivo si la orden de Bash toca el repositorio, y None si no."""
    partes = segmentos(orden)
    dentro_cwd = en_repositorio(".", cwd)
    if partes is None:
        return "no se puede analizar la orden" if dentro_cwd and (BASH_ESCRIBE.search(orden)) else None
    for parte in partes:
        nombre, resto = programa(parte)
        opciones = [p for p in resto if not p.startswith(("-", "+"))]
        texto = " ".join(parte)
        if nombre in EJECUTORES:
            # lo que hagan es dentro de la máquina; solo importa lo que monten o copien del repositorio
            if any(explicita(p) and en_repositorio(p.split(":")[0] or ".", cwd) for p in opciones):
                return f"{nombre} usa una ruta del repositorio (¿lo monta en la máquina?)"
        elif nombre in VERBOS_ESCRIBE and BASH_ESCRIBE.search(texto):
            if any(en_repositorio(p, cwd) for p in opciones if (explicita(p) or dentro_cwd)):
                return f"{nombre} escribe en el repositorio"
        elif dentro_cwd and BASH_ESCRIBE.search(texto):
            return "una orden que escribe ficheros se lanza desde el repositorio"
        if dentro_cwd:
            for patron, motivo in BASH_PREGUNTA:
                if re.search(patron, texto):
                    return motivo
    for m in REDIRECCION.finditer(orden):
        destino = m.group(2).strip("\"'")
        if destino.startswith("&") or destino.lower() in ("/dev/null", "nul"):
            continue
        if en_repositorio(destino, cwd):
            return f"redirección a fichero del repositorio ({m.group(0).strip()})"
    return None


def respuesta(decision, motivo):
    if decision == "deny":
        if hasattr(sys.stderr, "reconfigure"):
            sys.stderr.reconfigure(encoding="utf-8")
        print(f"/do-plan: {motivo}.", file=sys.stderr)
        sys.exit(2)
    # «ask»: Claude Code pregunta al usuario si se hace (el JSON va en ASCII, vale con cualquier codificación)
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse",
        "permissionDecision": "ask",
        "permissionDecisionReason":
            f"/do-plan planifica sin modificar el proyecto: {motivo}. En el repositorio solo se escribe sin preguntar "
            f"en los planes de {PLANES}/AAAAMMDD-HHMMSS-n-slug/; fuera de él se puede probar lo que haga falta.",
    }}))
    sys.exit(0)


def denegar(motivo):
    respuesta("deny", motivo)


def preguntar(motivo):
    respuesta("ask", motivo)


def prohibidos_del_proyecto():
    ruta = os.path.join(os.environ.get("CLAUDE_PROJECT_DIR", "."), ".claude", "do-plan-prohibido.txt")
    try:
        with open(ruta, encoding="utf-8") as f:
            lineas = [l.strip() for l in f]
    except FileNotFoundError:
        return []
    return [(l, f"orden prohibida por .claude/do-plan-prohibido.txt ({l})")
            for l in lineas if l and not l.startswith("#")]


def main():
    try:
        datos = json.load(io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8"))
    except ValueError:
        denegar("no se entiende la llamada a la herramienta (el JSON de entrada no es válido)")
    herramienta = datos.get("tool_name", "")
    entrada = datos.get("tool_input", {}) or {}
    cwd = datos.get("cwd") or os.getcwd()

    if herramienta in ("Edit", "Write", "NotebookEdit"):
        ruta = entrada.get("notebook_path" if herramienta == "NotebookEdit" else "file_path", "")
        if not es_plan(ruta) and en_repositorio(ruta, cwd):
            preguntar(f"{herramienta} sobre {ruta or '(sin ruta)'}")
    elif herramienta == "PowerShell":
        preguntar("PowerShell no se puede comprobar; para leer usa la herramienta Bash (Git Bash)")
    elif herramienta == "Bash":
        orden = entrada.get("command", "")
        for patron, motivo in prohibidos_del_proyecto():
            if re.search(patron, orden):
                denegar(motivo)
        motivo = toca_el_repositorio(orden, cwd)
        if motivo:
            preguntar(motivo)

    sys.exit(0)


if __name__ == "__main__":
    main()
