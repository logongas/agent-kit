#!/usr/bin/env bash
# Decide en qué rama se trabaja y, si hace falta, la crea. Si la petición pide una rama que no es la
# principal, es esa. Si no pide ninguna o pide la principal, es la del issue, "issue_<número>_...": la que
# haya en el repositorio o, si no hay, una nueva desde el último commit de la principal, con el título
# del issue acortado (slug.sh). Con varias ramas del mismo issue se rechaza, porque no se sabe cuál es.
# La principal es "ramaPrincipalDesarrollo" del agents.config.json de la rama por defecto o, si no lo
# dice, la rama por defecto.
# Todo va por la API: no se baja ni se ejecuta nada del repositorio. Se lanza después de comprobar los
# permisos (comprobar-permiso.sh) y la petición (leer-peticion.sh).
#
# Variables de entorno (obligatorias salvo que se diga; GitHub Actions ya define las tres primeras):
#   GITHUB_EVENT_PATH  JSON del evento, de donde salen el issue y la rama por defecto.
#   GITHUB_OUTPUT      Fichero de salidas del paso: si acaba bien se le añade "rama=<rama>".
#   GITHUB_REPOSITORY  Repositorio, como "propietario/nombre".
#   GH_TOKEN           Token con el que gh consulta y crea la rama ("contents: write").
#   RAMA               La rama que ha dado leer-peticion.sh. Puede estar vacía.
#   FICHERO_MOTIVO     Opcional: si falla, se escribe en él el motivo, en una línea y apto para publicarlo
#                      como comentario. Ante un fallo inesperado puede no existir.

set -euo pipefail

# shellcheck source-path=SCRIPTDIR
# shellcheck source=slug.sh
source "$(dirname "${BASH_SOURCE[0]}")/slug.sh"

# $1: motivo, apto para publicarlo. $2 (opcional): detalle, que solo va al log.
fallar() {
  if [[ -n ${FICHERO_MOTIVO:-} ]]; then
    printf '%s\n' "$1" >"$FICHERO_MOTIVO"
  fi
  printf 'Error: %s\n' "$1" >&2
  if [[ -n ${2:-} ]]; then
    printf 'Detalle: %s\n' "$2" >&2
  fi
  exit 1
}

acabar() {
  printf 'rama=%s\n' "$1" >>"$GITHUB_OUTPUT"
  printf 'Rama de trabajo: %s\n' "$1"
  exit 0
}

: "${GITHUB_EVENT_PATH:?falta la variable GITHUB_EVENT_PATH}"
: "${GITHUB_OUTPUT:?falta la variable GITHUB_OUTPUT}"
: "${GITHUB_REPOSITORY:?falta la variable GITHUB_REPOSITORY}"
: "${RAMA?falta la variable RAMA}"

repo="repos/$GITHUB_REPOSITORY"
numero=$(jq -r '.issue.number' "$GITHUB_EVENT_PATH")
[[ $numero =~ ^[1-9][0-9]*$ ]] || fallar "no se puede leer el número del issue."

# Sin "ref", GitHub lo busca en la rama por defecto.
principal=""
if config=$(gh api "$repo/contents/agents.config.json" -H 'Accept: application/vnd.github.raw' 2>&1); then
  principal=$(jq -r '.ramaPrincipalDesarrollo // ""' <<<"$config") ||
    fallar "el agents.config.json de la rama por defecto no es un JSON válido."
elif [[ $config != *"HTTP 404"* ]]; then
  fallar "no se ha podido consultar el agents.config.json del repositorio." "$config"
fi
[[ -n $principal ]] || principal=$(jq -r '.repository.default_branch' "$GITHUB_EVENT_PATH")

[[ -z $RAMA || $RAMA == "$principal" ]] || acabar "$RAMA"

# Acaba con la rama del issue si hay una, falla si hay varias y sigue si no hay ninguna.
usar_la_del_issue() {
  local salida nombres
  local -a ramas=()
  salida=$(gh api --paginate "$repo/git/matching-refs/heads/issue_${numero}_?per_page=100" \
    --jq '.[].ref | ltrimstr("refs/heads/")' 2>&1) ||
    fallar "no se han podido consultar las ramas del issue en el repositorio." "$salida"
  [[ -n $salida ]] || return 0
  mapfile -t ramas <<<"$salida"
  ((${#ramas[@]} > 1)) || acabar "${ramas[0]}"
  # Los nombres van a un comentario: nada que pueda ser Markdown ni avisar a alguien.
  # shellcheck disable=SC2016 # Las comillas invertidas son de Markdown.
  nombres=$(printf '`%s`, ' "${ramas[@]//[^A-Za-z0-9._\/-]/?}")
  fallar "hay varias ramas de este issue: ${nombres%, }. Escribe en el campo 'Rama' en cuál se trabaja, o borra las que sobren, y vuelve a poner la etiqueta."
}

usar_la_del_issue

datos=$(gh api "$repo/branches/$(jq -rn --arg rama "$principal" '$rama | @uri')" \
  --jq '.name + " " + .commit.sha' 2>&1) ||
  fallar "no se ha podido consultar la rama principal del repositorio." "rama '$principal': $datos"
# GitHub redirige las ramas renombradas: el nombre tiene que ser el pedido.
[[ ${datos% *} == "$principal" ]] ||
  fallar "la rama principal que dice agents.config.json no existe en el repositorio." "rama '$principal'"

rama=issue_${numero}_$(ac_slug "$(jq -r '.issue.title' "$GITHUB_EVENT_PATH")")
if ! salida=$(gh api --method POST "$repo/git/refs" -f "ref=refs/heads/$rama" -f "sha=${datos##* }" 2>&1); then
  # Puede haberla creado a la vez otra ejecución del mismo issue.
  usar_la_del_issue
  fallar "no se ha podido crear la rama del issue en el repositorio." "rama '$rama': $salida"
fi
acabar "$rama"
