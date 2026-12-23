#!/usr/bin/env bash
# Instala los skills de agent-kit para el usuario que lanza el agente: enlaza en $HOME/.claude/skills/
# cada carpeta de skills/global/ que tenga SKILL.md e instala el comando playwright-cli, si no está.
# Se usa la copia de agent-kit de la que sale este script (en GitHub Actions, la de kit/).
#
# Uso: instalar-skills.sh
#
# Variables de entorno:
#   HOME           Los skills se enlazan en $HOME/.claude/skills/. Obligatoria.

set -euo pipefail

fallar() {
  printf '::error::%s\n' "$1" >&2
  exit 1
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
enlazados=0
for skill in "$copia"/skills/global/*/; do
  skill=${skill%/}
  [[ -f $skill/SKILL.md ]] || continue
  enlace="$destino/${skill##*/}"
  # Si ya hay una carpeta, ln crearía el enlace dentro de ella y se seguiría usando la vieja.
  [[ -L $enlace || ! -e $enlace ]] || fallar "$enlace ya existe y no es un enlace."
  ln -sfn -- "$skill" "$enlace" || fallar "No se ha podido crear el enlace $enlace."
  echo "Skill enlazado: ${skill##*/}"
  enlazados=$((enlazados + 1))
done
((enlazados > 0)) || fallar "agent-kit no tiene ningún skill en skills/global/."

python3 "$copia/skills/global/playwright-cli.instalar.py" ||
  fallar "No se ha podido instalar playwright-cli."
