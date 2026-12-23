#!/usr/bin/env bash
# Escribe en el resumen de la ejecución cómo ha acabado cada paso del job comprobar (bien, mal o
# no ejecutado) y lo da como salidas del paso: compilar, tests, arrancar, responde y e2e.
#
# Variables de entorno:
#   COMPILAR, TESTS, ARRANCAR, RESPONDE, E2E
#                                        El "outcome" de cada paso. Vacía si no se ha ejecutado.
#   GITHUB_STEP_SUMMARY, GITHUB_OUTPUT   Las pone GitHub.

set -euo pipefail

: "${GITHUB_STEP_SUMMARY:?falta la variable GITHUB_STEP_SUMMARY}"
: "${GITHUB_OUTPUT:?falta la variable GITHUB_OUTPUT}"

# "skipped" o vacío: el paso no ha llegado a empezar. "cancelled": empezó y no acabó.
traducir() {
  case $1 in
    success) echo "bien" ;;
    failure | cancelled) echo "mal" ;;
    *) echo "no ejecutado" ;;
  esac
}

compilar=$(traducir "${COMPILAR:-}")
tests=$(traducir "${TESTS:-}")
arrancar=$(traducir "${ARRANCAR:-}")
responde=$(traducir "${RESPONDE:-}")
e2e=$(traducir "${E2E:-}")

{
  echo "## Comprobación"
  echo
  echo "| Paso | Resultado |"
  echo "|------|-----------|"
  echo "| Compilar (\`just build\`) | $compilar |"
  echo "| Tests (\`just test-offline-fast\`) | $tests |"
  echo "| Arrancar (\`just start\`) | $arrancar |"
  echo "| Responde (\`just info\` y las URL) | $responde |"
  echo "| Tests e2e (\`just test-online-slow\`) | $e2e |"
} >>"$GITHUB_STEP_SUMMARY"

{
  echo "compilar=$compilar"
  echo "tests=$tests"
  echo "arrancar=$arrancar"
  echo "responde=$responde"
  echo "e2e=$e2e"
} >>"$GITHUB_OUTPUT"
