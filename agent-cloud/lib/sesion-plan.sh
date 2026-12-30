#!/usr/bin/env bash
# Lo que el workflow mira y arregla, después de los agentes, en el .aplicado.json del plan de la petición.
# Se ejecuta en la raíz del proyecto y no usa nada de la rama: planes.py es el de esta copia de agent-kit.
#
# Uso: sesion-plan.sh reparar | cerrar
#
#   reparar  Decide si hay que reparar los tests: solo si el plan ha quedado aplicado en esta ejecución,
#            es decir, si su X.aplicado.json existe y no es el que ya había en SHA_BASE. Deja en
#            $GITHUB_OUTPUT "reparar=true|false" y, si toca, escribe el prompt en $FICHERO_PROMPT.
#   cerrar   Cierra la sesión que un agente ha dejado abierta, porque se le ha cortado o ha fallado. La de
#            reparar vuelve al definitivo, con los tests "sin comprobar". Una abierta de antes no se toca.
#
# Variables de entorno:
#   PLAN            Ruta del plan (nunca la de una fase), relativa a la raíz. Vacía: no hay plan.
#   SHA_BASE        Commit en el que estaba la rama antes de lanzar el agente.
#   FICHERO_PROMPT  Solo con reparar.
#   GITHUB_OUTPUT   Solo con reparar.

set -euo pipefail

: "${SHA_BASE:?falta la variable SHA_BASE}"
plan=${PLAN:-}
carpeta=$(dirname -- "$plan")
nombre=$(basename -- "$plan" .md)
definitivo=$carpeta/$nombre.aplicado.json
temporal=$carpeta/.$nombre.aplicado.json

# Cierto si es un fichero normal y no está igual en SHA_BASE.
escrito_ahora() {
  local antes
  [[ -f $1 && ! -L $1 ]] || return 1
  antes=$(git rev-parse --quiet --verify "$SHA_BASE:./$1" || true)
  [[ $(git hash-object -- "$1") != "$antes" ]]
}

case ${1:-} in
  reparar)
    : "${GITHUB_OUTPUT:?falta la variable GITHUB_OUTPUT}"
    if [[ -n $plan ]] && escrito_ahora "$definitivo"; then
      printf '/do-test-reparar %s\n' "$plan" >"${FICHERO_PROMPT:?falta la variable FICHERO_PROMPT}"
      echo "reparar=true" >>"$GITHUB_OUTPUT"
      echo "El plan ha quedado aplicado: se reparan los tests."
    else
      echo "reparar=false" >>"$GITHUB_OUTPUT"
      echo "No se ha aplicado ningún plan entero: no se reparan los tests."
    fi
    ;;
  cerrar)
    [[ -n $plan ]] && escrito_ahora "$temporal" || exit 0
    tipo=$(jq -r '.sesiones[-1] | select(.fin == null) | .tipo // "aplicar"' "$temporal")
    [[ -n $tipo ]] || exit 0
    opciones=()
    [[ $tipo != reparar ]] || opciones=(--aplicado --tests "sin comprobar")
    python3 -I -B "$(dirname -- "${BASH_SOURCE[0]}")/../../skills/global/do-plan/planes.py" \
      sesion-fin "$plan" "${opciones[@]}"
    echo "Se ha cerrado la sesión de $tipo que había quedado abierta."
    ;;
  *)
    echo "Uso: sesion-plan.sh reparar | cerrar" >&2
    exit 2
    ;;
esac
