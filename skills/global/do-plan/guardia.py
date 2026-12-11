#!/usr/bin/env python3
"""Hook PreToolUse de la skill /do-plan: impide modificar nada mientras se planifica.

Lo lanza Claude Code solo, desde el frontmatter de SKILL.md, mientras la skill
está activa. Recibe por stdin el JSON de la llamada a la herramienta. Sale con
código 2 (y el motivo en stderr) para denegarla y con 0 para dejarla pasar.
Solo necesita python, sin dependencias. Lo lanza guardia.sh, que elige el python
(python3, python o py) y, si no hay ninguno, bloquea con el código 2.

- Edit, Write: solo sobre los planes de un proyecto
  (<planes>/AAAAMMDD-HHMMSS-n-slug/*.md) y sus anexos
  (<planes>/AAAAMMDD-HHMMSS-n-slug/<plan>/...). <planes> es la entrada «planes» del
  agents.config.json de la raíz del repositorio (por defecto agents_plans).
- NotebookEdit: siempre denegado.
- PowerShell: siempre denegado (en Windows se lee con la herramienta Bash).
- Bash: deniega las órdenes que modifican ficheros o git y las que casen con
  alguna expresión regular de $CLAUDE_PROJECT_DIR/.claude/do-plan-prohibido.txt
  (una por línea; las líneas vacías y las que empiezan por # se ignoran). Ahí
  pone cada proyecto lo suyo, como los métodos de una API que escriben.
"""
import io
import json
import os
import re
import sys

from planes import CARPETA, config, raiz_repositorio

PLAN = re.compile(CARPETA + r"/"
                  r"([A-Za-z0-9-]+\.md|[a-z0-9-]+/[^\0]+)$")

BASH_PROHIBIDO = [
    (r"(^|[\s;&|(`])(rm|rmdir|mv|cp|touch|mkdir|ln|chmod|chown|truncate|dd|install|rsync|shred|unlink|patch)\s",
     "orden que crea, borra o modifica ficheros"),
    (r"\b(sed|perl)\s+(-[a-zA-Z]*\s+)*-[a-zA-Z]*i", "edición in situ (-i)"),
    (r"(^|[\s;&|(`])tee\s", "tee escribe en ficheros"),
    (r"\bgit\s+(-C\s+\S+\s+)?(add|commit|push|pull|reset|checkout|switch|restore|stash|rebase|merge|"
     r"cherry-pick|revert|clean|rm|mv|tag|branch\s+-[dDmM]|init|clone|worktree|apply|am|config)\b",
     "orden de git que modifica el repositorio"),
    (r"\b(npm|pnpm|yarn|pip|pip3|uv|apt|apt-get|cargo|gem)\s+(install|add|remove|uninstall|update|upgrade)\b",
     "instalación o desinstalación de paquetes"),
]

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


def denegar(motivo):
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")
    print(f"/do-plan está en modo solo lectura: {motivo}. "
          "No se modifica nada hasta que el usuario lo diga; "
          f"lo único que se puede escribir son los planes de {PLANES}/AAAAMMDD-HHMMSS-n-slug/ "
          "(<plan>.md y sus anexos en <plan>/), "
          "cuando el usuario haya aceptado guardarlo.", file=sys.stderr)
    sys.exit(2)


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

    if herramienta in ("Edit", "Write"):
        ruta = entrada.get("file_path", "")
        if not es_plan(ruta):
            denegar(f"{herramienta} sobre {ruta or '(sin ruta)'}")
    elif herramienta == "NotebookEdit":
        denegar("NotebookEdit")
    elif herramienta == "PowerShell":
        denegar("durante /do-plan usa la herramienta Bash (Git Bash) para leer; no se modifica nada")
    elif herramienta == "Bash":
        orden = entrada.get("command", "")
        for patron, motivo in BASH_PROHIBIDO + prohibidos_del_proyecto():
            if re.search(patron, orden):
                denegar(motivo)
        for m in REDIRECCION.finditer(orden):
            destino = m.group(2)
            if destino.startswith("&") or destino.lower() in ("/dev/null", "nul"):
                continue
            denegar(f"redirección a fichero ({m.group(0).strip()})")

    sys.exit(0)


if __name__ == "__main__":
    main()
