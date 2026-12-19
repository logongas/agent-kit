#!/usr/bin/env bash
# Tests exploratorios, sin guion, que pueden durar horas. Necesita la app arrancada: no la arranca.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

exigir_app_arrancada
sin_implementar
