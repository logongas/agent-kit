#!/usr/bin/env bash
# Acaba bien solo si TODOS los usuarios que se le pasan tienen permiso de escritura en el
# repositorio: "write" o "admin" en .permission. Cualquier otra cosa es un no: otro valor, un error
# de la API, una respuesta vacía, un nombre que no es válido o no pasar ningún usuario.
#
# Uso: comprobar-permiso.sh <usuario>...
#
# Variables de entorno:
#   GITHUB_REPOSITORY  Repositorio, como "propietario/nombre". Obligatoria; GitHub Actions ya la define.
#   GH_TOKEN           Token con el que gh consulta el permiso.
#                      En local se puede omitir si gh ya tiene la sesión iniciada.

set -euo pipefail

# Para que los rangos de la expresión regular sean solo ASCII.
export LC_ALL=C

negar() {
  printf '::error::%s No se ejecuta.\n' "$1" >&2
  exit 1
}

[[ -n ${GITHUB_REPOSITORY:-} ]] || negar "Falta la variable GITHUB_REPOSITORY."
(($# > 0)) || negar "No se ha indicado ningún usuario."

for usuario in "$@"; do
  # El nombre va en la URL de la API: fuera "/", "..", "?" y demás. El nombre que no cumple esto
  # no se escribe en el log, porque podría colar órdenes del workflow ("::...").
  [[ $usuario =~ ^[A-Za-z0-9_-]+(\[bot\])?$ ]] || negar "Hay un nombre de usuario vacío o no válido."

  if ! permiso=$(gh api "repos/$GITHUB_REPOSITORY/collaborators/$usuario/permission" --jq '.permission'); then
    negar "No se ha podido consultar el permiso de '$usuario'."
  fi
  [[ $permiso == write || $permiso == admin ]] || negar "'$usuario' no tiene permiso de escritura."
done
