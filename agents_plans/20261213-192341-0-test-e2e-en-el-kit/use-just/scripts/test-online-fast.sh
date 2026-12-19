#!/usr/bin/env bash
# Smoke test. Necesita la app arrancada: no la arranca.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

exigir_app_arrancada
sin_implementar
