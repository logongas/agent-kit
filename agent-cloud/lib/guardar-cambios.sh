#!/usr/bin/env bash
# Hace commit de lo que el agente haya dejado sin commitear y mete en un git bundle los commits nuevos,
# en la referencia refs/claude/resultado. Se ejecuta dentro del repositorio en el que ha trabajado el agente,
# que puede haber hecho commits, cambiado de rama o dejado HEAD suelto.
#
# Variables de entorno (todas obligatorias):
#   RAMA            Rama de trabajo.
#   SHA_BASE        Commit en el que estaba la rama antes de lanzar el agente.
#   FICHERO_REFS    SHA de las ramas y etiquetas que había antes de lanzar el agente, uno por línea.
#   FICHERO_BUNDLE  Bundle que se crea, si hay commits nuevos.
#   GITHUB_OUTPUT   Fichero de salidas del paso: se le añaden
#                     "hay-artefacto=true|false"  se ha creado el bundle.
#                     "hay-bundle=true|false"     el bundle se puede subir a la rama.

set -euo pipefail

: "${RAMA:?falta la variable RAMA}"
: "${SHA_BASE:?falta la variable SHA_BASE}"
: "${FICHERO_REFS:?falta la variable FICHERO_REFS}"
: "${FICHERO_BUNDLE:?falta la variable FICHERO_BUNDLE}"
: "${GITHUB_OUTPUT:?falta la variable GITHUB_OUTPUT}"

export GIT_AUTHOR_NAME='github-actions[bot]'
export GIT_AUTHOR_EMAIL='41898282+github-actions[bot]@users.noreply.github.com'
export GIT_COMMITTER_NAME=$GIT_AUTHOR_NAME
export GIT_COMMITTER_EMAIL=$GIT_AUTHOR_EMAIL

git add --all
# Con una fusión a medias hay que commitear aunque no cambie ningún fichero.
if ! git diff --cached --quiet || git rev-parse --quiet --verify MERGE_HEAD >/dev/null; then
  git -c core.hooksPath=/dev/null -c commit.gpgSign=false commit --quiet --no-verify \
    --message 'chore: Cambios del agente que quedaban sin commitear'
  echo "Se ha hecho commit de lo que quedaba sin commitear."
fi

# Cierto si el commit $1 tiene algo que no estaba ya en SHA_BASE.
adelanta() {
  ! git merge-base --is-ancestor "$1" "$SHA_BASE"
}

# Cierto si el commit $1 tiene commits que no existían antes de lanzar el agente.
tiene_commits_nuevos() {
  local nuevos
  nuevos=$({ printf '^%s\n' "$SHA_BASE"; sed 's/^/^/' "$FICHERO_REFS"; printf '%s\n' "$1"; } |
    git rev-list --max-count=1 --stdin)
  [[ -n $nuevos ]]
}

de_rama=
if sha=$(git rev-parse --quiet --verify "refs/heads/$RAMA^{commit}") && adelanta "$sha"; then
  de_rama=$sha
fi

# Si HEAD está fuera de la rama, solo cuenta con commits propios: haber ido a mirar
# otra rama no es un cambio.
de_head=
sha=$(git rev-parse --verify 'HEAD^{commit}')
if [[ $(git symbolic-ref --quiet HEAD || true) != "refs/heads/$RAMA" ]] && tiene_commits_nuevos "$sha"; then
  de_head=$sha
fi

final=${de_head:-$de_rama}
divergen=false
if [[ -n $de_head && -n $de_rama ]] && ! git merge-base --is-ancestor "$de_rama" "$de_head"; then
  if git merge-base --is-ancestor "$de_head" "$de_rama"; then
    final=$de_rama
  else
    divergen=true
  fi
fi

if [[ -z $final ]]; then
  echo "El agente no ha dejado commits nuevos: no hay nada que subir."
  printf 'hay-artefacto=false\nhay-bundle=false\n' >>"$GITHUB_OUTPUT"
  exit 0
fi

git update-ref refs/claude/resultado "$final"
referencias=(refs/claude/resultado)
if [[ $divergen == true ]]; then
  git update-ref refs/claude/rama "$de_rama"
  referencias+=(refs/claude/rama)
fi
git bundle create --quiet "$FICHERO_BUNDLE" "${referencias[@]}" "^$SHA_BASE"
echo "hay-artefacto=true" >>"$GITHUB_OUTPUT"

if [[ $divergen == true ]]; then
  echo "hay-bundle=false" >>"$GITHUB_OUTPUT"
  echo "::error::El agente ha dejado commits distintos en la rama de trabajo y fuera de ella: no se sube nada. Están en el artefacto."
  exit 1
fi

echo "hay-bundle=true" >>"$GITHUB_OUTPUT"
printf 'Bundle creado con %s commits.\n' "$(git rev-list --count "$SHA_BASE..$final")"
