#!/usr/bin/env bash
# Arranca todos los servicios en segundo plano (logs en .run/<servicio>.log); vuelve cuando responden.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

sin_implementar
