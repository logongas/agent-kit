#!/usr/bin/env bash
# Instala los skills de agent-kit para el usuario que lanza el agente: enlaza en $HOME/.claude/skills/
# cada carpeta de skills/global/ que tenga SKILL.md y las de los grupos (java, angular...) que dice el
# agents.config.json del proyecto, e instala el comando playwright-cli, si no está. Los de los grupos van
# también en $HOME, y no en el proyecto, para que no acaben en un commit.
# Se usa la copia de agent-kit de la que sale este script (en GitHub Actions, la de kit/).
#
# Uso: instalar-skills.sh
#
# Variables de entorno:
#   HOME              Los skills se enlazan en $HOME/.claude/skills/. Obligatoria.
#   CARPETA_PROYECTO  La rama de trabajo, con su agents.config.json. Sin ella, solo los globales.

set -euo pipefail

fallar() {
  printf '::error::%s\n' "$1" >&2
  exit 1
}

avisar() {
  printf '::warning::%s\n' "$1" >&2
}

[[ -n ${HOME:-} ]] || fallar "Falta la variable HOME."

destino="$HOME/.claude/skills"

# La raíz de la copia: este script está en agent-cloud/lib/.
copia=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P) ||
  fallar "No se ha podido localizar la copia de agent-kit."
commit=$(git -C "$copia" log -1 --format='%H (%s)') ||
  fallar "No se ha podido leer el commit de agent-kit."
echo "agent-kit: commit $commit"

mkdir -p "$destino" || fallar "No se ha podido crear $destino."

# enlazar_grupo GRUPO -- enlaza los skills de skills/GRUPO/ y deja en "enlazados" cuántos son.
enlazar_grupo() {
  local skill enlace
  enlazados=0
  for skill in "$copia/skills/$1"/*/; do
    skill=${skill%/}
    [[ -f $skill/SKILL.md ]] || continue
    enlace="$destino/${skill##*/}"
    # Si ya hay una carpeta, ln crearía el enlace dentro de ella y se seguiría usando la vieja.
    [[ -L $enlace || ! -e $enlace ]] || fallar "$enlace ya existe y no es un enlace."
    ln -sfn -- "$skill" "$enlace" || fallar "No se ha podido crear el enlace $enlace."
    echo "Skill enlazado: ${skill##*/} ($1)"
    enlazados=$((enlazados + 1))
    # El de playwright-cli va al final, porque sin él no se sigue.
    if [[ $1 != global && -f $skill.instalar.py ]]; then
      python3 "$skill.instalar.py" || avisar "No se ha podido instalar lo que necesita el skill ${skill##*/}."
    fi
  done
}

# grupos_del_proyecto -- escribe, uno por línea, los grupos del agents.config.json del proyecto que tiene el
# kit. El fichero es de la rama de trabajo: un grupo solo vale si es el nombre de una carpeta de skills/.
grupos_del_proyecto() {
  python3 -I - "$CARPETA_PROYECTO/agents.config.json" "$copia/skills" <<'PYTHON'
import json
import os
import sys


def avisar(texto):
    print("::warning::" + texto, file=sys.stderr)


config, skills = sys.argv[1:]
try:
    with open(config, encoding="utf-8-sig") as fichero:
        grupos = (json.load(fichero).get("logongas/agent-kit") or {}).get("grupos") or []
    if not isinstance(grupos, list):
        raise ValueError
except FileNotFoundError:
    grupos = []
except (OSError, ValueError, AttributeError, RecursionError):
    avisar("No se han podido leer los grupos de agents.config.json: solo se instalan los skills globales.")
    grupos = []

disponibles = {e.name for e in os.scandir(skills) if e.is_dir()} - {"global"}
vistos = []
for grupo in grupos:
    if not isinstance(grupo, str) or grupo not in disponibles:
        # ascii() deja en una línea lo que venga en el fichero.
        avisar("El grupo %s de agents.config.json no tiene skills en agent-kit: no se instala." % ascii(grupo))
    elif grupo not in vistos:
        vistos.append(grupo)
        print(grupo)
PYTHON
}

enlazar_grupo global
((enlazados > 0)) || fallar "agent-kit no tiene ningún skill en skills/global/."

if [[ -n ${CARPETA_PROYECTO:-} ]]; then
  grupos=$(grupos_del_proyecto) || fallar "No se han podido leer los grupos del proyecto."
  for grupo in $grupos; do
    enlazar_grupo "$grupo"
  done
fi

python3 "$copia/skills/global/playwright-cli.instalar.py" ||
  fallar "No se ha podido instalar playwright-cli."
