#!/usr/bin/env bash
# Sube a la rama los commits del bundle. Si la rama ha avanzado mientras el agente trabajaba, hace un
# rebase; si hay conflicto, falla sin forzar nada. Se ejecuta dentro de un clon con la historia
# completa de la rama y con permiso para hacer push a origin.
#
# Variables de entorno:
#   RAMA            Rama de trabajo. Obligatoria.
#   SHA_BASE        Commit en el que estaba la rama antes de lanzar el agente. Obligatoria.
#   FICHERO_BUNDLE  Bundle de guardar-cambios.sh. Vacía si no hay nada que subir.
#   GITHUB_OUTPUT   Fichero de salidas del paso: se le añade "sha=<commit que ha quedado en la rama>".

set -euo pipefail

: "${RAMA:?falta la variable RAMA}"
: "${SHA_BASE:?falta la variable SHA_BASE}"
: "${GITHUB_OUTPUT:?falta la variable GITHUB_OUTPUT}"
FICHERO_BUNDLE=${FICHERO_BUNDLE:-}

# El rebase necesita una identidad.
export GIT_COMMITTER_NAME='github-actions[bot]'
export GIT_COMMITTER_EMAIL='41898282+github-actions[bot]@users.noreply.github.com'

remota="refs/remotes/origin/$RAMA"

traer_rama() {
  git fetch --quiet origin "+refs/heads/$RAMA:$remota"
}

terminar() {
  printf 'sha=%s\n' "$(git rev-parse "$1")" >>"$GITHUB_OUTPUT"
  exit 0
}

traer_rama

if [[ -z $FICHERO_BUNDLE ]]; then
  echo "No hay commits que subir."
  terminar "$remota"
fi

git fetch --quiet "$FICHERO_BUNDLE" refs/claude/resultado
agente=$(git rev-parse FETCH_HEAD)

for intento in 1 2 3; do
  antes=$(git rev-parse "$remota")

  if git merge-base --is-ancestor "$agente" "$antes"; then
    echo "La rama ya tiene esos commits."
    terminar "$antes"
  fi

  nuevo=$agente
  if ! git merge-base --is-ancestor "$antes" "$agente"; then
    echo "La rama ha cambiado mientras el agente trabajaba: se hace un rebase."
    git checkout --quiet --detach "$agente"
    # --onto desde SHA_BASE: solo se reaplica lo del agente, aunque hayan reescrito la rama.
    if ! git -c commit.gpgSign=false rebase --quiet --rebase-merges --onto "$antes" "$SHA_BASE"; then
      git rebase --abort || true
      echo "::error::Hay conflictos entre los commits del agente y los nuevos de la rama: no se sube nada. Los commits del agente están en el artefacto."
      exit 1
    fi
    nuevo=$(git rev-parse HEAD)
  fi

  if git push --quiet origin "$nuevo:refs/heads/$RAMA"; then
    echo "Cambios subidos."
    terminar "$nuevo"
  fi

  # Solo se reintenta si el push ha fallado porque la rama se ha movido entretanto.
  traer_rama
  [[ $(git rev-parse "$remota") != "$antes" ]] || break
  printf 'La rama se ha movido durante el push (intento %s).\n' "$intento"
done

echo "::error::No se ha podido hacer push. Los commits del agente están en el artefacto."
exit 1
