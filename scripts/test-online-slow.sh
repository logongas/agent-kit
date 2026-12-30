#!/usr/bin/env bash
# Serían los tests e2e y de integración, con guion, pero el kit no tiene aplicación: lo dice y acaba bien.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

sin_aplicacion
