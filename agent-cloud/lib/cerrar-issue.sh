#!/usr/bin/env bash
# Cierra el issue de una ejecución si todo ha ido bien: trabajar, subir y comprobar han acabado bien,
# pages ha acabado bien o no se ha ejecutado (no hay informe que publicar) y no hay plan o el plan
# tiene todas sus tareas en ✅. Si no, no lo cierra y dice por qué. Dejarlo abierto no es un fallo:
# solo acaba mal si falta una variable o si gh no puede cerrarlo.
#
# Variables de entorno:
#   RESULTADO_TRABAJAR  needs.trabajar.result
#   RESULTADO_SUBIR     needs.subir.result
#   RESULTADO_COMPROBAR needs.comprobar.result
#   RESULTADO_PAGES     needs.pages.result
#   ESTADO_PLAN         needs.trabajar.outputs.estado-plan: sin-plan, completo o incompleto. Vacía o
#                       cualquier otra cosa: no se conoce, y no se cierra.
#   NUMERO_ISSUE        Número del issue. Obligatoria para cerrar.
#   GITHUB_REPOSITORY   La pone GitHub. Obligatoria para cerrar.
#   GH_TOKEN            Lo usa gh. Necesita poder escribir en issues.

set -euo pipefail

abierto() {
  echo "El issue se deja abierto: $1."
  exit 0
}

[[ ${RESULTADO_TRABAJAR:-} == success ]] || abierto "trabajar no ha acabado bien"
[[ ${RESULTADO_SUBIR:-} == success ]] || abierto "subir no ha acabado bien"
[[ ${RESULTADO_COMPROBAR:-} == success ]] || abierto "comprobar no ha acabado bien"
[[ ${RESULTADO_PAGES:-} == @(success|skipped) ]] || abierto "pages no ha acabado bien"

case ${ESTADO_PLAN:-} in
  sin-plan | completo) ;;
  incompleto) abierto "quedan tareas del plan sin hacer" ;;
  *) abierto "no se conoce el estado del plan" ;;
esac

: "${NUMERO_ISSUE:?falta la variable NUMERO_ISSUE}"
: "${GITHUB_REPOSITORY:?falta la variable GITHUB_REPOSITORY}"

gh issue close "$NUMERO_ISSUE" --repo "$GITHUB_REPOSITORY"
