#!/usr/bin/env bash
# Borraría la base de datos de desarrollo, pero el kit no tiene ninguna: lo dice y acaba bien.
set -euo pipefail
# shellcheck source=scripts/lib/comun.sh
source "$(dirname "$0")/lib/comun.sh"

sin_aplicacion
